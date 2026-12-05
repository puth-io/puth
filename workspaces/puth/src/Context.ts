import {v4} from 'uuid';
import {
    Dialog,
    Frame,
    Page,
    Target,
    ConsoleMessage,
    Browser as PPTRBrowser,
    BrowserContext,
    CDPSession,
    HTTPRequest,
    HTTPResponse,
    ConnectionClosedError,
    type Protocol,
    // @ts-ignore
    TargetCloseError,
} from 'puppeteer-core';
import Generic from './Generic';
import * as Utils from './Utils';
import { Puth } from './Puth';
import PuthContextPlugin from './PuthContextPlugin';
import {PUTH_EXTENSION_CODEC} from './handlers/WebsocketHandler';
import mitt, {type Emitter, type Handler, type WildcardHandler} from './utils/Emitter';
import path from 'node:path';
import {encode} from '@msgpack/msgpack';
import {promises as fsPromise} from 'node:fs';
import { Return } from './context/Return';
import {ContextStatus, Constructors, ConstructorValues, SNAPSHOT_VERSION, type IExpectation, type ICommand} from '@puth/core';
import {tmpdir} from 'node:os';
import { Browser, ExpectationFailed } from './shims/Browser';
import { type BrowserRefContext } from './handlers/BrowserHandler';
import { CallStack } from './utils/CallStack';
import { PortalQueue, type PortalFailure, type PortalRequest, type PortalResponse } from './utils/PortalQueue';
import { Call } from './utils/Call';
import { createHash } from 'node:crypto';
import { PageClosedError, isConnectionLost, isNavigationError, isPageClosed } from './utils/TargetErrors';
import { CallAttempt, browserCallKind, runBrowserCall } from './utils/CallRetry';
import { PageStability } from './utils/PageStability';
import { PortalHandoff } from './utils/PortalHandoff';
import { PortalSocket } from './utils/PortalSocket';
import { DomRecorder, type DomFrameLink, type DomRecorderPacket } from './utils/DomRecorder';
import { pruneSnapshots } from './utils/SnapshotRetention';
import { compress } from './utils/Compression';
import { trackMousePosition } from './utils/MousePosition';

const {writeFile, mkdtemp} = fsPromise;

type ContextEvents = {
    'call': any,
    'get': any,
    'set': any,
    'delete': any,
    'destroying': any,
    'browser:connected': {browser: PPTRBrowser},
    'browser:disconnected': {browser: PPTRBrowser},
    'page:created': {browser?: PPTRBrowser, browserContext: BrowserContext, page: Page},
    'page:closed': {browser: PPTRBrowser, page: Page},
    'call:apply:before': {command: ICommand|undefined, page: Page},
    'call:apply:after': {command: ICommand|undefined, page: Page},
    'call:apply:error': {error: any, command: ICommand|undefined, page: Page},
    'call:expectation:error': {expectation: IExpectation, command: ICommand|undefined, page: Page},
    'frames:changed': {enabled: boolean},
}

type ContextOptions = {
    debug: boolean|undefined;
    detour: boolean|undefined;
    /** Records the DOM of each page for the GUI's Before/After views. On by default when snapshots are. */
    dom: boolean|undefined;
    /** Records the frames Chrome paints, off by default. Context.enableFrames() turns them on later. */
    frames: boolean|undefined;
    portal: boolean|undefined;
    snapshot: boolean|undefined;
    test: {
        name: undefined|string;
        status: undefined|ContextStatus.FAILED|ContextStatus.SUCCESSFUL|ContextStatus.PENDING;
    };
    group: string|undefined;
    status: string|undefined;
    timeouts?: {
        actionSettle?: number;
        command?: number;
        pageLoad?: number;
        portal?: number;
    };
    dev: boolean|undefined;
    track: string[]|undefined;
}
type ContextCaches = {
    snapshot: {
        lastHtml: string;
    };
    dialog: Map<Page, Dialog>;
}

// Closing a page usually rejects whatever runs on it, and calls such as Browser.quit() close their own page and
// succeed. Only calls that are still pending after this delay are settled as failed.
const PAGE_CLOSED_SETTLE_DELAY = 1000;
// How long a new tab is held at most until the portal is enabled on its page.
const PORTAL_NEW_PAGE_HOLD = 2000;

const DEFAULT_PORTAL_TIMEOUT = 120 * 1000;

const DEFAULT_PAGE_LOAD_TIMEOUT = 30 * 1000;

const DEFAULT_ACTION_SETTLE_TIMEOUT = 0;

const PAGE_CLOSING_CALLS = ['close', 'quit'];

// Bodies the DOM replay serves to the rebuilt documents. Larger ones are left out of the recording.
const DOM_RESOURCE_TYPES = ['stylesheet', 'font', 'image'];
const MAX_DOM_RESOURCE_SIZE = 10 * 1024 * 1024;

// Calls on puppeteer objects that act on the page. Unlike the Browser shim they do not report when they did.
const PAGE_ACTION = /^(click|drag|drop|focus|hover|press|select|tap|type)/;

type PsuriResponseHandler = (
    error: undefined|PortalFailure,
    status: number,
    data: string,
    headers: Protocol.Fetch.HeaderEntry[],
) => Promise<void>;

/**
 * @codegen
 */
class Context extends Generic {
    private readonly _id: string = v4();
    private readonly _type: string = 'Context';
    private readonly _puth: Puth;
    private readonly _emitter: Emitter<ContextEvents>;
    private readonly _createdAt: number;
    private _lastActivity: number;

    private options: ContextOptions;
    private plugins: PuthContextPlugin[] = [];
    private eventFunctions: [any, string, () => {}][] = [];
    private cleanupCallbacks: any = [];

    public caches: ContextCaches = {
        snapshot: {
            lastHtml: '',
        },
        dialog: new Map<Page, Dialog>(),
    };

    public shouldSnapshot: boolean = false;

    public test: {
        name: string;
        status: ContextStatus.FAILED|ContextStatus.SUCCESSFUL|ContextStatus.PENDING;
    } = {
        name: '',
        status: ContextStatus.PENDING,
    };

    public destroying: boolean = false;

    lastCallerPromise?: {
        resolve: (value: any) => void;
        reject: (reason?: any) => void;
    };

    public browsers: BrowserRefContext[] = [];

    constructor(puth: Puth, options: any = {}) {
        super();

        this._puth = puth;
        this._emitter = mitt<ContextEvents>();
        this._createdAt = Date.now();
        this._lastActivity = this._createdAt;

        this.options = options;
        this.shouldSnapshot = this.options?.snapshot === true || this.debug;

        this.test.name = options?.test?.name ?? '';

        if (this.shouldSnapshot) { // Track context creation
            this.puth.snapshotHandler.pushToCache(this, {
                ...this.serialize(), // TODO remove -> GUI needs to use packet.context
                context: this.serialize(),
                type: 'context',
                snapshotVersion: SNAPSHOT_VERSION,
                options: this.options,
                createdAt: this.createdAt,
                timestamp: Date.now(),
            });
        }
    }

    async setup() {
        for (let pluginClass of this.puth.contextPlugins) {
            let plugin = new pluginClass();
            await plugin.install(this);
            this.plugins.push(plugin);
        }
    }

    // public async connectBrowser(options): Promise<PPTRBrowser> {
    //     return await puppeteer.connect(options)
    //         .then(browser => this.handleNewBrowser(browser));
    // }

    public async createBrowserRef(options: any = {}): Promise<BrowserRefContext> {
        // The options are the parameters of the recorded call, so they stay as the client sent them.
        options = { ...options };
        if (! options.executablePath && this.puth.installedBrowser?.executablePath) {
            options.executablePath = this.puth.installedBrowser.executablePath;
        }

        let rv = await this.puth.browserHandler.launch(options, this);
        this.browsers.push(rv);
        //         .then(() => this.emitter.emit('browser:connected', {browser}))

        try {
            await this.trackBrowser(rv.context);
        } catch (error) {
            await this.destroyBrowserContext(rv).catch(destroyError => {
                this.puth.logger.error({error: destroyError}, 'Could not release browser after failed setup');
            });
            throw error;
        }

        return rv;
    }

    // The id under which each browser was first returned to the client, which is the one of createBrowserShim.
    private browserIds = new WeakMap<BrowserContext, string>();

    /**
     * The id that tells a client which of its browsers sent a portal request.
     *
     * Rules:
     * - It is the id of the remote object that createBrowserShim returned, so the client has it already.
     * - Every page of the browser has it: tabs and popups it opens, and their frames.
     * - Shims made from a browser, like a clone or a frame, are remote objects with ids of their own. Their
     *   requests still have the id of the browser they were made from.
     * - A browser that was never returned as a shim, like one of createBrowser, has none.
     */
    public portalBrowserId(page: Page): string|undefined {
        return this.browserIds.get(page.browserContext());
    }

    returnCached(object, type?: string, represents?: string, id?: string) {
        const reference = super.returnCached(object, type, represents, id);
        if (object instanceof Browser && ! this.browserIds.has(object.browserContext)) {
            this.browserIds.set(object.browserContext, reference.id);
        }

        return reference;
    }

    public async createBrowser(options: any = {}): Promise<BrowserContext> {
        return await this.createBrowserRef(options).then(({ref, context}) => context);
    }

    // @codegen
    public async createBrowserShim(options: {} = {}, shimOptions: {} = {}): Promise<Browser> {
        return await this.createBrowserRef(options)
            .then(brc => brc.context.pages()
                .then(pages => pages.length > 0 ? pages[0] : brc.context.newPage())
                .then(page => new Browser(brc, page, shimOptions))
            );
    }

    // public async createBrowserShimForPage(page: Page): Promise<Browser> {
    //     return new Browser(this, page);
    // }
    
    destroyingTimeout?: NodeJS.Timeout;
    private teardownPromise?: Promise<boolean>;
    
    // when client call destroy() without 'immediately=true' we delay the actual destroy by destroyingDelay ms
    // this is to catch all screencast frames when the call ends too fast
    // @codegen
    public async destroy(options: any = {}): Promise<boolean> {
        if (this.teardownPromise !== undefined) {
            return this.teardownPromise;
        }

        if (! options?.immediately) {
            clearTimeout(this.destroyingTimeout);
            this.destroyingTimeout = setTimeout(() => {
                void this.destroy({...options, immediately: true, initiator: 'timeout'});
            }, 400);

            return false;
        }
        
        clearTimeout(this.destroyingTimeout);
        this.teardownPromise = this.teardown(options);

        return this.teardownPromise;
    }

    // Every step runs even if an earlier one failed, so a failure cannot leak the remaining resources.
    private async teardown(options: any): Promise<boolean> {
        this.destroying = true;
        this.portalHandoff?.end('context-destroyed');
        this.portalSocket?.close();

        if (this.test.status === ContextStatus.PENDING) { // succeed test if not defined by client
            this.testSuccess();
        }

        // The last command's After is the state the pages ended in.
        await Promise.all([...this.domRecorders.values()].map(recorder => recorder.flush()));

        try {
            if (options?.save) {
                await this.saveContextSnapshot(options.save);
            } else if (this.debug && this.test.status === ContextStatus.FAILED) {
                await this.saveContextSnapshot({to: 'file'});
            }
        } catch (error) {
            this.puth.logger.error({error}, 'Could not save context snapshot');
        }

        for (let page of [...this.callStacks.keys()]) {
            this.untrackPage(page)?.dispose('Context destroyed while a call was pending.');
        }
        // Closing a page keeps the request the client is answering, but nothing answers anything anymore.
        this.portalQueue.failAll('Aborted', 'Context destroyed before the portal request finished.');
        this.eventFunctions.forEach(([object, event, func]) => {
            object.off(event, func);
        });
        this.eventFunctions = [];

        this.puth.logger.debug(options, `context destroy`);
        const results = await Promise.allSettled(this.browsers.map(rv => this.puth.browserHandler.destroy(rv)));
        results.push(...await Promise.allSettled(this.cleanupCallbacks.map((callback: () => Promise<void>) => callback())));
        this.browsers = [];
        this.cleanupCallbacks = [];

        results
            .filter(result => result.status === 'rejected')
            .forEach(({reason}: PromiseRejectedResult) => this.puth.logger.error({error: reason}, 'Context cleanup failed'));

        this.puth.contextDestroyed(this);

        return true;
    }
    
    // Called when a browser is lost without the context asking for it.
    // TODO implement sending fatal message to next incoming client request
    fatal(message: string, brc: BrowserRefContext): Promise<void> {
        for (let page of [...this.callStacks.keys()]) {
            if (page.browserContext() === brc.context) {
                this.untrackPage(page)?.dispose(message);
            }
        }
        this.removeEventListenersFrom(brc.context);
        this.browsers = this.browsers.filter(rv => rv !== brc);

        return Promise.resolve();
    }

    // public async destroyBrowserByBrowser(browser) {
    //     return await browser.close()
    //         .then(() => this.removeBrowser(browser));
    // }

    public async destroyBrowserContext(brc: BrowserRefContext) {
        this.puth.logger.debug(`destroyBrowserContext`);
        this.removeEventListenersFrom(brc.context);
        this.browsers = this.browsers.filter(rv => rv !== brc);

        return this.puth.browserHandler.destroy(brc);
    }
    
    public async capturePageScreenshot(browser: Browser, initiator?: string) {
        if (! this.isFramesEnabled) {
            return;
        }

        let screenshot = await browser.page.screenshot({type: 'jpeg', quality: 75});
        
        this.puth.snapshotHandler.pushToCache(this, {
            id: v4(),
            type: 'screencasts',
            version: 1,
            context: this.serialize(),
            timestamp: Date.now(),
            page: {
                // index: pageIdx,
                url: browser.page.url(),
                viewport: browser.page.viewport(),
            },
            browser: {
                // index: browserIdx,
                index: 0,
            },
            frame: screenshot,
            initiator,
        });
    }

    // private removeBrowser(browser: PPTRBrowser) {
    //     this.browsers.splice(
    //         this.browsers.findIndex(b => b === browser),
    //         1,
    //     );
    // }

    waitingForDialog: {
        page: Page;
        resolve: (value: Dialog) => Promise<void>;
        reject: (reason?: any) => void;
    }[] = [];
    isPageBlockedByDialog(page: Page): false|Dialog {
        let dialog = this.caches.dialog.get(page);
        if (dialog === undefined) {
            return false;
        }
        return dialog;
    }

    private async trackBrowser(browserContext: BrowserContext) {
        browserContext.once('disconnected', () => {
            this.puth.logger.debug('browserContext disconnected');
            this.removeEventListenersFrom(browserContext);
            // this.emitter.emit('browser:disconnected', {browser});
            // this.browsers = this.browsers.filter(b => b !== browser);
        });

        this.registerEventListenerOn(browserContext, 'targetcreated', async (target: Target) => {
            // TODO do we need to track more here? like 'browser' or 'background_page'...?
            if (target.type() !== 'page') {
                return;
            }

            try {
                // @ts-ignore
                let page: Page = await target.page();
                if (page != null && ! this.destroying && await this.trackPage(page, browserContext)) {
                    // @ts-ignore
                    this.emitter.emit('page:created', { browserContext, page});
                }
            } catch (error) {
                // Pages can close while they are set up, for example short-lived popups.
                if (! (error instanceof TargetCloseError || error instanceof ConnectionClosedError)) {
                    this.puth.logger.error({error}, 'Could not track page');
                }
            }
        });

        // Track default browser page (there is no 'targetcreated' event for page[0])
        return await browserContext.pages()
            .then(async pages => {
                let page0 = pages[0];
                if (this.options?.supports?.portal != null && this.isPortalEnabled) {
                    this.portalNewPages(browserContext, (await this.cdps(page0)).connection());
                }
                if (await this.trackPage(page0, browserContext)) {
                    this.emitter.emit('page:created', { browserContext, page: page0});
                }
            });
    }

    /**
     * TODO maybe track "outgoing" navigation requests, and stall incoming request until finished loading
     *      but check if we need to make sure if call the object called on needs to be existing
     */
    private async trackPage(page: Page, browserContext: BrowserContext): Promise<boolean> {
        if (this.trackedPages.has(page)) {
            return false;
        }
        this.trackedPages.add(page);
        trackMousePosition(page);

        let stack = this.callStacks.get(page);
        if (stack == null) {
            stack = new CallStack(this, page);
            this.callStacks.set(page, stack);
        }
        
        await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
        await this.trackPageStability(page);
        if (this.isDomEnabled) {
            await this.trackPageDom(page);
        }

        this.registerEventListenerOn(page, 'close', () => {
            this.untrackPage(page)?.disposeAfter(PAGE_CLOSED_SETTLE_DELAY, 'Page closed while a call was pending.');
            // @ts-ignore
            this.emit('page:closed', {browser: browserContext, page});
        });
        this.registerEventListenerOn(page, 'dialog', (dialog: Dialog) => stack.onDialogOpen(dialog));

        this.registerEventListenerOn(page, 'console', async (consoleMessage: ConsoleMessage) => {
            let args = await Promise.all(
                consoleMessage.args()
                    .map(
                        async (m) => await m.jsonValue()
                            .catch(err => {
                                if (err.name === 'TargetCloseError') {
                                    // TODO handle TargetCloseError
                                }

                                this.puth.logger.warn({
                                    exception: err,
                                    jsHandle: m,
                                }, 'Could not serialize args from console message');
                            }),
                    ),
            );

            this.puth.snapshotHandler.pushToCache(this, {
                id: v4(),
                type: 'log',
                context: this.serialize(),
                timestamp: Date.now(),
                messageType: consoleMessage.type(),
                args,
                location: consoleMessage.location(),
                text: consoleMessage.text(),
                stackTrace: consoleMessage.stackTrace(),
            });
        });

        // The GUI splits the steps of a test into the pages they ran on, also after navigations within a document.
        this.registerEventListenerOn(page, 'framenavigated', (frame: Frame) => {
            if (frame === page.mainFrame()) {
                this.recordNavigation(frame.url());
            }
        });

        if (this.options?.supports?.portal != null && this.isPortalEnabled) {
            // A page that was created after its browser was tracked already has the portal, see portalNewPages.
            // @ts-ignore
            const session = [...this.portalSessions.keys()].find(session => session.target() === page.target());
            if (session != null) {
                this.portalSessions.set(session, stack);
            } else {
                let cdp: CDPSession = await this.cdps(page);
                this.registerEventListenerOn(
                    cdp,
                    'Fetch.requestPaused',
                    event => void this.handleRequestPaused(stack, event, cdp),
                );
                await cdp.send('Fetch.enable', { patterns: this.portalPatterns() });
            }
        }
        
        this.registerEventListenerOn(page, 'pageerror', (error: Error) => {
            const text = error?.message ?? String(error);

            this.puth.snapshotHandler.pushToCache(this, {
                id: v4(),
                type: 'log',
                context: this.serialize(),
                timestamp: Date.now(),
                messageType: 'error',
                args: [text],
                location: {},
                text,
                stackTrace: [],
            });
        });

        if (this.debug || this.options?.track?.includes('network')) {
            let trackable = (request: HTTPRequest) => ['document', 'stylesheet', 'image', 'media', 'font', 'script', 'manifest', 'xhr', 'fetch'].includes(request.resourceType());
            
            this.registerEventListenerOn(page, 'request', async (request: HTTPRequest) => {
                if (trackable(request)) {
                    this.puth.snapshotHandler.pushToCache(this, {
                        id: v4(),
                        type: 'request',
                        context: this.serialize(),
                        // @ts-ignore
                        time: Date.now(),
                        isNavigationRequest: request.isNavigationRequest(),
                        url: request.url(),
                        resourceType: request.resourceType(),
                        method: request.method(),
                        headers: request.headers(),
                        status: 'pending',
                    });
                }
            });
            
            this.registerEventListenerOn(page, 'requestfailed', async (request: HTTPRequest) => {
                if (trackable(request)) {
                    this.puth.snapshotHandler.pushToCache(this, {
                        id: v4(),
                        type: 'update',
                        specific: 'request.failed',
                        status: 'failed',
                        context: this.serialize(),
                        // @ts-ignore
                        url: request.url(),
                        method: request.method(),
                        resourceType: request.resourceType(),
                        errorText: request.failure()?.errorText,
                        time: Date.now(),
                    });
                }
            });
            
            this.registerEventListenerOn(page, 'response', async (response: HTTPResponse) => {
                if (trackable(response.request())) {
                    this.puth.snapshotHandler.pushToCache(this, {
                        id: v4(),
                        type: 'response',
                        context: this.serialize(),
                        // @ts-ignore
                        time: {
                            elapsed: Date.now() - this.createdAt,
                            finished: Date.now(),
                        },
                        status: response.status(),
                        url: response.request().url(),
                        resourceType: response.request().resourceType(),
                        method: response.request().method(),
                        headers: response.headers(),
                        // Tracking network activity alone only needs a summary of it.
                        content: ! this.debug ? undefined : await response.buffer().catch((err) => {
                            // Error occurs only when page is navigating. So if the response is coming in after page is already
                            // navigating to somewhere else, then chrome deletes the data.
                            return Buffer.alloc(0);
                        }),
                    });
                }
            });
        }

        return true;
    }

    private async trackPageDom(page: Page) {
        const cdp = await this.cdps(page);
        const index = ++this.domPageCount;
        const recorder = await DomRecorder.install(
            cdp,
            index,
            (object, event, handler) => this.registerEventListenerOn(object, event, handler),
            (message: DomRecorderPacket) => this.puth.snapshotHandler.pushToCache(this, {
                id: v4(),
                type: 'dom',
                // DOM packets are many and small, the GUI only needs to know their context.
                context: {id: this.id},
                timestamp: Date.now(),
                page: index,
                ...message,
            }),
            (link: DomFrameLink) => this.puth.snapshotHandler.pushToCache(this, {
                id: v4(),
                type: 'dom-frame',
                context: {id: this.id},
                timestamp: Date.now(),
                page: index,
                ...link,
            }),
            this.puth.logger,
        );
        this.domRecorders.set(page, recorder);

        this.registerEventListenerOn(page, 'response', async (response: HTTPResponse) => {
            const request = response.request();
            if (! DOM_RESOURCE_TYPES.includes(request.resourceType())) {
                return;
            }
            const length = Number(response.headers()['content-length']);
            if (length > MAX_DOM_RESOURCE_SIZE) {
                return;
            }
            // Bodies are gone for responses that arrive while the page navigates away.
            const content = await response.buffer().catch(() => undefined);
            if (content === undefined || content.byteLength > MAX_DOM_RESOURCE_SIZE) {
                return;
            }

            this.puth.snapshotHandler.pushToCache(this, {
                id: v4(),
                type: 'dom-resource',
                context: {id: this.id},
                timestamp: Date.now(),
                // The document refers to the address it requested, which may have redirected.
                urls: [...request.redirectChain().map(redirect => redirect.url()), response.url()],
                url: response.url(),
                status: response.status(),
                contentType: response.headers()['content-type'] ?? '',
                content,
            });
        });
    }

    private async trackPageStability(page: Page) {
        const cdp = await this.cdps(page);
        const stability = await PageStability.track(
            cdp,
            (event, handler) => this.registerEventListenerOn(cdp, event, handler),
            this.puth.logger,
        );

        this.pageStabilities.set(page, stability);
    }

    private untrackPage(page: Page): CallStack|undefined {
        const stack = this.callStacks.get(page);
        const cdp = this.pageCDPSessions.get(page)?.deref();

        this.removeEventListenersFrom(page);
        if (cdp !== undefined) {
            this.removeEventListenersFrom(cdp);
        }

        this.pageStabilities.get(page)?.dispose();
        this.pageStabilities.delete(page);
        this.domRecorders.get(page)?.dispose();
        this.domRecorders.delete(page);
        this.callStacks.delete(page);
        this.pageCDPSessions.delete(page);
        this.caches.dialog.delete(page);

        const waiters = this.waitingForDialog.filter((waiter) => waiter.page === page);
        this.waitingForDialog = this.waitingForDialog.filter((waiter) => waiter.page !== page);
        waiters.forEach((waiter) => waiter.reject(new Error('Page closed while waiting for a dialog.')));

        if (stack !== undefined) {
            this.portalQueue.failPage(stack, 'Aborted', 'Page closed before the portal request finished.');
        }

        return stack;
    }

    // The sessions that portalNewPages enabled the portal on, with the stack of their page once it is tracked.
    private portalSessions: Map<CDPSession, CallStack|undefined> = new Map();

    /**
     * Enables the portal on the pages that are created in the browser context from now on, before they request
     * anything. Puppeteer reports a page (`targetcreated`) some time after it exists, which is too late for one
     * that a page opened: it requests its document right away.
     *
     * Chrome holds a new tab until Puppeteer resumes it, but not the page in it, and Puppeteer resumes the tab in
     * the turn in which it learns of it. There is no hook for this, so `send` of the tab's session is wrapped: the
     * resume waits until the portal is enabled on the page, which is attached in between.
     *
     * `sessionattached` comes without the target. The event of the protocol that follows it in the same turn says
     * whether the session is a tab of this browser context; browsers are pooled, so the connection also reports the
     * tabs of other contexts.
     */
    private portalNewPages(browserContext: BrowserContext, connection: any) {
        if (connection == null) {
            return;
        }

        // By the id of the tab's session. Resolved when the tab may be resumed.
        const tabs = new Map<string, PromiseWithResolvers<void>>();
        const release = (id: string) => {
            tabs.get(id)?.resolve();
            tabs.delete(id);
        };

        this.registerEventListenerOn(connection, 'sessionattached', (session: CDPSession) => {
            if (this.destroying) {
                return;
            }

            // @ts-ignore
            const parent: CDPSession = session.parentSession();
            if (parent === session) {
                const hold = Promise.withResolvers<void>();
                tabs.set(session.id(), hold);
                // A tab without a page, or one whose page does not answer, is not held forever.
                setTimeout(() => release(session.id()), PORTAL_NEW_PAGE_HOLD).unref();

                const send = session.send.bind(session);
                session.send = ((method: string, ...rest: any[]) => method === 'Runtime.runIfWaitingForDebugger'
                    // @ts-ignore
                    ? hold.promise.then(() => send(method, ...rest))
                    // @ts-ignore
                    : send(method, ...rest)) as typeof session.send;

                return;
            }
            if (parent == null || ! tabs.has(parent.id())) {
                return;
            }

            this.portalSessions.set(session, undefined);
            this.registerEventListenerOn(
                session,
                'Fetch.requestPaused',
                event => void this.handleNewPageRequestPaused(event, session),
            );
            session.send('Fetch.enable', { patterns: this.portalPatterns() })
                .catch((error) => {
                    if (! (error instanceof TargetCloseError || error instanceof ConnectionClosedError)) {
                        this.puth.logger.error({error}, 'Could not enable the portal on a new page');
                    }
                })
                .finally(() => release(parent.id()));
        });
        this.registerEventListenerOn(connection, 'Target.attachedToTarget', (event: Protocol.Target.AttachedToTargetEvent) => {
            if (event.targetInfo.type !== 'tab' || event.targetInfo.browserContextId !== browserContext.id) {
                release(event.sessionId);
            }
        });
        this.registerEventListenerOn(connection, 'sessiondetached', (session: CDPSession) => {
            release(session.id());
            if (this.portalSessions.delete(session)) {
                this.removeEventListenersFrom(session);
            }
        });
    }

    /**
     * The first requests of a page come before the page: Puppeteer has no Page for it while its document is paused.
     * Until the page is tracked they go to the stack of the page that opened it, which has the call that did so.
     */
    private async handleNewPageRequestPaused(event: Protocol.Fetch.RequestPausedEvent, cdp: CDPSession) {
        let stack = this.portalSessions.get(cdp);
        if (stack == null) {
            // @ts-ignore
            const opener = cdp.target().opener();
            const page = opener && [...this.callStacks.keys()].find(page => page.target() === opener);
            stack = page && this.callStacks.get(page);
        }
        if (stack == null) {
            // Not opened by a page, so nothing holds its document back.
            let page: Page|null = null;
            try {
                // @ts-ignore
                page = await cdp.target().page();
            } catch (error) {
                // The page closed.
            }
            if (page == null) {
                await cdp.send('Fetch.failRequest', { requestId: event.requestId, errorReason: 'Aborted' }).catch(() => {});
                return;
            }

            stack = this.callStacks.get(page);
            if (stack == null) {
                stack = new CallStack(this, page);
                this.callStacks.set(page, stack);
            }
        }

        return this.handleRequestPaused(stack, event, cdp);
    }

    /**
     * Only the requests to the application are paused. Everything else never waits for Puth.
     */
    private portalPatterns(): Protocol.Fetch.RequestPattern[] {
        let prefixes = this.options?.supports?.portal?.urlPrefixes;
        if (prefixes == null || ! Array.isArray(prefixes)) {
            return [];
        }

        return prefixes.map((prefix: string) => ({ urlPattern: prefix.replace(/[\\*?]/g, '\\$&') + '*' }));
    }

    private async handleRequestPaused(
        stack: CallStack,
        event: Protocol.Fetch.RequestPausedEvent,
        cdp: CDPSession,
    ): Promise<void> {
        try {
            let path = this.portalShouldHandleRequest(event);
            if (path === false) {
                await cdp.send('Fetch.continueRequest', { requestId: event.requestId });
                return;
            }

            await stack.onPortalRequest(event, path, cdp);
        } catch (error) {
            if (error instanceof TargetCloseError || error instanceof ConnectionClosedError) {
                return;
            }

            this.puth.logger.error({ error, request: event.request }, 'Portal request interception failed');
            await cdp.send('Fetch.failRequest', {
                requestId: event.requestId,
                errorReason: 'Failed',
            }).catch((failError) => {
                if (failError instanceof TargetCloseError || failError instanceof ConnectionClosedError) {
                    return;
                }

                this.puth.logger.error(
                    { error: failError, request: event.request },
                    'Could not fail intercepted portal request',
                );
            });
        }
    }

    private portalShouldHandleRequest({request, resourceType}: Protocol.Fetch.RequestPausedEvent): false|string {
        let prefixes = this.options?.supports?.portal?.urlPrefixes;
        if (prefixes == null || !Array.isArray(prefixes)) {
            return false;
        }

        let url = request.url;
        for (let prefix of prefixes) {
            if (url.startsWith(prefix)) {
                return url.replace(prefix, '');
            }
        }

        return false;
    }

    // The portal requests of a client without a portal socket, see PortalQueue.
    readonly portalQueue = new PortalQueue(this);

    // Each pending portal request with the stack of the page that sent it.
    psuriCache: Map<string, {
        stack: CallStack;
        handler?: PsuriResponseHandler;
    }> = new Map();
    
    portalRequestCounter = 0;
    public portalSafeUniqueRequestId(): string {
        this.portalRequestCounter++;
        return this.portalRequestCounter.toString();
    }

    public setPsuriHandler(psuri: string, handler: PsuriResponseHandler) {
        let cache = this.psuriCache.get(psuri);
        if (cache == null) {
            throw new Error('Unreachable'); // TODO better error
        }

        cache.handler = handler;
        this.psuriCache.set(psuri, cache);
    }

    /**
     * Every portal request of the context enters here and goes to whoever answers it: the test during a handoff, the
     * portal socket of the client, or else the calls of the client through the portal queue.
     */
    public handlePortalRequest(request: PortalRequest) {
        let psuri = this.psuriCache.get(request.psuri);
        if (psuri == null) {
            throw new Error('Received portal request but no stack found.');
        }

        // while the test waits in a handoff it answers portal requests, no matter who drives the browser
        if (this.portalHandoff?.active) {
            return this.portalHandoff.enqueue(request, psuri.stack);
        }

        // a client with a portal socket answers at any time, so nothing waits for one of its calls
        if (this.portalSocket !== undefined) {
            return this.portalSocket.send(request);
        }

        return this.portalQueue.send(request);
    }
    
    public cancelPortalRequest(psuri: string) {
        if (this.portalSocket !== undefined) {
            return this.portalSocket.cancel(psuri);
        }

        this.portalQueue.cancel(psuri);
    }

    public clientDisconnected(response: PromiseWithResolvers<unknown>) {
        this.portalHandoff?.clientDisconnected(response);
        this.portalQueue.clientDisconnected(response);
    }

    public async handlePortalResponse(data: {context: any, response: PortalResponse}, res) {
        if (this.portalHandoff !== undefined) {
            return this.portalHandoff.respond(data.response, res);
        }

        return this.portalQueue.respond(data.response, res);
    }
    
    public async portalRequestDetourToCatcher(psuri: string, {requestId, request}: Protocol.Fetch.RequestPausedEvent, path: string, cdp: CDPSession, page: Page) {
        let headers: Protocol.Fetch.HeaderEntry[] = [];
        for (let key of Object.keys(request.headers)) {
            headers.push({name: key, value: request.headers[key]});
        }
        headers.push({name: 'puth-portal-context-id', value: this.id});
        headers.push({name: 'puth-portal-psuri', value: psuri});
        const browser = this.portalBrowserId(page);
        if (browser !== undefined) {
            headers.push({name: 'puth-portal-browser', value: browser});
        }
        headers.push({name: 'puth-portal-url', value: encodeURI(request.url)});
        headers.push({name: 'puth-portal-path', value: encodeURI(path)});

        let addr = await this.puth.detourUrl();
        if (addr == undefined) {
            throw new Error('Portal detours need a served Puth instance.');
        }

        // Keep cache identities stable for the same source, but separate
        // unrelated URLs, portal paths, and contexts.
        const detourPath = ['portal/detour', this.id, ...[request.url, path].map(
            value => createHash('sha256').update(value).digest('base64url'),
        )].join('/');

        return cdp.send('Fetch.continueRequest', {
            requestId,
            url: new URL(detourPath, addr).toString(),
            headers,
        });
    }

    public get isDetourEnabled(): boolean {
        return this.options.detour !== false;
    }

    private framesEnabled?: boolean;

    public get isFramesEnabled(): boolean {
        return this.shouldSnapshot && (this.framesEnabled ?? this.options?.frames === true);
    }

    /**
     * Records the frames Chrome paints from now on, in addition to the DOM. Useful for what the recorded DOM
     * can't show, like canvas drawings or video.
     */
    // @codegen
    public enableFrames(): void {
        this.framesEnabled = true;
        this.emit('frames:changed', {enabled: true});
    }

    /**
     * Stops recording frames.
     */
    // @codegen
    public disableFrames(): void {
        this.framesEnabled = false;
        this.emit('frames:changed', {enabled: false});
    }

    public get isDomEnabled(): boolean {
        return this.shouldSnapshot && this.options?.dom !== false;
    }

    public get isPortalEnabled(): boolean {
        return this.options.portal !== false;
    }

    private pageCDPSessions: Map<Page, WeakRef<CDPSession>> = new Map();
    private async cdps(page: Page): Promise<CDPSession> {
        if (this.pageCDPSessions.has(page)) {
            let found = this.pageCDPSessions.get(page)?.deref();
            if (found !== undefined) {
                return Promise.resolve(found);
            }
        }

        let session = await page.createCDPSession();
        this.pageCDPSessions.set(page, new WeakRef<CDPSession>(session));
        return session;
    }

    public portalSocket?: PortalSocket;

    /**
     * Sends the portal requests of this context to the given connection from now on, see PortalSocket. Requests
     * that waited for a call go there too.
     */
    public attachPortalSocket(peer: { send(data: string): unknown }): PortalSocket {
        this.portalSocket?.close();
        const socket = this.portalSocket = new PortalSocket(this, peer);

        this.portalQueue.backlog.splice(0).forEach((request) => socket.send(request));

        return socket;
    }

    public detachPortalSocket(socket: PortalSocket) {
        socket.close();
        if (this.portalSocket === socket) {
            this.portalSocket = undefined;
        }
    }

    public portalHandoff?: PortalHandoff;
    private handoffResponse?: PromiseWithResolvers<unknown>;

    /**
     * Blocks until another client claimed this context and released it again, or until options.timeout. Until then
     * this test keeps answering portal requests, so that client can use what the test set up.
     */
    // @codegen
    public async handoff(browser: Browser, options: {} = {}): Promise<string> {
        if (this.handoffResponse === undefined || this.portalHandoff !== undefined) {
            throw new Error('This context is handed off already.');
        }

        const handoff = new PortalHandoff(this, browser, this.handoffResponse, options);
        this.handoffResponse = undefined;
        this.portalHandoff = handoff;
        this.recordHandoff('waiting');

        // Requests the test did not answer yet belong to it, like the last ones of the page it opened.
        this.portalQueue.backlog.splice(0).forEach((request) => {
            const stack = this.psuriCache.get(request.psuri)?.stack;
            if (stack !== undefined) {
                handoff.enqueue(request, stack);
            }
        });

        return handoff.done;
    }

    public claimHandoff() {
        if (this.portalHandoff?.state !== 'waiting') {
            return undefined;
        }
        this.portalHandoff.state = 'claimed';
        this.recordHandoff('claimed');

        return {
            context: this.serialize(),
            browser: this.returnCached(this.portalHandoff.browser),
        };
    }

    /**
     * Records that the main frame shows another page. A page set with setContent keeps its address, so its title
     * tells it apart.
     */
    public recordNavigation(url: string, details: {initiator?: string, title?: string} = {}) {
        if (! this.shouldSnapshot) {
            return;
        }

        this.puth.snapshotHandler.pushToCache(this, {
            id: v4(),
            type: 'navigation',
            context: this.serialize(),
            timestamp: Date.now(),
            url,
            ...details,
        });
    }

    /**
     * Records where a handoff stands, so the GUI can show who drives the test.
     */
    public recordHandoff(state: 'waiting'|'claimed'|'ended', reason?: string) {
        if (! this.shouldSnapshot) {
            return;
        }

        this.puth.snapshotHandler.pushToCache(this, {
            id: v4(),
            type: 'handoff',
            context: this.serialize(),
            timestamp: Date.now(),
            state,
            name: this.portalHandoff?.name ?? '',
            reason,
        });
    }

    /**
     * Marks what drives the context next, like a tool call of an agent, so the GUI can group the commands after it.
     * Used by the MCP server.
     */
    public annotate(annotation: Record<string, unknown> = {}) {
        if (! this.shouldSnapshot) {
            return;
        }

        this.puth.snapshotHandler.pushToCache(this, {
            ...annotation,
            id: v4(),
            type: 'annotation',
            context: this.serialize(),
            timestamp: Date.now(),
        });
    }

    // @codegen
    // @gen-returns any[]
    public getSnapshotsByType(type): Return { // used by clients
        return Return.Values(this.puth.snapshotHandler.getAllCachedItemsFrom(this).filter(item => item?.type === type));
    }

    registerEventListenerOn(object, event, func) {
        this.eventFunctions.push([object, event, func]);
        object.on(event, func);
    }

    removeEventListenersFrom(object) {
        let listeners = this.eventFunctions.filter((listener) => listener[0] === object);
        listeners.forEach(([page, event, func]) => {
            page.off(event, func);
        });

        this.eventFunctions = this.eventFunctions.filter((listener) => listener[0] !== object);
    }

    // @codegen
    public testFailed() { // used by clients
        this.test.status = ContextStatus.FAILED;

        if (this.shouldSnapshot) {
            this.puth.snapshotHandler.pushToCache(this, {
                type: 'test',
                specific: 'status',
                status: ContextStatus.FAILED,
                context: this.serialize(),
                timestamp: Date.now(),
            });
        }
    }

    // @codegen
    public testSuccess() {
        this.test.status = ContextStatus.SUCCESSFUL;

        if (this.shouldSnapshot) {
            this.puth.snapshotHandler.pushToCache(this, {
                type: 'test',
                specific: 'status',
                status: ContextStatus.SUCCESSFUL,
                context: this.serialize(),
                timestamp: Date.now(),
            });
        }
    }

    // @codegen
    public testSucceeded() {
        return this.testSuccess();
    }

    async saveContextSnapshot(options) {
        let {to} = options;

        if (to === 'file') {
            let {location} = options;
            let storagePath;

            // A custom location belongs to whoever chose it, so only the default one is cleaned up.
            const isDefaultLocation = ! location;

            if (! location) {
                location = path.join('storage', 'snapshots');
            }
            if (! Array.isArray(location)) {
                location = [location];
            }

            storagePath = path.join(process.cwd(), ...location, `snapshot-${this.createdAt}-${this.id}.puth`);

            // msgpack compressed with zstd, which the GUI and the MCP server read.
            await writeFile(
                storagePath,
                await compress(encode(this.puth.snapshotHandler.getAllCachedItemsFrom(this), {extensionCodec: PUTH_EXTENSION_CODEC})),
            );

            const retention = this.puth.snapshotRetention;
            if (isDefaultLocation && retention !== false) {
                await pruneSnapshots(path.dirname(storagePath), retention).catch((error) => {
                    this.puth.logger.warn({error}, 'Could not clean up snapshots');
                });
            }
        }
    }

    private async createCommandInstance(packet, on): Promise<ICommand|undefined> {
        if (! this.shouldSnapshot) {
            return;
        }
        const now = Date.now();

        return {
            id: v4(),
            type: 'command',
            snapshots: {
                before: undefined,
                after: undefined,
            },
            errors: [],
            context: this.serialize(),
            func: packet.function,
            args: packet.parameters,
            on: {
                type: Utils.resolveConstructorName(on),
                path: await Utils.getAbsolutePaths(on),
            },
            time: {
                elapsed: now - this.createdAt,
                started: now,
                finished: 0,
            },
            timestamp: now,
        };
    }

    // public async callAll(calls) {
    //     return Promise.all(calls.map(call => this.call(call)));
    // }
    //
    // public async callAny(calls) {
    //     return [await Promise.any(calls.map(call => this.call(call)))];
    // }
    //
    // public async callRace(calls) {
    //     return [await Promise.race(calls.map(call => this.call(call)))];
    // }
    
    callStacks: Map<Page, CallStack> = new Map<Page, CallStack>();
    private trackedPages: WeakSet<Page> = new WeakSet<Page>();
    private pageStabilities: Map<Page, PageStability> = new Map<Page, PageStability>();
    private domRecorders: Map<Page, DomRecorder> = new Map<Page, DomRecorder>();
    private domPageCount = 0;

    public call(packet: any, response: PromiseWithResolvers<unknown>) {
        this.puth.logger.debug(packet, 'Context call');
        this._lastActivity = Date.now();

        let on = this.resolveOn(packet);

        // A handoff keeps answering this call with portal requests while it runs.
        if (on === this && packet.function === 'handoff') {
            this.handoffResponse = response;
        }

        // it's hideous, but it's better than 3 deep ifs imho
        let page =
            (on instanceof Page)
                ? on
                : (on instanceof Browser)
                    ? on.site
                    : (Utils.resolveConstructorName(on) === Constructors.Page
                        ? on
                        : on?.frame?.page());

        // Turn object representations into the actual object
        packet.parameters = packet.parameters ? packet.parameters.map((item) => this.resolveIfCached(item)) : [];
        
        let call: Call = new Call(packet, response, on);
        
        let type = Utils.resolveConstructorName(on);
        if (type) {
            // check for extension
            let extension = this.getPlugins().find((ext) => ext.hasAddition(type, packet.function));
            if (extension) {
                let addition = extension.getAddition(type, packet.function);

                if (typeof addition === 'function') {
                    addition = {func: addition};
                }

                call.overwriteOn(extension);
                call.overwriteFn(addition.func);
                call.prependParameters(on);
                call.setExpects(addition.expects);
            }
        }
        
        if (!call.valid) {
            return call.resolve({
                type: 'error',
                code: 'FunctionNotFound',
                message: `Function "${packet.function}" not found on ${on.constructor ? on.constructor.name : 'object'}`,
            });
        }
        
        if (page != null) {
            let parentPage = on instanceof Browser ? on.page : page;
            
            let stack = this.callStacks.get(parentPage);
            if (stack == null) {
                stack = new CallStack(this, parentPage);
                this.callStacks.set(parentPage, stack);
            }
            call.setStack(stack);
            call.setPage(page);
            
            return stack.call(call);
        }

        return this.handleCallApply(call);
    }

    // TODO Cleanup parameters and maybe unify handling in special object
    public async handleCallApply(call: Call): Promise<void> {
        const command = await this.createCommandInstance(call.packet, call.on);
        call.setCommand(command);
        
        if (this.caches.dialog.size === 0) {
            // await this.puth.snapshotHandler.createBefore(this, page, command);
        }

        await this.emitAsync('call:apply:before', {command, page: call.page});
        
        try {
            let returnValue = await this.applyCall(call);

            if (command) {
                command.time.finished = Date.now();
                command.time.took = command.time.finished - command.time.started;
            }
            
            this.puth.logger.debug({ packet: call.packet }, '[Call apply returnValue]');
            return call.result(
                await this.handleCallApplyAfter(call, returnValue)
            );
        } catch (error: any) {
            error ??= new Error('unknown error');
            this.puth.logger.debug({ error, packet: call.packet }, '[Call apply error]');
            // call event before any pushToCache call
            await this.emitAsync('call:apply:error', {error, command, page: call.page});

            if (this.shouldSnapshot && command) {
                command.time.finished = Date.now();
                command.time.took = command.time.finished - command.time.started;

                this.puth.snapshotHandler.error(this, call.page, command, {
                    type: 'error',
                    specific: 'apply',
                    error: {
                        message: error.message,
                        name: error.name,
                        stack: error.stack,
                    },
                    time: Date.now(),
                });
                this.puth.snapshotHandler.pushToCache(this, command);
            }

            return call.result(
                error instanceof ExpectationFailed
                    ? error.getReturnInstance().serialize()
                    : {
                        type: 'error',
                        code: error instanceof PageClosedError ? 'PageClosed' : 'MethodException',
                        message: `Function ${call.packet.function} threw error: ${error.message}`,
                        error,
                    }
            );
        }
    }

    private async applyCall(call: Call) {
        const name = call.packet.function;
        const kind = call.on instanceof Browser ? browserCallKind(name, call.packet.parameters) : undefined;
        const attempt = new CallAttempt();
        const retries = kind === 'read' || kind === 'assertion';
        const stability = call.stack === undefined ? undefined : this.pageStabilities.get(call.stack.page);

        // A page behind a dialog runs no script, the recorder can't answer until the dialog closed.
        const blocked = call.stack !== undefined && this.isPageBlockedByDialog(call.stack.page);
        const recorder = call.command === undefined || call.stack === undefined || blocked
            ? undefined
            : this.domRecorders.get(call.stack.page);

        // Where the page's DOM stands when the command starts. The GUI shows it as the command's Before, and as the
        // After of the command before it. The flush is a round trip to the page, so it also receives a navigation the
        // last action announced, and page stability doesn't need one of its own. Every command waits for it, so it
        // must not get slower.
        let before = await recorder?.flush();
        if (before !== undefined) {
            stability?.flushed();
        }

        // Runs after the call became active, a loading page might need it to reach the client through the portal.
        if (stability !== undefined && ! PAGE_CLOSING_CALLS.includes(name) && ! blocked) {
            // Calls that retry find out about a late navigation on their own.
            const transitioned = await stability.settled(this.pageLoadTimeout, ! retries, this.actionSettleTimeout);
            if (transitioned && recorder !== undefined) {
                before = await recorder.flush();
            }
        }
        if (before !== undefined) {
            call.command!.dom = {before};

            // What an action acts on, for the GUI to highlight in the replay.
            const dom = call.command!.dom;
            attempt.target = async (element, pointer) => {
                const target = await recorder!.targetOf(element, pointer);
                if (target !== undefined) {
                    dom.target = target;
                }
            };
            attempt.point = (x, y) => {
                const target = recorder!.pointTarget(x, y);
                if (target !== undefined) {
                    dom.target = target;
                }
            };
        }

        try {
            if (kind !== undefined) {
                return await runBrowserCall(call.on, attempt, name, kind, call.fn);
            }

            // @ts-ignore
            return await Promise.try(call.fn);
        } catch (error: any) {
            // These already decided the outcome, even if their message quotes the error behind it.
            if (error instanceof ExpectationFailed || error instanceof PageClosedError) {
                throw error;
            }
            if (! isConnectionLost(error) && ! isNavigationError(error)) {
                throw error;
            }

            // An action that reached the page succeeded, even if the page went away because of it.
            const acted = attempt.dispatched || (kind === undefined && PAGE_ACTION.test(name));
            if (! acted && ! PAGE_CLOSING_CALLS.includes(name) && await isPageClosed(call.page, error)) {
                throw new PageClosedError(`Page closed during ${name}.`);
            }

            this.puth.logger.debug({ error, packet: call.packet }, '[Call apply] Page changed during call');

            return call.on instanceof Browser ? call.on : undefined;
        } finally {
            if (! retries) {
                stability?.actionFinished();
            }
        }
    }

    private async handleCallApplyAfter(call: Call, returnValue: any) {
        let beforeReturn = async () => {
            await this.emitAsync('call:apply:after', {command: call.command, page: call.page});

            // TODO Implement this in events. Event: 'function:call:return'
            this.puth.snapshotHandler.pushToCache(this, call.command);
        };

        if (call.expects != null) {
            if (call.expects.test && ! call.expects.test(returnValue)) {
                // call event before any pushToCache call
                await this.emit('call:expectation:error', {expectation: call.expects, command: call.command, page: call.page});

                if (this.shouldSnapshot) {
                    this.puth.snapshotHandler.error(this, call.page, call.command, {
                        type: 'expectation',
                        expectation: call.expects,
                        time: Date.now(),
                    });
                    this.puth.snapshotHandler.pushToCache(this, call.command);
                }

                return {
                    type: 'error',
                    code: 'expectationFailed',
                    message: call.expects.message,
                };
            }

            if ('return' in call.expects) {
                await beforeReturn();

                return call.expects.return(returnValue);
            }

            if (call.expects.returns) {
                await beforeReturn();

                let {type, represents} = call.expects.returns;
                return this.returnCached(returnValue, type, represents);
            }
        }

        await beforeReturn();

        return this.resolveReturnValue(call, returnValue);
    }

    // TODO add return value resolver structure
    resolveReturnValue(call: Call, returnValue: any) {
        if (returnValue === call.on) {
            return Return.Self().serialize();
        }
        if (returnValue === null) {
            return Return.Null().serialize();
        }
        if (returnValue instanceof Return) {
            return returnValue.serialize();
        }
        if (ArrayBuffer.isView(returnValue) && Object.prototype.toString.call(returnValue) !== "[object DataView]") {
            return returnValue;
        }
        if (Array.isArray(returnValue)) {
            if (returnValue.length === 0) {
                return Return.Values(returnValue).serialize();
            }

            // This is also true if the return value content is an associative array
            // TODO implement deep lookup which caches only needed cacheable objects
            //      problem is, if you return mixed content, values and reference objects together,
            //      then the content is not naturally resolvable for the client
            if (Utils.resolveConstructorName(returnValue[0]) === 'Object') {
                return Return.Value(returnValue).serialize();
            }

            let values = returnValue.map(rv => this.resolveReturnValue(call, rv));
            let mixed = values.some(value => value.type !== Generic.TYPES.GenericObject);
            
            if (!mixed) {
                return Return.Objects(values).serialize();
            }
            return Return.Array(values).serialize();
        }
        if (this.isValueSerializable(returnValue)) {
            return Return.Value(returnValue).serialize();
        }
        if (returnValue?.type === 'PuthAssertion') {
            return returnValue;
        }

        let constructor = Utils.resolveConstructorName(returnValue);
        if (constructor) {
            if (constructor === 'Object') {
                if (this.isObjectSerializable(returnValue)) {
                    return Return.Value(returnValue).serialize();
                }
            }

            return this.returnCached(returnValue);
        }

        return Return.Undefined().serialize();
    }

    isObjectSerializable(object) {
        for (let key of Object.keys(object)) {
            if (! this.isValueSerializable(object[key])) {
                return false;
            }
        }

        return true;
    }

    isValueSerializable(value) {
        return typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number';
    }

    public async get(action) {
        this._lastActivity = Date.now();

        let on = this.resolveOn(action);
        let resolvedTo = on[action.property];

        if (resolvedTo === undefined) {
            if ([Constructors.ElementHandle, Constructors.JSHandle].includes(Utils.resolveConstructorName(on))) {
                resolvedTo = await (
                    await on.evaluateHandle((handle, property) => handle[property], action.property)
                ).jsonValue();
            }
        }
        // if still undefined, return undefined exception
        if (resolvedTo === undefined) {
            return {
                type: 'error',
                code: 'Undefined',
                message: `Property "${action.property}" not found on ${on.constructor ? on.constructor.name : 'object'}`,
            };
        }

        if (ConstructorValues.includes(Utils.resolveConstructorName(resolvedTo))) {
            return this.returnCached(resolvedTo);
        }

        return Return.Value(resolvedTo).serialize();
    }

    public async set(action) {
        this._lastActivity = Date.now();

        let on = this.resolveOn(action);
        let {property, value} = action;

        try {
            on[property] = value;
        } catch (error) {
            return {
                type: 'error',
                code: 'Undefined',
                message: `Property ${action.property} could not be set on ${on.constructor ? on.constructor.name : 'object'}`,
            };
        }
    }

    public async delete(action) {
        this._lastActivity = Date.now();

        let on = this.resolveOn(action);

        try {
            delete on[action.property];
        } catch (error) {
            return {
                type: 'error',
                code: 'Undefined',
                message: `Property ${action.property} could not be deleted ${on.constructor ? on.constructor.name : 'object'}`,
            };
        }
    }

    // Used by clients to upload temporary files to the server so that the browser can access them
    // @codegen
    public async saveTemporaryFile(name, content): Promise<string> {
        let tmpPath = await mkdtemp(path.join(tmpdir(), 'puth-tmp-file-'));
        let tmpFilePath = path.join(tmpPath, name);

        await writeFile(tmpFilePath, content, {encoding: 'base64'});
        this.cleanupCallbacks.push(async () => fsPromise.rm(tmpPath, {force: true, recursive: true}));

        return tmpFilePath;
    }

    resolveOn(representation): Context|any {
        let on = this;

        if (representation.type && representation.type !== this.type) {
            on = this.getCache(representation.type)[representation.id];
        }

        if (this.options?.debug) {
            this.puth.logger.debug({representation}, `[resolveOn] ${Utils.resolveConstructorName(on)} ${representation.function ?? representation.property} ${JSON.stringify(representation.parameters) ?? ''}`);
        }

        return on;
    }

    resolveIfCached(representation) {
        if (representation?.id && representation?.type) {
            return this.getCache(representation.type)[representation.id];
        }

        return representation;
    }

    public serialize() {
        return {
            id: this.id,
            type: this.type,
            represents: 'PuthContext',
            test: this.test,
            group: this.getGroup(),
        };
    }

    get id() {
        return this._id;
    }

    get type() {
        return this._type;
    }

    get emitter() {
        return this._emitter;
    }

    get puth() {
        return this._puth;
    }

    get createdAt() {
        return this._createdAt;
    }

    get lastActivity() {
        return this._lastActivity;
    }
    
    get logger() {
        return this.puth.logger;
    }

    // Test runners name the class of a test here, like Tests\Browser\CheckoutTest.
    get testGroup(): string {
        return (this.options as any)?.test?.group ?? '';
    }

    getGroup() {
        return this.options?.group ?? '';
    }

    getPuth(): Puth {
        return this.puth;
    }

    getPlugins(): PuthContextPlugin[] {
        return this.plugins;
    }

    getTimeout(options?) {
        if (options?.timeout != null) {
            return options.timeout;
        }

        return this.options?.timeouts?.command ?? 30 * 1000;
    }
    
    get actionSettleTimeout(): number {
        return this.options?.timeouts?.actionSettle ?? DEFAULT_ACTION_SETTLE_TIMEOUT;
    }

    get pageLoadTimeout(): number {
        return this.options?.timeouts?.pageLoad ?? DEFAULT_PAGE_LOAD_TIMEOUT;
    }

    get portalTimeout(): number {
        return this.options?.timeouts?.portal ?? DEFAULT_PORTAL_TIMEOUT;
    }

    get debug(): boolean {
        return this.puth.debug;
    }

    on<Key extends keyof ContextEvents>(type: Key, handler: Handler<ContextEvents[Key]>): void;
    on(type: '*', handler: WildcardHandler<ContextEvents>): void;
    on(type, handler) {
        return this.emitter.on(type, handler);
    }

    off<Key extends keyof ContextEvents>(type: Key, handler: Handler<ContextEvents[Key]>): void;
    off(type: '*', handler: WildcardHandler<ContextEvents>): void;
    off(type, handler) {
        return this.emitter.off(type, handler);
    }

    emit<Key extends keyof ContextEvents>(type: Key, event: ContextEvents[Key]): void;
    emit<Key extends keyof ContextEvents>(type: undefined extends ContextEvents[Key] ? Key : never): void;
    emit(type, event?) {
        return this.emitter.emit(type, event);
    }

    async emitAsync<Key extends keyof ContextEvents>(type: Key, event: ContextEvents[Key]): Promise<void>;
    async emitAsync<Key extends keyof ContextEvents>(type: undefined extends ContextEvents[Key] ? Key : never): Promise<void>;
    async emitAsync(type, event?) {
        return this.emitter.emitAsync(type, event);
    }
}

export default Context;
