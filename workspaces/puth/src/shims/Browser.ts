import { BrowserContext, Dialog, ElementHandle, Frame, Page, TimeoutError, type Offset, type WaitForOptions } from 'puppeteer-core';
import Context from '../Context';
import { getWindowBounds, maximize, move, setWindowBounds } from '../plugins/Std/PuthBrowserExtensions';
import { PuthStandardPlugin } from '../plugins/PuthStandardPlugin';
import { type } from '../plugins/utils/cy';
import { Return } from '../context/Return';
import { type BrowserRef, type BrowserRefContext } from '../handlers/BrowserHandler';
import { type CallAttempt } from '../utils/CallRetry';
import { rethrowTargetChange } from '../utils/TargetErrors';
import { mousePosition } from '../utils/MousePosition';

const ACTIONABILITY_RETRY_DELAY = 50;
const ANIMATION_SAMPLE_DELAY = 20;
const ANIMATION_DISTANCE_THRESHOLD = 5;

// Runs inside the page and returns why the element can not be acted on. Named functions must not be used in here:
// tsx wraps them in a helper that does not exist in the page.
async function actionabilityProblem(
    element: Element,
    editable: boolean,
    sampleDelay: number,
    distanceThreshold: number,
): Promise<string|null> {
    if (! element.isConnected) {
        return 'it is detached from the document';
    }
    if (! element.checkVisibility({ visibilityProperty: true } as any)) {
        return 'it is not visible';
    }

    let box = element.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) {
        return 'it has no size';
    }
    if (element.matches(':disabled')) {
        return 'it is disabled';
    }
    if (editable && (element as HTMLInputElement).readOnly) {
        return 'it is readonly';
    }

    const root = element.getRootNode() as Document;
    let top = root.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    if (top !== element && ! element.contains(top)) {
        element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        box = element.getBoundingClientRect();
    }

    await new Promise(resolve => setTimeout(resolve, sampleDelay));

    const moved = element.getBoundingClientRect();
    if (Math.hypot(moved.x - box.x, moved.y - box.y) > distanceThreshold) {
        return 'it is animating';
    }

    top = root.elementFromPoint(moved.x + moved.width / 2, moved.y + moved.height / 2);
    if (top === null) {
        return 'it is outside of the viewport';
    }
    if (top !== element && ! element.contains(top)) {
        return `it is covered by <${top.tagName.toLowerCase()}${top.id ? `#${top.id}` : ''}>`;
    }

    return null;
}

// TODO
// @gen-class ElementHandle
// interface ElementHandle {
//     children: () => ElementHandle[];
// }

export type int = number;
/** Where a mouse action presses: at an offset from the element's border box, or with true where Puppeteer would. */
type Pointer = boolean|{x: number, y: number}|undefined;

const isEqualTo    = (actual: any, expected: any) => expected == actual;
const isNotEqualTo = (actual: any, expected: any) => expected != actual;
const isStartingWith   = (actual: any, expected: any) => actual.startsWith(expected);
const isEndingWith   = (actual: any, expected: any) => actual.endsWith(expected);
const isIncluding   = (actual: any, expected: any) => actual.includes(expected);

// "actual" only assertions
const isNull     = (actual: any, _: any) => actual == null;
const isNotNull  = (actual: any, _: any) => actual != null;
const isEmpty    = (actual: any, _: any) => actual == null || actual == '';
const isNotEmpty = (actual: any, _: any) => actual != null && actual != '';

function xpathLiteral(value: string): string {
    if (!value.includes("'")) return `'${value}'`;
    if (!value.includes('"')) return `"${value}"`;

    return `concat(${value.split("'").map(part => `'${part}'`).join(', "\'", ')})`;
}

export async function expects(
    actual: any,
    compareFn: (actual: any, expected: any) => boolean,
    expected: any,
    message: any,
): Promise<void> {
    if (compareFn == null) {
        compareFn = (e, a) => e == a;
    }
    actual = await resolveValue(actual);
    expected = await resolveValue(expected);

    if (!compareFn(actual, expected)) {
        throw new ExpectationFailed(await resolveValue(message, { actual, expected }), expected, actual);
    }
}

export async function resolveValue(valueOfFunctionOrPromise: any, args = {}) {
    if (typeof valueOfFunctionOrPromise === 'function') {
        return valueOfFunctionOrPromise(args);
    }
    if (valueOfFunctionOrPromise?.constructor?.name === 'AsyncFunction') {
        return valueOfFunctionOrPromise(args);
    }
    if (valueOfFunctionOrPromise instanceof Promise) {
        return valueOfFunctionOrPromise;
    }
    return valueOfFunctionOrPromise;
}

// Arrow functions and function expressions, which evaluate() calls instead of returning.
const FUNCTION_SOURCE = /^\s*(async\s+)?(function\b|\([^()]*\)\s*=>|[\w$]+\s*=>)/;

/**
 * Scopes a selector to the prefix, unless it starts with the prefix already. Otherwise "body" would become
 * "body body", which matches nothing.
 */
export function withPrefix(prefix: string, selector: string): string {
    prefix = prefix.trim();
    selector = selector.trim();

    if (prefix === '' || (selector.startsWith(prefix) && !/^[\w-]/.test(selector.substring(prefix.length)))) {
        return selector;
    }

    return `${prefix} ${selector}`.trim();
}

export class ExpectationFailed extends Error {
    readonly expected: any;
    readonly actual: any;

    constructor(message: string, expected?: any, actual?: any) {
        super(message);

        this.expected = expected;
        this.actual = actual;
    }

    getReturnInstance(): Return<{message: string, expected: any, actual: any}> {
        return Return.ExpectationFailed(this.message, this.expected, this.actual);
    }
}

export class UnsupportedException extends Error {}

export class Browser {
    private readonly browserRefContext: BrowserRefContext;
    public readonly site: Page | Frame;

    private readonly self: () => this;
    private readonly selfWithMeta: (meta: any) => () => Return<this>;
    private readonly selfWithAsserts: (count?: int) => () => Return<this>;

    private dialogTypeCache: string = '';

    // Set while a call runs through runBrowserCall.
    public attempt?: CallAttempt;

    public options = {
        timeout: 3000,
        timeoutMultiplier: 1,
        resolver: {
            prefix: 'body',
            finder: 'puth',
            elements: {},
        },
        fitOnFailure: true,
        actionability: true,
    };

    constructor(browserRefContext: BrowserRefContext, site: Page | Frame, options = {}) {
        this.browserRefContext = browserRefContext;
        this.site = site;

        Object.assign(this.options, options);

        this.self = (): this => this;
        this.selfWithMeta = (meta) => (): Return<this> => Return.Self().withMeta(meta) as Return<this>;
        this.selfWithAsserts = (count = 1) => this.selfWithMeta({ assertions: count });
    }

    get context(): Context {
        return this.browserRefContext.initiator;
    }

    get browserRef(): BrowserRef {
        return this.browserRefContext.ref;
    }

    get browserContext(): BrowserContext {
        return this.browserRefContext.context;
    }

    // Named differently than pages() because plugins add that function to puppeteer browsers.
    public async openPages(): Promise<any[]> {
        const pages = await this.browserContext.pages();

        return Promise.all(pages.map(async (page, index) => ({
            index,
            url: page.url(),
            title: await page.title(),
        })));
    }

    public async onPage(index: int): Promise<Browser> {
        const page = (await this.browserContext.pages())[index];
        if (page === undefined) {
            throw new ExpectationFailed(`There is no open page with index [${index}].`);
        }

        return this.clone(page);
    }

    public clone(site: Page | Frame | null = null, options: {} = {}): Browser {
        return new Browser(this.browserRefContext, site ?? this.site, {
            timeout: this.options.timeout,
            timeoutMultiplier: this.options.timeoutMultiplier,
            ...options,
        });
    }

    public get page() {
        if (this.site instanceof Page) {
            return this.site;
        }

        return this.site.page();
    }

    public get isFrame() {
        return this.site instanceof Frame;
    }

    get timeout() {
        return this.options.timeout;
    }

    set timeout(timeout: int) {
        this.options.timeout = timeout;
    }
    
    public setTimeout(timeout: int): this {
        this.timeout = timeout;
        return this;
    }

    set timeoutMultiplier(timeout: int) {
        this.options.timeoutMultiplier = timeout;
    }
    
    public setTimeoutMultiplier(timeout: int): this {
        this.timeoutMultiplier = timeout;
        return this;
    }

    public setResolverPrefix(prefix: string): this {
        this.options.resolver.prefix = prefix;
        return this;
    }

    public setResolverPageElements(pageElements: {}): this {
        this.options.resolver.elements = pageElements;
        return this;
    }

    public withinIframe(selector: string): Promise<Browser> {
        return this.firstOrFail(selector).then(async (element) => {
            let frame = await element.contentFrame();
            if (frame == null) {
                throw new ExpectationFailed(`Element [${selector} has no frame attached (is this an iframe?).]`);
            }
            
            return this.clone(frame);
        });
    }

    // Resolves the target of an action again until it can be acted on, which a page in transition or a re-render needs.
    // The element it returns is the action's target, which the DOM recording keeps; pointer says where a mouse action
    // presses, at an offset or, with true, where Puppeteer would.
    private async actionable(
        resolve: () => Promise<ElementHandle>,
        label: string|string[],
        { editable = false, force = false, pointer = undefined as Pointer, target = true } = {},
    ): Promise<ElementHandle> {
        const deadline = Date.now() + this.resolveTimeout();

        while (true) {
            const element = await resolve();

            if (force || ! this.options.actionability) {
                return target ? this.target(element, pointer) : element;
            }

            const problem = await element.evaluate(
                actionabilityProblem,
                editable,
                ANIMATION_SAMPLE_DELAY,
                ANIMATION_DISTANCE_THRESHOLD,
            );
            if (problem === null) {
                return target ? this.target(element, pointer) : element;
            }
            if (Date.now() >= deadline) {
                throw new ExpectationFailed(
                    `Element [${Array.isArray(label) ? label.join(' | ') : label}] is not actionable: ${problem}.`,
                );
            }

            await new Promise(next => setTimeout(next, ACTIONABILITY_RETRY_DELAY));
        }
    }

    // Recording the target never makes the action fail.
    private async target(element: ElementHandle, pointer: Pointer): Promise<ElementHandle> {
        await this.attempt?.target?.(element, pointer).catch(() => {});

        return element;
    }

    // From here on the call acted on the page, so it must not run again.
    private dispatched() {
        if (this.attempt !== undefined) {
            this.attempt.dispatched = true;
        }
    }

    private async act<T>(
        resolve: () => Promise<ElementHandle>,
        label: string|string[],
        action: (element: ElementHandle) => Promise<T>,
        options: { editable?: boolean, force?: boolean, pointer?: Pointer } = {},
    ): Promise<T> {
        const element = await this.actionable(resolve, label, options);
        this.dispatched();

        return action(element);
    }

    public visit(url: string): Promise<this> {
        return this.site.goto(url).then(this.self);
    }

    // error msg "Unable to locate element with selector [{$selector}]."
    public click(selector: string|null = null, options: any = {}): Promise<this> {
        if (selector == null) {
            this.dispatched();
            return this.page.mouse.down()
                .then(() => this.page.mouse.up())
                .then(this.self);
        }

        const { force, ...clickOptions } = options ?? {};

        return this.act(() => this.firstOrFail(selector), selector, (element) => element.click(clickOptions), { force, pointer: clickOptions.offset ?? true })
            .then(this.self);
    }

    public clickLink(linkText: string, element: string = 'a'): Promise<this> {
        const text = xpathLiteral(linkText.trim().replace(/\s+/g, ' '));

        const selector = `xpath////${element}[normalize-space(.) = ${text}]`;

        return this.act(() => this.firstOrFail(selector), linkText, (element) => element.click(), { pointer: true })
            .then(this.self);
    }

    public clickAtPoint(x: int, y: int): Promise<this> {
        this.attempt?.point?.(x, y);
        this.dispatched();
        return this.page.mouse.click(x, y).then(this.self);
    }

    public clickAtXPath(expression: string): Promise<this> {
        // Only a location path can be made relative, "(//a)[last()]" is a complete expression already.
        const selector = `xpath//${expression.startsWith('/') ? '.' + expression : expression}`;

        return this.act(() => this.firstOrFail(selector), expression, (element) => element.click(), { pointer: true })
            .then(this.self);
    }

    public async clickAndHold(selector: string | null = null): Promise<this> {
        if (selector !== null) {
            let element = await this.actionable(() => this.firstOrFail(selector), selector, { pointer: true });
            await element.scrollIntoView();
            let point = await element.clickablePoint();
            await this.page.mouse.move(point.x, point.y);
        }
        this.dispatched();
        await this.page.mouse.down();

        return this.self();
    }

    public async doubleClick(selector: string | null = null): Promise<this> {
        if (selector !== null) {
            await this.act(() => this.firstOrFail(selector), selector, (element) => element.click({ count: 2 }), { pointer: true });
        } else {
            this.dispatched();
            // Only a click with a count makes the page get a dblclick, and it needs the position of the mouse.
            const { x, y } = mousePosition(this.page);
            await this.page.mouse.click(x, y, { count: 2 });
        }

        return this.self();
    }

    public async rightClick(selector: string | null = null): Promise<this> {
        if (selector !== null) {
            await this.act(() => this.firstOrFail(selector), selector, (element) => element.click({ button: 'right' }), { pointer: true });
        } else {
            this.dispatched();
            await this.page.mouse.down({ button: 'right' });
            await this.page.mouse.up({ button: 'right' });
        }

        return this.self();
    }

    public async controlClick(selector: string | null = null): Promise<this> {
        await this.page.keyboard.down('Control');
        try {
            await this.click(selector);
        } finally {
            await this.page.keyboard.up('Control');
        }

        return this.self();
    }

    public async releaseMouse(): Promise<this> {
        return this.page.mouse.up().then(this.self);
    }

    /**
     * Puppeteer only simulates a mouse but doesn't expose the internal tracking state so we can't move the mouse
     * by an offset. Puppeteer apis only work with "absolute" mouse positions.
     *
     * @deprecated Can not be implemented by Puth
     */
    public async moveMouse(xOffset: int, yOffset: int): Promise<this> {
        throw new ExpectationFailed('$browser->moveMouse() is not supported by Puth and might never be, please use a different approach.');
    }

    public async setContent(html: string, options: WaitForOptions = {}): Promise<this> {
        await this.site.setContent(html, options);

        if (! this.isFrame) {
            this.context.recordNavigation(this.page.url(), {
                initiator: 'setContent',
                title: await this.page.title().catch(() => ''),
            });
        }

        return this;
    }

    public blank(): Promise<this> {
        return this.visit('about:blank').then(this.self);
    }

    public refresh(options = {}): Promise<this> {
        if (this.isFrame) {
            throw new UnsupportedException('Calling [refresh] on an iframe is not supported.');
        }

        return this.page.reload(options).then(this.self);
    }

    // Navigate to the previous page.
    public back(options = {}): Promise<this> {
        if (this.isFrame) {
            throw new UnsupportedException('Calling [back] on an iframe is not supported.');
        }

        return this.page.goBack(options).then(this.self);
    }

    // Navigate to the next page.
    public forward(options = {}): Promise<this> {
        if (this.isFrame) {
            throw new UnsupportedException('Calling [forward] on an iframe is not supported.');
        }

        return this.page.goForward(options).then(this.self);
    }

    public maximize(): Promise<this> {
        if (this.isFrame) {
            throw new UnsupportedException('Calling [maximize] on an iframe is not supported.');
        }

        return maximize(this.page).then(this.self);
    }

    public bounds(): Promise<object> {
        if (this.isFrame) {
            throw new UnsupportedException('Calling [bounds] on an iframe is not supported.');
        }

        return getWindowBounds(this.page);
    }

    public setBounds(bounds: any): Promise<this> {
        if (this.isFrame) {
            throw new UnsupportedException('Calling [setBounds] on an iframe is not supported.');
        }

        return setWindowBounds(this.page, bounds).then(this.self);
    }

    public resize(width: int, height: int): Promise<this> {
        if (this.isFrame) {
            throw new UnsupportedException('Calling [resize] on an iframe is not supported.');
        }

        return this.page.setViewport({ width, height }).then(this.self);
    }

    public move(x: int, y: int): Promise<this> {
        if (this.isFrame) {
            throw new UnsupportedException('Calling [move] on an iframe is not supported.');
        }

        return move(this.page, x, y).then(this.self);
    }

    public scrollIntoView(selector: string): Promise<this> {
        return this.firstOrFail(selector)
            .then((element) => element.scrollIntoView())
            .then(this.self);
    }

    public clickablePoint(selector: string, offset?: Offset): Promise<object> {
        return this.firstOrFail(selector)
            .then((element) => element.clickablePoint(offset ?? undefined));
    }

    // Scroll screen to element at the given selector.
    public scrollTo(selector: string): Promise<this> {
        return this.scrollIntoView(selector);
    }

    public evaluate(pageFunction: string[] | string, args: any[] = []): Promise<any[] | any> {
        if (Array.isArray(pageFunction)) {
            return Promise.all(pageFunction.map((func, idx) => this.evaluate(func, args[idx] ?? [])));
        }

        // Like Puppeteer, the source of a function is called with the arguments. Other sources stay expressions,
        // so statements keep working, and they are evaluated as one round trip.
        const isFunction = FUNCTION_SOURCE.test(pageFunction);
        if (args.length === 0 && !isFunction) {
            return this.site.evaluate(pageFunction);
        }

        // Parentheses make "function () {}" an expression, a statement would need a name.
        return this.site.evaluateHandle(isFunction ? `(${pageFunction})` : pageFunction).then(handle => this.site
            .evaluate((value, ...values) => typeof value === 'function' ? value(...values) : value, handle, ...args)
            .finally(() => void handle.dispose().catch(() => {})));
    }

    /**
     * Waits on the server, so the portal keeps answering the requests of the page meanwhile.
     */
    public pause(milliseconds: int): Promise<this> {
        return new Promise(resolve => setTimeout(resolve, milliseconds)).then(this.self);
    }

    public async quit(): Promise<void> {
        await this.context.capturePageScreenshot(this, 'browser_shim_quit');
        return this.context.destroyBrowserContext(this.browserRefContext);
    }

    public url(): string {
        return this.site.url();
    }

    private _url(): URL {
        return new URL(this.site.url());
    }

    public scheme(): string {
        let url = this._url();
        return url.protocol.substring(0, url.protocol.length - 1);
    }

    public host(): string {
        return this._url().hostname;
    }

    public path(): string {
        return this._url().pathname;
    }

    public port(): string {
        let port = this._url().port;
        if (port === '') {
            let scheme = this.scheme();
            if (scheme === 'http') port = '80';
            else if (scheme === 'https') port = '443';
        }

        return port;
    }

    public async title(): Promise<string> {
        return this.site.title();
    }

    public content(): Promise<string> {
        return this.site.content();
    }

    public viewport(): object {
        if (this.isFrame) {
            throw new UnsupportedException('Calling [viewport] on an iframe is not supported.');
        }

        // @ts-ignore
        return this.page.viewport();
    }

    public getCookieByName(name: string): Promise<any> {
        // TODO implement for frame - use Browser cookies instead of deprecated page cookies
        if (this.isFrame) {
            throw new UnsupportedException('Calling [viewport] on a frame is currently not supported.');
        }

        return PuthStandardPlugin.getCookieByName(this.page, name) as any;
    }

    public setCookie(cookies: any[]): Promise<this> {
        // TODO implement for frame - use Browser cookies instead of deprecated page cookies
        if (this.isFrame) {
            throw new UnsupportedException('Calling [setCookie] on a frame is currently not supported.');
        }

        return this.page.setCookie(...cookies).then(this.self);
    }

    public deleteCookie(cookies: any[] | string): Promise<this> {
        // TODO implement for frame - use Browser cookies instead of deprecated page cookies
        if (this.isFrame) {
            throw new UnsupportedException('Calling [viewport] on a frame is currently not supported.');
        }

        if (!Array.isArray(cookies)) {
            cookies = [{ name: cookies }];
        }

        return this.page.deleteCookie(...cookies).then(this.self);
    }

    public screenshot(options = {}): Promise<Uint8Array> {
        if (this.isFrame) {
            throw new UnsupportedException('Calling [screenshot] on a frame is currently not supported.');
        }

        return this.page.screenshot(options);
    }

    // Make the browser window as large as the content
    public async fitContent(): Promise<this> {
        let html = await this.site.$('html');
        if (!html) {
            throw new Error('Element [html] not found on page.');
        }
        let [bounds, scrollWidth, scrollHeight] = await Promise.all([
            html.boundingBox(),
            html.getProperty('scrollWidth').then((h) => h.jsonValue()),
            html.getProperty('scrollHeight').then((h) => h.jsonValue()),
        ]);
        if (!bounds) {
            throw new Error('Element [html] is not part of the layout.');
        }

        return this.resize(
            bounds.width > scrollWidth ? bounds?.width : scrollWidth,
            bounds.height > scrollHeight ? bounds?.height : scrollHeight,
        );
    }

    public disableFitOnFailure(): this {
        this.options.fitOnFailure = false;
        return this;
    }

    public enableFitOnFailure(): this {
        this.options.fitOnFailure = true;
        return this;
    }

    public async value(selector: string, value: any = null): Promise<this | string> {
        return this.firstOrFail(selector)
            .then((element) => PuthStandardPlugin.value(element, value))
            .then((rv) => (value == null ? rv : this));
    }

    public text(selector: string): Promise<string> {
        return this.attribute(selector, 'innerText');
    }

    public attribute(selector: string, attribute: string): Promise<string> {
        return this.firstOrFail(selector).then((element) => PuthStandardPlugin.its(element, attribute));
    }

    public _type(selector: string, value: string, options = {}): Promise<this> {
        return this.act(() => this.resolveForTyping(selector), selector, async element => {
            if (options?.clear) {
                await PuthStandardPlugin.clear(element);
            }
            await type(element, value, options);
        }, { editable: true })
            .then(this.self);
    }

    public type(selector: string, value: string): Promise<this> {
        return this._type(selector, value, { clear: true });
    }

    public typeSlowly(selector: string, value: string, pause: int = 100): Promise<this> {
        return this._type(selector, value, { delay: pause, clear: true });
    }

    public append(selector: string, value: string): Promise<this> {
        return this._type(selector, value);
    }

    public appendSlowly(selector: string, value: string, pause: int = 100): Promise<this> {
        return this._type(selector, value, { delay: pause });
    }

    public clear(selector: string): Promise<this> {
        return this.act(() => this.resolveForTyping(selector), selector, element => PuthStandardPlugin.clear(element), { editable: true })
            .then(this.self);
    }

    public keys(selector: string, keys: string[] = []): Promise<this> {
        let parsed = keys.map((comb) => (Array.isArray(comb) ? comb.join('') : comb));

        return this.act(() => this.firstOrFail(selector), selector, element => type(element, parsed))
            .then(this.self);
    }

    // TODO check with laravel dusk community because the original function does not keep options select for multiple
    public async select(selector: string, value: null|string|(string[]) = null): Promise<this> {
        let element = await this.actionable(() => this.resolveForSelection(selector), selector);
        let options = await element.$$('option:not([disabled])');
        if (options.length === 0) {
            throw new ExpectationFailed('Element has no selectable/non-disabled options.');
        }
        value = value === null ? null : (!Array.isArray(value) ? [value] : value);
        this.dispatched();

        let select = (await PuthStandardPlugin.its(element, 'tagName') === 'SELECT') ? element : null;
        let isMultiple = Boolean(await PuthStandardPlugin.its(element, 'multiple'));

        if (select !== null) {
            if (isMultiple) {
                await PuthStandardPlugin.deselectAll(select);
            }
        }

        if (select != null) {
            if (value == null) {
                let options = await this.resolveSelectOptions(selector);
                await select.select(options[Math.floor(Math.random() * options.length)]);
            } else {
                await select.select(...value);
            }
        } else {
            if (value == null) {
                await options[Math.floor(Math.random() * options.length)].click();
            } else {
                const controlPressed = value.length > 1 && isMultiple;
                try {
                    if (controlPressed) await this.page.keyboard.down('Control');
                    for (let option of options) {
                        if (value.includes(await PuthStandardPlugin.its(option, 'value'))) {
                            await option.click();
                            if (!isMultiple) {
                                break;
                            }
                        }
                    }
                } finally {
                    if (controlPressed) await this.page.keyboard.up('Control');
                }
            }
        }

        return this.self();
    }

    public radio(selector: string, value: string): Promise<this> {
        return this.act(() => this.resolveForRadioSelection(selector, value), selector, element => element.click(), { pointer: true })
            .then(this.self);
    }

    public async _check(shouldBeChecked: boolean, selector: string, value: string|null = null): Promise<this> {
        let element = await this.actionable(() => this.resolveForChecking(selector, value), selector ?? '', { pointer: true });
        if (shouldBeChecked !== await PuthStandardPlugin.its(element, 'checked')) {
            this.dispatched();
            await element.click();
        }

        return this.self();
    }

    public check(selector: string, value: string|null = null): Promise<this> {
        return this._check(true, selector, value);
    }

    public uncheck(selector: string, value: string|null = null): Promise<this> {
        return this._check(false, selector, value);
    }

    public async drag(from: string, to: string): Promise<this> {
        let first = await this.actionable(() => this._waitFor(this.resolver(from)) as Promise<ElementHandle>, from, { pointer: true });
        let second = await this.actionable(() => this._waitFor(this.resolver(to)) as Promise<ElementHandle>, to, { target: false });
        this.dispatched();
        // One gesture: press on the source, move to the target, release. The move takes several steps because Chrome
        // starts the drag with the first move of the pressed mouse, and only a move after that enters the target.
        // Released after a single move, the drag drops nothing whenever the release comes before it has started.
        await first.hover();
        await this.page.mouse.down();
        await second.scrollIntoView();
        const point = await second.clickablePoint();
        await this.page.mouse.move(point.x, point.y, { steps: 5 });
        await this.page.mouse.up();

        return this.self();
    }

    public dragOffset(selector: string, x: int, y: int): Promise<this> {
        // Puppeteer's drag takes a point of the page, not an offset, and leaves the mouse pressed.
        return this.act(() => this.firstOrFail(selector), selector, async (element) => {
            await element.scrollIntoView();
            const point = await element.clickablePoint();
            await this.page.mouse.move(point.x, point.y);
            await this.page.mouse.down();
            await this.page.mouse.move(point.x + x, point.y + y);
            await this.page.mouse.up();
        }, { pointer: true })
            .then(this.self);
    }

    public dragUp(selector: string, offset: int): Promise<this> {
        return this.dragOffset(selector, 0, -offset);
    }

    public dragDown(selector: string, offset: int): Promise<this> {
        return this.dragOffset(selector, 0, offset);
    }

    public dragLeft(selector: string, offset: int): Promise<this> {
        return this.dragOffset(selector, -offset, 0);
    }

    public dragRight(selector: string, offset: int): Promise<this> {
        return this.dragOffset(selector, offset, 0);
    }

    public _waitFor(
        selector: string[] | string,
        options?: { timeout?: int|null; state?: 'visible' | 'hidden' | 'present' | 'missing' },
    ): Promise<ElementHandle|null> {
        options = { state: 'present', ...options };
        options.timeout = this.resolveTimeout(options.timeout);

        if (options?.state === 'missing') {
            return this.waitForNotPresent(selector as string, { timeout: options?.timeout ?? this.timeout }).then(_ => null);
        } else if (options?.state === 'visible') {
            // @ts-ignore
            options.visible = true;
        } else if (options?.state === 'hidden') {
            // @ts-ignore
            options.hidden = true;
        }

        // TODO fails if one of the selectors is not a valid css selector, but this function should work independent
        //      on all selectors. Need to implement a custom waitForSelector function to do so.
        selector = Array.isArray(selector) ? selector.join(', ') : selector;
        // return (
        //     Array.isArray(selector)
        //         ? Promise.any(selector.map((s) => this.site.waitForSelector(s, options)))
        //         : this.site.waitForSelector(selector, options)
        // ).catch((error) => {

        this.context.puth.logger.debug({ selector, options }, '_waitFor');

        // @ts-ignore
        return this.site.waitForSelector(selector, options).catch((error) => {
            this.context.puth.logger.debug(error, '_waitFor error');
            if (error instanceof AggregateError) {
                error = error.errors[0];
            }
            if (error instanceof TimeoutError) {
                throw new ExpectationFailed(
                    `Waited ${options?.timeout ?? this.timeout}ms for selector [${
                        Array.isArray(selector) ? selector.join(' | ') : selector
                    }]`,
                );
            }
            throw error;
        }).then((element) => {
            this.context.puth.logger.debug('_waitFor done')
            return element;
        });
    }

    public waitFor(selector: string, timeout: int|null = null): Promise<this> {
        return this._waitFor(selector, {state: 'visible', timeout}).then(this.self);
    }

    public waitUntilMissing(selector: string, timeout: int|null = null): Promise<this> {
        return this._waitFor(selector, {state: 'hidden', timeout}).then(this.self);
    }

    public waitForLink(link: string, timeout: int|null = null): Promise<Return<this>> {
        return this.assertSeeLink(link, 'a', {timeout});
    }

    public waitForInput(selector: string, timeout: int|null = null): Promise<this> {
        return this._waitFor(
            `input[name='${selector}'], textarea[name='${selector}'], select[name='${selector}']`,
            {state: 'visible', timeout},
        ).then(this.self);
    }

    // Waits until the location is the given URL or path.
    public waitForLocation(url: string, timeout: int|null = null): Promise<Return<this>> {
        return this.assertUrlIs(url, {timeout});
    }

    public async waitForEvent(type: string, target: string = '', timeout: int|null = null): Promise<this> {
        const timeoutInMs = this.resolveTimeout(timeout);
        const marker = `__puthEvent_${Date.now()}_${Math.random().toString(36).slice(2)}`;

        try {
            let eventTarget: EventTarget|string;

            if (target !== 'document' && target !== 'window') {
                // wait for the given target to be available
                eventTarget = await this.firstOrFail(target);
            } else {
                eventTarget = target;
            }

            await this.site.evaluate((eventTarget, type, marker) => {
                const target = typeof eventTarget === 'string'
                    ? eventTarget === 'document' ? document : window
                    : eventTarget;

                (globalThis as Record<string, boolean>)[marker] = false;
                target.addEventListener(type, () => {
                    (globalThis as Record<string, boolean>)[marker] = true;
                }, {once: true});
            }, eventTarget, type, marker);

            await this.site.waitForFunction(
                (marker) => (globalThis as Record<string, boolean>)[marker] === true,
                {timeout: timeoutInMs},
                marker,
            );
        } catch (error) {
            rethrowTargetChange(error);
            throw new ExpectationFailed(`Waited ${timeoutInMs}ms for event [${type}].`);
        } finally {
            await this.site.evaluate((marker) => delete (globalThis as Record<string, boolean>)[marker], marker).catch(() => undefined);
        }

        return this.self();
    }

    public waitForNotPresent(selector: string, options: {} = {}): Promise<this> {
        return this.site
            .waitForFunction(
                (s) => document.querySelector(s) === null,
                { ...options, timeout: this.resolveTimeout(options?.timeout), polling: 'mutation' },
                this.resolver(selector),
            )
            .then(this.self);
    }

    private _waitForTextIn(
        selector: string,
        text: string[] | string,
        options: { timeout?: int | null; ignoreCase?: boolean; missing?: boolean } = {},
    ) {
        if (!Array.isArray(text)) {
            text = [text];
        }
        selector = this.resolver(selector);
        options.timeout = this.resolveTimeout(options.timeout);

        return this.waitUntil(
            (t, s, ic, m) => {
                let innerText = document.querySelector(s)?.innerText ?? '';
                if (ic) {
                    innerText = innerText?.toLowerCase();
                    t = t.map((_t) => _t?.toLowerCase());
                }
                for (let _t of t) {
                    if (!innerText.includes(_t)) {
                        return m;
                    }
                }
                return !m;
            },
            [text, selector, options?.ignoreCase ?? false, options?.missing ?? false],
            `Waited ${options?.timeout ?? this.timeout}ms for text "${text}" in selector [${
                Array.isArray(selector) ? selector.join(' | ') : selector
            }]`,
            options,
        );
    }

    public waitForText(text: string[] | string, timeout: int | null = null, ignoreCase: boolean = false): Promise<this> {
        return this.waitForTextIn('', text, timeout, ignoreCase);
    }

    public waitUntilMissingText(text: string[] | string, timeout: int | null = null, ignoreCase: boolean = false): Promise<this> {
        return this.waitUntilMissingTextIn('', text, timeout, ignoreCase);
    }

    public waitForTextIn(selector: string, text: string[] | string, timeout: int | null = null, ignoreCase: boolean = false): Promise<this> {
        return this._waitForTextIn(selector, text, { timeout, ignoreCase });
    }

    public waitUntilMissingTextIn(selector: string, text: string[] | string, timeout: int | null = null, ignoreCase: boolean = false): Promise<this> {
        return this._waitForTextIn(selector, text, { timeout: timeout, ignoreCase, missing: true });
    }

    public waitUntil(pageFunction, args: any[] = [], message: string|null = null, options: { timeout?: int|null } = {}) {
        // The timeout is in the unit of the client like that of every other wait, seconds for PHP.
        return this.site
            .waitForFunction(pageFunction, { ...options, timeout: this.resolveTimeout(options?.timeout) }, ...args)
            .catch((error) => {
                if (error instanceof TimeoutError) {
                    throw new ExpectationFailed(message ?? `Failed to wait for function to be truthy.`);
                }
                throw error;
            })
            .then(this.self);
    }

    public waitUntilAttribute(selector: string, attribute: string, value: any, message: string, options: {} = {}) {
        if (!Array.isArray(value)) {
            value = [value];
        }
        return this._waitFor(selector, options).then((_) =>
            this.waitUntil(
                (s, a, v) => v.includes(document.querySelector(s)?.[a]),
                [selector, attribute, value],
                message,
                options,
            ),
        );
    }

    public waitUntilEnabled(selector: string, options: {} = {}): Promise<this> {
        return this.waitUntilAttribute(
            selector,
            'disabled',
            [undefined, null, false],
            `Waited %s seconds for element to be enabled`,
            options,
        ).then(this.self);
    }

    public waitUntilDisabled(selector: string, options: {} = {}): Promise<this> {
        return this.waitUntilAttribute(
            selector,
            'disabled',
            [true],
            `Waited %s seconds for element to be disabled`,
            options,
        ).then(this.self);
    }

    /**
     * @gen-returns RemoteObject|null
     * TODO gen-returns should be ElementHandle
     */
    public find(selector: string, options: {} = {}): Promise<ElementHandle | null> {
        // @ts-ignore
        return this._waitFor(this.resolver(selector), options);
    }

    /**
     * Applies the resolver to the selector
     *
     * @gen-returns RemoteObject[]
     * TODO gen-returns should be ElementHandle
     * TODO implement timeout
     */
    public findAll(selector: string[] | string, options: {} = {}): Promise<ElementHandle[]> {
        selector = this.resolver(selector);

        return this._waitFor(selector, options).then((_) => {
            if (Array.isArray(selector)) {
                return Promise.allSettled(selector.flatMap((s) => this.site.$$(s)))
                    .then((settled) => settled.map((s) => s?.value ?? null))
                    .then((found) => found.filter((f) => !!f))
                    .then((found) => found.flat());
            }

            return this.site.$$(selector);
        });
    }

    /**
     * Applies the resolver to the selector
     *
     * @gen-returns RemoteObject[]
     * TODO gen-returns should be ElementHandle
     */
    public findOrFail(selector: string[] | string, options: {} = {}): Promise<ElementHandle[]> {
        return this.findAll(selector, options).then((elements) => {
            if (elements.length === 0) {
                throw new ExpectationFailed(this.createElementNotFoundMessage(selector));
            }

            return elements;
        });
    }

    /**
     * Applies the resolver to the selector
     *
     * @gen-returns RemoteObject
     * TODO gen-returns should be ElementHandle
     */
    public firstOrFail(selector: string[] | string, options: {} = {}): Promise<ElementHandle> {
        return this.findOrFail(selector, options).then((found) => found[0]);
    }

    //// public keys(selector: string, keys: [string]|string) {
    ////
    //// }

    //// ELEMENT INTERACTION ///////////////////////////////////////////////////////////////////////////////////////////

    // Press the button with the given text or name.
    public press(button: string): Promise<this> {
        return this.act(() => this.resolveForButtonPress(button), button, (element) => element.click(), { pointer: true })
            .then(this.self);
    }

    // Press the button with the given text or name.
    public pressAndWaitFor(button: string): Promise<this> {
        return this.act(() => this.resolveForButtonPress(button), button, (element) =>
            element
                .click()
                .then((_) =>
                    this.expectsHandleFunction(
                        (handle, expected) => !!handle.disabled === expected,
                        element,
                        false,
                        `Expected element [${button}] to be enabled, but it wasn't.`,
                    ),
                ),
            { pointer: true },
        )
            .then(this.self);
    }

    //// ASSERTIONS ////////////////////////////////////////////////////////////////////////////////////////////////////

    // Assert that the page title is the given value.
    public assertTitle(title: string): Promise<Return<this>> {
        return expects(
            this.site.title(),
            isEqualTo,
            title,
            ({ actual }) => `Expected title [${title}] does not equal actual title [${actual}].`,
        ).then(this.selfWithAsserts());
    }

    // Assert that the page title contains the given value.
    public assertTitleContains(title: string): Promise<Return<this>> {
        return expects(
            this.site.title(),
            (actual, expected) => actual.includes(expected),
            title,
            ({ expected, actual }) => `Did not see expected value [${expected}] within title [${actual}].`,
        ).then(this.selfWithAsserts());
    }

    public async assertHasCookie(name: string): Promise<Return<this>> {
        return expects(
            (await this.getCookieByName(name))?.value,
            isNotNull,
            undefined,
            `Did not find expected cookie [${name}].`,
        ).then(this.selfWithAsserts());
    }

    public async assertCookieMissing(name: string): Promise<Return<this>> {
        return expects(
            (await this.getCookieByName(name))?.value,
            isNull,
            undefined,
            `Found unexpected cookie [${name}].`,
        ).then(this.selfWithAsserts());
    }

    public async assertCookieValue(name: string, value: string): Promise<Return<this>> {
        return expects(
            (await this.getCookieByName(name))?.value?.value ?? '',
            isEqualTo,
            value,
            ({ expected, actual }) =>
                `Cookie [${name}] had value [${actual?.value ?? ''}], but expected [${expected}].`,
        ).then(this.selfWithAsserts());
    }

    public assertSee(text: string, ignoreCase: boolean = false): Promise<Return<this>> {
        return this.assertSeeIn('', text, ignoreCase);
    }

    public assertDontSee(text: string, ignoreCase: boolean = false): Promise<Return<this>> {
        return this.assertDontSeeIn('', text, ignoreCase);
    }

    public assertSeeIn(selector: string, text: string, ignoreCase = false): Promise<Return<this>> {
        return this.firstOrFail(selector)
            .then((element) => PuthStandardPlugin.its(element, 'innerText'))
            .then((actual) =>
                expects(
                    actual,
                    (a, e) => (ignoreCase ? a.toLowerCase().includes(e.toLowerCase()) : a.includes(e)),
                    text,
                    ({ expected }) => `Did not see expected text [${expected}] within element [${selector}].`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    // Unlike assertSeeIn, the whole text of the element has to match, apart from surrounding and repeated whitespace.
    public assertTextIs(selector: string, text: string): Promise<Return<this>> {
        const normalize = (value: string) => String(value ?? '').replace(/\s+/g, ' ').trim();

        return this.firstOrFail(selector)
            .then((element) => PuthStandardPlugin.its(element, 'innerText'))
            .then((actual) =>
                expects(
                    normalize(actual),
                    isEqualTo,
                    normalize(text),
                    ({ actual }: { actual: string }) => `Expected text [${normalize(text)}] in element [${selector}], but found [${actual}].`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertDontSeeIn(selector: string, text: string, ignoreCase = false): Promise<Return<this>> {
        return this.firstOrFail(selector)
            .then((element) => PuthStandardPlugin.its(element, 'innerText'))
            .then((actual) =>
                expects(
                    actual,
                    (a, e) => !(ignoreCase ? a.toLowerCase().includes(e.toLowerCase()) : a.includes(e)),
                    text,
                    ({ expected }) => `Saw unexpected text [${expected}] within element [${selector}].`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertSeeAnythingIn(selector: string): Promise<Return<this>> {
        return this.firstOrFail(selector)
            .then((element) => PuthStandardPlugin.its(element, 'innerText'))
            .then((actual) =>
                expects(actual, isNotEmpty, undefined, `Saw unexpected text [''] within element [${selector}].`),
            )
            .then(this.selfWithAsserts());
    }

    public assertSeeNothingIn(selector: string): Promise<Return<this>> {
        return this.firstOrFail(selector)
            .then((element) => PuthStandardPlugin.its(element, 'innerText'))
            .then((actual) =>
                expects(actual, isEmpty, undefined, `Did not see expected text [''] within element [${selector}].`),
            )
            .then(this.selfWithAsserts());
    }

    // @codegen
    public assertCount(selector: string, count: int): Promise<Return<this>> {
        return expects(
            this.site.$$(this.resolver(selector)).then((elements) => elements.length),
            isEqualTo,
            count,
            ({ expected, actual }) =>
                `Expected [${expected}] elements matching selector [${selector}], but found [${actual}].`,
        ).then(this.selfWithAsserts());
    }

    public async assertScript(expression: string, expected: any = true): Promise<Return<this>> {
        return expects(
            this.site.evaluate(expression),
            isEqualTo,
            expected,
            `JavaScript expression [${expression}] mismatched.`,
        ).then(this.selfWithAsserts());
    }

    public assertSourceHas(code: string): Promise<Return<this>> {
        return expects(
            this.site.content(),
            (a, e) => a.includes(e),
            code,
            ({ expected }) => `Did not find expected source code [${expected}]`,
        ).then(this.selfWithAsserts());
    }

    public assertSourceMissing(code: string): Promise<Return<this>> {
        return expects(
            this.site.content(),
            (a, e) => !a.includes(e),
            code,
            ({ expected }) => `Found unexpected source code [${expected}]`,
        ).then(this.selfWithAsserts());
    }

    // As in Dusk, a link is seen when an element of the selector contains the text and is displayed.
    private seeLink(link: string, selector: string, options: { timeout?: int|null }, seen: boolean, message: string) {
        const prefix = this.options.resolver.prefix;
        message = prefix ? `${message} within [${prefix}].` : `${message}.`;

        return this.site
            .waitForFunction(
                (selector, text, seen) => seen === [...document.querySelectorAll(selector)].some(
                    (element) => (element.textContent ?? '').includes(text) && element.getClientRects().length > 0,
                ),
                { timeout: this.resolveTimeout(options?.timeout) },
                this.resolver(selector),
                link,
                seen,
            )
            .catch((error) => {
                if (error instanceof TimeoutError) {
                    throw new ExpectationFailed(message);
                }
                throw error;
            })
            .then(() => expects(true, isEqualTo, true, message))
            .then(this.selfWithAsserts());
    }

    // Assert that a link with the given text is displayed on the page
    public assertSeeLink(link: string, selector: string = 'a', options: {} = {}): Promise<Return<this>> {
        return this.seeLink(link, selector, options, true, `Did not see expected link [${link}]`);
    }

    // Assert that no link with the given text is displayed on the page
    public assertDontSeeLink(link: string, selector: string = 'a', options: {} = {}): Promise<Return<this>> {
        return this.seeLink(link, selector, options, false, `Saw unexpected link [${link}]`);
    }

    public assertInputValue(field: any, value: string): Promise<Return<this>> {
        return this.resolveForTyping(field)
            .then((element) =>
                expects(
                    PuthStandardPlugin.its(element, 'value'),
                    isEqualTo,
                    value,
                    ({ expected, actual }) =>
                        `Expected value [${expected}] for the [${field}] input does not equal the actual value [${actual}].`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertInputValueIsNot(field: any, value: string): Promise<Return<this>> {
        return this.resolveForTyping(field)
            .then((element) =>
                expects(
                    PuthStandardPlugin.its(element, 'value'),
                    isNotEqualTo,
                    value,
                    ({ expected, actual }) =>
                        `Expected value [${expected}] for the [${field}] input does not equal the actual value [${actual}].`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public resolveForTyping(selector: string) {
        let selectors: string[] = [];
        if (selector?.startsWith('#')) {
            selectors.push(selector);
        }
        selectors.push(`input[name='${selector}']`);
        selectors.push(`textarea[name='${selector}']`);
        selectors.push(selector);

        return this.firstOrFail(selectors);
    }

    public resolveForChecking(field: string | null, value: string | null = null) {
        let selectors: string[] = [];
        if (field?.startsWith('#')) {
            selectors.push(field);
        }

        let selector = 'input[type=checkbox]';
        if (field != null) {
            selector += `[name='${field}']`;
        }
        if (value != null) {
            selector += `[value='${value}']`;
        }
        selectors.push(selector);
        if (field != null) {
            selectors.push(field);
        }

        return this.firstOrFail(selectors);
    }

    public resolveForRadioSelection(field: string | null, value: string | null = null) {
        let selectors: string[] = [];
        if (field?.startsWith('#')) {
            selectors.push(field);
        }

        let selector = 'input[type=radio]';
        if (field != null) {
            selector += `[name='${field}']`;
        }
        if (value != null) {
            selector += `[value='${value}']`;
        }
        selectors.push(selector);
        if (field != null) {
            selectors.push(field);
        }

        return this.firstOrFail(selectors);
    }

    public resolveForSelection(field: string) {
        let selectors: string[] = [];
        if (field?.startsWith('#')) {
            selectors.push(field);
        }
        selectors.push(`select[name='${field}']`);
        selectors.push(field);

        return this.firstOrFail(selectors);
    }

    public resolveSelectOptions(field: string) {
        return this.resolveForSelection(field)
            .then((el) => el.evaluateHandle((handle) => [...handle.options].map((o) => o.value)))
            .then((handle) => handle.jsonValue());
    }

    public resolveForField(field: string) {
        let selectors: string[] = [];
        if (field?.startsWith('#')) {
            selectors.push(field);
        }
        selectors.push(`input[name='${field}']`);
        selectors.push(`textarea[name='${field}']`);
        selectors.push(`select[name='${field}']`);
        selectors.push(`button[name='${field}']`);
        selectors.push(field);

        return this.firstOrFail(selectors);
    }

    public resolveForButtonPress(field: string): Promise<ElementHandle> {
        let selectors: string[] = [field];

        selectors.push(`input[type=submit][name='${field}']`);
        selectors.push(`input[type=button][value='${field}']`);
        selectors.push(`button[name='${field}']`);

        return Promise.any([
            this.firstOrFail(selectors),
            this.site.waitForFunction(
                (selector, text) => {
                    let els = document.querySelectorAll(selector);
                    for (let i = 0; i < els.length; i++) {
                        if (els[i]?.value == text) {
                            return els[i];
                        }
                    }
                },
                { timeout: this.resolveTimeout(), polling: 'mutation' },
                this.resolver('input[type=submit]'),
                field,
            ) as Promise<ElementHandle>,
            this.site.waitForFunction(
                (selector, text) => {
                    let els = document.querySelectorAll(selector);
                    for (let i = 0; i < els.length; i++) {
                        if (els[i]?.innerText.includes(text)) {
                            return els[i];
                        }
                    }
                },
                { timeout: this.resolveTimeout(), polling: 'mutation' },
                this.resolver('button'),
                field,
            ) as Promise<ElementHandle>,
        ]).catch((error) => {
            if (error instanceof AggregateError) {
                error = error.errors[0];
            }
            if (error instanceof TimeoutError || error instanceof ExpectationFailed) {
                throw new ExpectationFailed(`Unable to locate button [${field}]`);
            }
            throw error;
        });
    }

    private resolveTimeout(timeout?: int|null) {
        const resolved = timeout ? (timeout * this.options.timeoutMultiplier) : this.timeout;

        return this.attempt?.timeout(resolved) ?? resolved;
    }

    public inputValue(field: any): Promise<string> {
        return this.resolveForTyping(field).then((element) => PuthStandardPlugin.its(element, 'value'));
    }

    public assertInputPresent(field: string, timeout: int|null = null): Promise<Return<this>> {
        return this.assertPresent(
            `input[name='${field}'], textarea[name='${field}'], select[name='${field}']`,
            { timeout },
        );
    }

    public assertInputMissing(field: string, timeout: int|null = null): Promise<Return<this>> {
        return this.assertMissing(`input[name='${field}'], textarea[name='${field}'], select[name='${field}']`, { timeout });
    }

    private _assertProperty(element: Promise<ElementHandle>, property, compareFn, expected, message) {
        return element
            .then((element) => expects(PuthStandardPlugin.its(element, property), compareFn, expected, message))
            .then(this.selfWithAsserts());
    }

    public assertChecked(field: string, value: string | null = null): Promise<Return<this>> {
        return this._assertProperty(
            this.resolveForChecking(field, value),
            'checked',
            isEqualTo,
            true,
            `Expected checkbox [${field}] to be checked, but it wasn't.`,
        );
    }

    public assertNotChecked(field: string, value: string | null = null): Promise<Return<this>> {
        return this._assertProperty(
            this.resolveForChecking(field, value),
            'checked',
            isEqualTo,
            false,
            `Checkbox [${field}] was unexpectedly checked.`,
        );
    }

    public async assertIndeterminate(field: string, value: string | null = null): Promise<Return<this>> {
        return this.assertNotChecked(field, value)
            .then((_) => this.firstOrFail(field))
            .then(async (element) =>
                expects(
                    (await PuthStandardPlugin.attr(element, 'indeterminate')) ||
                        (await PuthStandardPlugin.its(element, 'indeterminate')),
                    isEqualTo,
                    true,
                    `Checkbox [${field}] was not in indeterminate state.`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertRadioSelected(field: string, value: string): Promise<Return<this>> {
        return this._assertProperty(
            this.resolveForRadioSelection(field, value),
            'checked',
            isEqualTo,
            true,
            `Expected radio [${field}] to be selected, but it wasn't.`,
        );
    }

    public assertRadioNotSelected(field: string, value: string | null = null): Promise<Return<this>> {
        return this._assertProperty(
            this.resolveForRadioSelection(field, value),
            'checked',
            isEqualTo,
            false,
            `Radio [${field}] was unexpectedly selected.`,
        );
    }

    private selected(field: string, value: string[] | string): Promise<boolean> {
        if (!Array.isArray(value)) {
            value = [value];
        }

        return this.resolveForSelection(field)
            .then((el) => PuthStandardPlugin.selected(el))
            .then((selected) => value.every((v) => selected.includes(v)));
    }

    public assertSelected(field: string, value: string[] | string): Promise<Return<this>> {
        if (!Array.isArray(value)) {
            value = [value];
        }

        return expects(
            this.selected(field, value),
            isEqualTo,
            true,
            `Expected value [${value.join(',')}] to be selected for [${field}], but it wasn't.`,
        ).then(this.selfWithAsserts());
    }

    public assertNotSelected(field: string, value: string[] | string): Promise<Return<this>> {
        if (!Array.isArray(value)) {
            value = [value];
        }

        return expects(
            this.selected(field, value),
            isEqualTo,
            false,
            `Unexpected value [${value.join(',')}] selected for [${field}].`,
        ).then(this.selfWithAsserts());
    }

    public assertSelectHasOptions(field: string, values: string[]): Promise<Return<this>> {
        return this.resolveSelectOptions(field)
            .then((selectable) =>
                expects(
                    values.every((v) => selectable.includes(v)),
                    isEqualTo,
                    true,
                    `Expected options [${values.join(',')}] for selection field [${field}] to be available.`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertSelectMissingOptions(field: string, values: string[]): Promise<Return<this>> {
        return this.resolveSelectOptions(field)
            .then((selectable) =>
                expects(
                    selectable.some((s) => values.includes(s)),
                    isEqualTo,
                    false,
                    `Unexpected options [${values.join(',')}] for selection field [${field}].`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertSelectHasOption(field: string, value: string): Promise<Return<this>> {
        return this.assertSelectHasOptions(field, [value]);
    }

    public assertSelectMissingOption(field: string, value: string): Promise<Return<this>> {
        return this.assertSelectMissingOptions(field, [value]);
    }

    public assertValue(selector: string, value: string): Promise<Return<this>> {
        return this.firstOrFail(selector)
            .then((el) =>
                expects(
                    PuthStandardPlugin.its(el, 'value'),
                    isEqualTo,
                    value,
                    `Did not see expected value [${value}] within element [${selector}].`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertValueIsNot(selector: string, value: string): Promise<Return<this>> {
        return this.firstOrFail(selector)
            .then((el) =>
                expects(
                    PuthStandardPlugin.its(el, 'value'),
                    isNotEqualTo,
                    value,
                    `Saw unexpected value [${value}] within element [${selector}].`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    // private ensureElementSupportsValueAttribute(element: any, fullSelector: string): void {
    //     const allowed = ['textarea', 'select', 'button', 'input', 'li', 'meter', 'option', 'param', 'progress'];
    //     if (!allowed.includes(element.tagName.toLowerCase())) {
    //         throw new Error(`This assertion cannot be used with the element [${fullSelector}].`);
    //     }
    // }

    public assertAttribute(selector: string, attribute: string, value: string): Promise<Return<this>> {
        return this.firstOrFail(selector)
            .then((el) =>
                expects(
                    PuthStandardPlugin.attr(el, attribute),
                    isEqualTo,
                    value,
                    `Did not see expected attribute [${attribute}] within element [${selector}].`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertAttributeMissing(selector: string, attribute: string): Promise<Return<this>> {
        return this.firstOrFail(selector)
            .then((el) =>
                expects(
                    PuthStandardPlugin.attr(el, attribute),
                    isEqualTo,
                    null,
                    `Saw unexpected attribute [${attribute}] within element [${selector}].`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertAttributeContains(selector: string, attribute: string, value: string): Promise<Return<this>> {
        return this.firstOrFail(selector)
            .then(
                this.eEHW(
                    (element, expected, attribute) => element.getAttribute(attribute)?.includes(expected),
                    value,
                    async ({ element }) =>
                        `Attribute '${attribute}' does not contain [${value}]. Full attribute value was [${await PuthStandardPlugin.attr(
                            element,
                            attribute,
                        )}].`,
                    attribute,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertAttributeDoesntContain(selector: string, attribute: string, value: string): Promise<Return<this>> {
        return this.firstOrFail(selector)
            .then(
                this.eEHW(
                    (element, expected, attribute) => !element.getAttribute(attribute)?.includes(expected),
                    value,
                    async ({ element }) =>
                        `Attribute '${attribute}' contains [${value}]. Full attribute value was [${await PuthStandardPlugin.attr(
                            element,
                            attribute,
                        )}].`,
                    attribute,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertAriaAttribute(selector: string, attribute: string, value: string): Promise<Return<this>> {
        return this.assertAttribute(selector, `aria-${attribute}`, value);
    }

    public assertDataAttribute(selector: string, attribute: string, value: string): Promise<Return<this>> {
        return this.assertAttribute(selector, `data-${attribute}`, value);
    }

    public async assertVisible(selector: string, options: {} = {}): Promise<Return<this>> {
        return this._waitFor(this.resolver(selector), { ...options, state: 'visible' })
            .then((element) => expects(element, isNotNull, undefined, `Element [${selector}] is not visible.`))
            .then(this.selfWithAsserts());
    }

    public async assertMissing(selector: string, options: {} = {}): Promise<Return<this>> {
        // As in Dusk, an element that is in the page but not displayed is missing. Waiting for a hidden element
        // resolves with it then, and with null when it is not in the page.
        return this._waitFor(this.resolver(selector), { ...options, state: 'hidden' })
            .catch((error) => {
                if (error instanceof ExpectationFailed) {
                    throw new ExpectationFailed(`Saw unexpected element [${selector}].`);
                }
                throw error;
            })
            .then(() => expects(null, isNull, undefined, `Saw unexpected element [${selector}].`))
            .then(this.selfWithAsserts());
    }

    public async assertPresent(selector: string, options: {} = {}): Promise<Return<this>> {
        return this._waitFor(this.resolver(selector), options).then(this.selfWithAsserts());
    }

    public assertNotPresent(selector: string, options: {} = {}): Promise<Return<this>> {
        return this.waitForNotPresent(selector, options).then(this.selfWithAsserts());
    }

    // public async assertDialogOpened(message: string): Promise<Return<this>> {
    //     const actual = await this.site.waitForEvent('dialog').then((d) => d.message());
    //     return expects(
    //         actual,
    //         message,
    //         ({ expected, actual }) => `Expected dialog message [${expected}] does not equal actual message [${actual}].`,
    //     ).then(this.selfWithAsserts());
    // }

    public assertEnabled(field: string): Promise<Return<this>> {
        return this.resolveForField(field)
            .then((el) =>
                this.expectsHandleFunction(
                    (handle, expected) => !!handle.disabled === expected,
                    el,
                    false,
                    `Expected element [${field}] to be enabled, but it wasn't.`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertDisabled(field: any): Promise<Return<this>> {
        return this.resolveForField(field)
            .then((element) =>
                expects(
                    PuthStandardPlugin.its(element, 'disabled'),
                    isEqualTo,
                    true,
                    `Expected element [${field}] to be disabled, but it wasn't.`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertButtonEnabled(button: any): Promise<Return<this>> {
        return this.resolveForButtonPress(button)
            .then((element) =>
                expects(
                    PuthStandardPlugin.its(element, 'disabled'),
                    isEqualTo,
                    false,
                    `Expected button [${button}] to be enabled, but it wasn't.`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertButtonDisabled(button: string): Promise<Return<this>> {
        return this.resolveForButtonPress(button)
            .then((element) =>
                expects(
                    PuthStandardPlugin.its(element, 'disabled'),
                    isEqualTo,
                    true,
                    `Expected button [${button}] to be disabled, but it wasn't.`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertFocused(field: string): Promise<Return<this>> {
        return this.resolveForField(field)
            .then(
                this.eEHW(
                    (element) => document?.activeElement === element,
                    null,
                    `Expected element [${field}] to be focused, but it wasn't.`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertNotFocused(field: string): Promise<Return<this>> {
        return this.resolveForField(field)
            .then(
                this.eEHW(
                    (element) => document?.activeElement !== element,
                    null,
                    `Expected element [${field}] not to be focused, but it was.`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public assertVue(key: string, value: any, componentSelector: string | null = null): Promise<Return<this>> {
        const actual = () => this.vueAttribute(componentSelector, key);
        return expects(actual, isEqualTo, value, `Vue attribute for key [${key}] mismatched.`).then(
            this.selfWithAsserts(),
        );
    }

    public assertVueIsNot(key: string, value: any, componentSelector: string | null = null): Promise<Return<this>> {
        const actual = () => this.vueAttribute(componentSelector, key);
        return expects(actual, isNotEqualTo, value, `Vue attribute for key [${key}] should not equal [${value}].`).then(this.selfWithAsserts());
    }

    public assertVueContains(key: string, value: any, componentSelector: string | null = null): Promise<Return<this>> {
        const actual = () => this.vueAttribute(componentSelector, key);
        return expects(
            actual,
            (a, e) => Array.isArray(a) && a.includes(e),
            value,
            () => `The attribute for key [${key}] is not an array that contains [${value}].`,
        ).then(this.selfWithAsserts());
    }

    public assertVueDoesntContain(key: string, value: any, componentSelector: string | null = null): Promise<Return<this>> {
        return this.assertVueDoesNotContain(key, value, componentSelector);
    }

    public assertVueDoesNotContain(key: string, value: any, componentSelector: string | null = null): Promise<Return<this>> {
        const actual = () => this.vueAttribute(componentSelector, key);
        return expects(
            actual,
            (a, e) => Array.isArray(a) && !a.includes(e),
            value,
            () => `Vue attribute for key [${key}] should not contain [${value}].`,
        ).then(this.selfWithAsserts());
    }

    public vueAttribute(componentSelector: string | null, key: string): any {
        const script = `JSON.parse(JSON.stringify((function() {
            const el = document.querySelector('${this.resolver(componentSelector)}');
            if (!el) return undefined;
            if (typeof el.__vue__ !== 'undefined') return el.__vue__.${key};
            try {
              const attr = el.__vueParentComponent.ctx.${key};
              if (typeof attr !== 'undefined') return attr;
            } catch (_) {}
            return el.__vueParentComponent.setupState.${key} ?? null;
        })()));`;
        return this.site.evaluate(script);
    }

    // Assert that the current URL (without the query string) matches the given string.
    public assertUrlIs(url: string, options: {} = {}): Promise<Return<this>> {
        return this.eW(
            options,
            (u) => {
                if (u.startsWith('http://') || u.startsWith('https://') || u.startsWith('about:')) {
                    let _url = new URL(window.location.href);
                    let url = (_url.protocol === 'about:') ?
                        (_url.protocol + _url.pathname)
                        : `${_url.protocol}//${_url.hostname}${_url.port ? (':' + _url.port) : ''}${_url.pathname}`;
                    
                    return u == url || u == window.location.toString();
                }
                
                return window.location.pathname == u;
            },
            url,
        )
            .catch((error) => {
                rethrowTargetChange(error);
                let actual = this.url();
                throw new ExpectationFailed(
                    `Actual URL [${actual}] does not equal expected URL [${url}].`,
                    url,
                    actual,
                );
            })
            .then(this.selfWithAsserts());
    }

    // Resolves when the property of the location matches, and rejects with the timeout of the wait otherwise. The
    // assertions that use it give the failure its message.
    public _assertLocationProperty(property: string, expected: string, matches: boolean = true, trimEnd: int = 0): Promise<void> {
        return this.eW(
            {},
            (u, m, p, te) =>
                new RegExp('^' + u.replace(/\*/g, '.*') + '$').test(
                    window.location[p].substring(0, window.location[p].length - te),
                ) === m,
            expected,
            matches,
            property,
            trimEnd,
        ).then(() => {});
    }

    private _assertSchemeIs(scheme: string, matches: boolean = true): Promise<Return<this>> {
        return this._assertLocationProperty('protocol', scheme, matches, 1)
            .catch((error) => {
                rethrowTargetChange(error);
                throw new ExpectationFailed(
                    matches
                        ? `Actual scheme [${this.scheme()}] does not equal expected scheme [${scheme}].`
                        : `Scheme [${scheme}] should not equal the actual value.`,
                    scheme,
                    this.scheme(),
                );
            })
            .then(this.selfWithAsserts());
    }

    // Assert that the current scheme matches the given scheme.
    public assertSchemeIs(scheme: string): Promise<Return<this>> {
        return this._assertSchemeIs(scheme);
    }

    // Assert that the current scheme does not match the given scheme.
    public assertSchemeIsNot(scheme: string): Promise<Return<this>> {
        return this._assertSchemeIs(scheme, false);
    }

    private _assertPathIs(path: string, matches: boolean = true): Promise<Return<this>> {
        return this._assertLocationProperty('pathname', path, matches)
            .catch((error) => {
                rethrowTargetChange(error);
                throw new ExpectationFailed(
                    matches
                        ? `Actual path [${this.path()}] does not equal expected path [${path}].`
                        : `Path [${path}] should not equal the actual value.`,
                    path,
                    this.path(),
                );
            })
            .then(this.selfWithAsserts());
    }

    // Assert that the current URL path matches the given pattern.
    public assertPathIs(path: string): Promise<Return<this>> {
        return this._assertPathIs(path);
    }

    // Assert that the current URL path does not match the given path.
    public assertPathIsNot(path: string): Promise<Return<this>> {
        return this._assertPathIs(path, false);
    }

    // Assert that the current host matches the given host.
    public assertHostIs(host: string): Promise<Return<this>> {
        return expects(
            this.host(),
            isEqualTo,
            host,
            `Actual host [${this.host()}] does not equal expected host [${host}].`,
        ).then(this.selfWithAsserts());
    }

    // Assert that the current host does not match the given host.
    public assertHostIsNot(host: string): Promise<Return<this>> {
        return expects(this.host(), isNotEqualTo, host, `Host [${host}] should not equal the actual value.`).then(
            this.selfWithAsserts(),
        );
    }

    // Assert that the current port matches the given port.
    public assertPortIs(port: string): Promise<Return<this>> {
        return expects(
            this.port(),
            isEqualTo,
            port,
            `Actual host [${this.port()}] does not equal expected port [${port}].`,
        ).then(this.selfWithAsserts());
    }

    // Assert that the current host does not match the given host.
    public assertPortIsNot(port: string): Promise<Return<this>> {
        return expects(this.port(), isNotEqualTo, port, `Port [${port}] should not equal the actual value.`).then(
            this.selfWithAsserts(),
        );
    }

    // Assert that the current URL path begins with given path.
    public assertPathBeginsWith(path: string): Promise<Return<this>> {
        return expects(
            this.path(),
            isStartingWith,
            path,
            `Actual path [${this.path()}] does not begin with expected path [${path}].`,
        ).then(this.selfWithAsserts());
    }

    // Assert that the current URL path ends with the given path.
    public assertPathEndsWith(path: string): Promise<Return<this>> {
        return expects(
            this.path(),
            isEndingWith,
            path,
            `Actual path [${this.path()}] does not end with expected path [${path}].`,
        ).then(this.selfWithAsserts());
    }

    // Assert that the current URL path contains the given path.
    public assertPathContains(path: string): Promise<Return<this>> {
        return expects(
            this.path(),
            isIncluding,
            path,
            `Actual path [${this.path()}] does not contain the expected string [${path}].`,
        ).then(this.selfWithAsserts());
    }

    private _assertHasQueryStringParameter(name: string, matches: boolean = true) {
        return this.eW({}, (n, m) => new URLSearchParams(window.location.search).has(n) === m, name, matches).catch(
            (error) => {
                rethrowTargetChange(error);
                throw new ExpectationFailed(
                    matches
                        ? `Did not see expected query string parameter [${name}] in [${this.url()}]`
                        : `Found unexpected query string parameter [${name}] in [${this.url()}]`,
                );
            },
        );
    }

    // Like _assertLocationProperty, for a parameter of the query string.
    public _assertQueryStringParameter(name: string, value: string | null = null, matches: boolean = true): Promise<void> {
        return this._assertHasQueryStringParameter(name, matches).then((_) =>
            this.eW(
                {},
                (q, v, m) => {
                    let search = new URLSearchParams(window.location.search);
                    if (!search.has(q) === m) {
                        return false;
                    }
                    if (v == null) {
                        return true;
                    }

                    return (search.get(q) === v) === m;
                },
                name,
                value,
                matches,
            ),
        ).then(() => {});
    }

    public assertQueryStringHas(name: string, value: string | null = null): Promise<Return<this>> {
        if (value == null) {
            return this._assertHasQueryStringParameter(name).then(this.selfWithAsserts());
        }

        return this._assertQueryStringParameter(name, value)
            .catch((error) => {
                rethrowTargetChange(error);
                if (!(error instanceof ExpectationFailed)) {
                    throw new ExpectationFailed(
                        `Query string parameter [${name}] had value [${this._url().searchParams.get(
                            name,
                        )}], but expected [${value}].`,
                    );
                }
                throw error;
            })
            .then(this.selfWithAsserts());
    }

    public assertQueryStringMissing(name: string): Promise<Return<this>> {
        return this._assertHasQueryStringParameter(name, false).then(this.selfWithAsserts());
    }

    // Assert that the current URL fragment matches the given pattern.
    public assertFragmentIs(fragment: string): Promise<Return<this>> {
        return this.eW(
            {},
            (f) =>
                new RegExp('^' + f.replace(/\*/g, '.*') + '$').test(
                    window.location.hash.substring(1, window.location.hash.length),
                ),
            fragment,
        )
            .catch((error) => {
                rethrowTargetChange(error);
                throw new ExpectationFailed(
                    `Actual fragment [${this._url().hash.substring(
                        1,
                        this._url().hash.length,
                    )}] does not equal expected fragment [${fragment}].`,
                );
            })
            .then(this.selfWithAsserts());
    }

    // Assert that the current URL fragment begins with given fragment.
    public assertFragmentBeginsWith(fragment: string): Promise<Return<this>> {
        return this.eW(
            {},
            (f) => window.location.hash.substring(1, window.location.hash.length).startsWith(f),
            fragment,
        )
            .catch((error) => {
                rethrowTargetChange(error);
                throw new ExpectationFailed(
                    `Actual fragment [${this._url().hash.substring(
                        1,
                        this._url().hash.length,
                    )}] does not begin with expected fragment [${fragment}].`,
                );
            })
            .then(this.selfWithAsserts());
    }

    // Assert that the current URL fragment does not match the given fragment.
    public assertFragmentIsNot(fragment: string): Promise<Return<this>> {
        return this.eW({}, (f) => window.location.hash.substring(1, window.location.hash.length) != f, fragment)
            .catch((error) => {
                rethrowTargetChange(error);
                throw new ExpectationFailed(
                    `Actual fragment [${this._url().hash.substring(
                        1,
                        this._url().hash.length,
                    )}] does not begin with expected fragment [${fragment}].`,
                );
            })
            .then(this.selfWithAsserts());
    }

    public resolver(selector: string[] | string | null): string {
        if (Array.isArray(selector)) {
            return selector
                .map((s) => {
                    try {
                        return this.resolver(s);
                    } catch (e) {
                        return null;
                    }
                })
                .filter((i) => !!i);
        }
        if (selector == null) {
            selector = '';
        }
        if (selector.startsWith('xpath//')) {
            if (process.versions.bun) {
                this.context.puth.logger.warn('XPath selectors are only supported on the root document when using Bun.');
                return selector;
            }

            return `::-p-xpath(${selector.replace('xpath//', '')})`;
        }
        if (selector.endsWith('[]')) {
            throw new Error('Invalid selector, can not end with "[]".');
        }

        const original = selector;
        for (const [key, value] of Object.entries(this.options.resolver.elements ?? {})) {
            selector = selector.replaceAll(key, value);
        }
        if (selector.startsWith('@') && selector === original) {
            selector = selector.replace(/@(\S+)/g, `[${this.options.resolver.finder}="$1"]`);
        }

        return withPrefix(this.options.resolver.prefix, selector);
    }

    private _waitForDialog(): Promise<Dialog> {
        let dialog = this.context.isPageBlockedByDialog(this.page);
        if (dialog !== false) {
            return Promise.resolve(dialog);
        }

        let { promise, resolve, reject } = Promise.withResolvers<Dialog>();
        this.context.waitingForDialog.push({page: this.page, resolve, reject});
        return promise;
    }

    public waitForDialog(): Promise<this> {
        return this._waitForDialog().then(this.self);
    }

    public assertDialogOpened(message: string): Promise<Return<this>> {
        return this._waitForDialog()
            .then((dialog) =>
                expects(
                    dialog.message(),
                    isEqualTo,
                    message,
                    `Expected dialog message [${message}] does not equal actual message [${dialog.message()}].`,
                ),
            )
            .then(this.selfWithAsserts());
    }

    public typeInDialog(value: string): Promise<this> {
        return this._waitForDialog()
            .then((dialog) => {
                this.dialogTypeCache += value;
            })
            .then(this.self);
    }

    public acceptDialog(value: string | null = null): Promise<this> {
        return this._waitForDialog()
            .then((dialog) => dialog.accept(value ?? this.dialogTypeCache ?? undefined))
            .finally(() => {
                this.dialogTypeCache = '';
                this.context.caches.dialog.delete(this.page);
            })
            .then(this.self);
    }

    public dismissDialog(): Promise<this> {
        return this._waitForDialog()
            .then((dialog) => dialog.dismiss())
            .finally(() => {
                this.dialogTypeCache = '';
                this.context.caches.dialog.delete(this.page);
            })
            .then(this.self);
    }

    private _dialog(): Dialog {
        if (!this.context.isPageBlockedByDialog(this.page)) {
            throw new ExpectationFailed('Expected page to have an open dialog but non was found.');
        }

        let dialog = this.context.caches.dialog.get(this.page);
        if (dialog == null) {
            throw new ExpectationFailed('Expected page to have an open dialog but non was found.');
        }

        return dialog;
    }

    //// MOUSE /////////////////////////////////////////////////////////////////////////////////////////////////////////
    public mouseover(selector: string): Promise<this> {
        return this.act(() => this.firstOrFail(selector), selector, (element) => element.hover(), { pointer: true })
            .then(this.self);
    }

    private expectsHandleFunction(evalFn, handle, expected, message, ...args) {
        return this.site
            .waitForFunction(evalFn, { timeout: this.resolveTimeout(), polling: 'mutation' }, handle, expected, ...args)
            .catch(async (error) => {
                throw new ExpectationFailed(
                    await resolveValue(message, { expected, actual: undefined, element: handle }),
                    expected,
                    undefined,
                );
            });
    }

    private eEHW(evalFn, expected, message, ...args) {
        return (handle) => this.expectsHandleFunction(evalFn, handle, expected, message, ...args);
    }

    private eW(options, evalFn, ...args) {
        return this.site.waitForFunction(
            evalFn,
            { polling: 'mutation', ...options, timeout: this.resolveTimeout(options?.timeout) },
            ...args,
        );
    }

    private createElementNotFoundMessage(selector: string[] | string) {
        return `Element [${Array.isArray(selector) ? selector.join(' | ') : selector}] not found.`;
    }

    public isPage() {
        return this.site instanceof Page;
    }
}
