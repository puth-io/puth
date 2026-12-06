/**
 * A session is the context of one test on the instance, with the browsers of the test.
 *
 * Rules:
 * - `start()` creates the context, `session.browser()` starts a browser in it and `session.end()` marks it as
 *   failed when the test failed and destroys it. The Vitest fixture of `@puth/client/vitest` does all three.
 * - Every browser has a session of its own in Chrome, a viewport of 1280x720 and the timeouts of the server unless
 *   its options say otherwise. The options of `start()` under `browser` are the defaults of every browser.
 * - With a portal, a path like `/login` that a browser visits is resolved against the URL of the portal. Its rules
 *   are in Portal.ts.
 */
import {type GenericRepresentation} from './Remote';
import {chain, type Chain, type RemoteCaller} from './RemoteObject';
import {RemotePuthClient} from './RemotePuthClient';
import {Portal, type PortalHandler} from './Portal';
import {Browser, Context} from './generated';

export interface BrowserOptions {
    /** The size of the page in pixels, 1280x720 by default. */
    viewport?: [width: number, height: number];
    /** Whether the browser runs without a window. On by default. */
    headless?: boolean;
    /** How long a call waits for what it needs, like an element or a text, in milliseconds. 3000 by default. */
    timeout?: number;
    /** What a timeout that is passed to a call is multiplied with to get milliseconds. 1 by default. */
    timeoutMultiplier?: number;
    /** The selector that every selector of a call is searched in. It is `body` by default. */
    resolverPrefix?: string;
    /** Whether the window grows to the size of the page before the screenshot of a failed test. On by default. */
    fitOnFailure?: boolean;
    /** Whether a call waits until its element can be used, for example until nothing covers it. On by default. */
    actionability?: boolean;
    /** The handler that answers this browser instead of the one of the session. */
    portal?: PortalHandler;
    /** Further launch options of the browser, as Puppeteer names them. */
    launch?: Record<string, any>;
    /** Further options of the `Browser`, as the server names them. */
    shim?: Record<string, any>;
}

export interface SessionOptions {
    /** The URL of the Puth instance. It is `PUTH_INSTANCE_URL` by default, or http://127.0.0.1:7345. */
    instance?: string;
    /** The name of the test, which the GUI shows. */
    name?: string;
    /** What the GUI groups the test by, like its file. */
    group?: string;
    /** Whether the instance records the test for the GUI. On by default. */
    snapshot?: boolean;
    /**
     * Answers the requests of the browsers to the URL with the handler, inside the test, and resolves paths like
     * `visit('/login')` against the URL.
     */
    portal?: [url: string, handler: PortalHandler];
    /** Further options of the context, as the server names them, like `frames` and `timeouts`. */
    context?: Record<string, any>;
    /** The options that every browser of the session starts with. */
    browser?: BrowserOptions;
}

const PORTAL_CAPABILITIES = ['portal-socket', 'portal-browser-id'];

/** Starts the session of a test. End it with `session.end()`. */
export async function start(options: SessionOptions = {}): Promise<Session> {
    const instance = (options.instance ?? (globalThis as any).process?.env?.PUTH_INSTANCE_URL ?? 'http://127.0.0.1:7345').replace(/\/+$/, '');
    const client = new RemotePuthClient(instance);
    const portalUrl = options.portal?.[0].replace(/\/+$/, '');

    const create: Record<string, any> = {
        snapshot: options.snapshot ?? true,
        ...options.context,
    };
    if (options.name !== undefined) {
        create.test = {name: options.name, ...(options.group === undefined ? {} : {group: options.group}), ...options.context?.test};
    }
    if (options.group !== undefined) {
        create.group = options.group;
    }
    if (portalUrl !== undefined) {
        await supports(instance, PORTAL_CAPABILITIES);
        create.portal = true;
        create.supports = {...create.supports, portal: {urlPrefixes: [portalUrl]}};
    }

    const representation: GenericRepresentation = (await client.contextCreate(create)).getRepresentation();
    const session = new Session(client, representation, options);
    if (portalUrl !== undefined) {
        try {
            session.portal = await Portal.connect(instance, representation.id, portalUrl);
        } catch (error) {
            // The context exists already, so it is ended like one of a test.
            await session.end().catch(() => {});
            throw error;
        }
    }

    return session;
}

async function supports(instance: string, capabilities: string[]) {
    let health: any;
    try {
        health = await (await fetch(`${instance}/health`)).json();
    } catch (error) {
        throw new Error(`Could not reach the Puth instance at ${instance}.`, {cause: error});
    }

    const missing = capabilities.filter(capability => ! health?.capabilities?.includes(capability));
    if (missing.length > 0) {
        throw new Error(`The portal needs a newer Puth instance: ${instance} lacks the capabilities ${missing.join(', ')}.`);
    }
}

export class Session {
    /** The context of the test on the instance, for what a browser does not have, like `handoff(browser)`. */
    readonly context: Context;
    /** @internal */
    portal?: Portal;
    private ended = false;

    /** @internal */
    constructor(
        private readonly client: RemotePuthClient,
        private readonly representation: GenericRepresentation,
        private readonly options: SessionOptions,
    ) {
        const caller: RemoteCaller & Record<string, any> = {
            call: (on, func, parameters) => client.contextCall({
                context: representation,
                ...on,
                function: func,
                parameters: this.resolved(on, func, parameters),
            }),
            destroy: (destroyOptions = null) => client.contextDestroy({...representation, options: destroyOptions}),
            getRepresentation: () => representation,
            callAssertionHandler: (assertion: unknown) => client.getAssertionHandler()?.(assertion),
            debug: () => {},
        };
        this.context = new Context(caller, representation);
    }

    /** The URL of the portal, which paths are resolved against. */
    get portalUrl(): string | undefined {
        return this.portal?.url;
    }

    /** Starts a browser. Its options come after those of the session. */
    browser(options: BrowserOptions = {}): Chain<Browser> {
        const merged: BrowserOptions = {...this.options.browser, ...options};
        const [width, height] = merged.viewport ?? [1280, 720];

        const launch: Record<string, any> = {defaultViewport: {width, height}, ...this.options.browser?.launch, ...options.launch};
        if (merged.headless !== undefined) {
            launch.headless = merged.headless;
        }

        const shim: Record<string, any> = {...this.options.browser?.shim, ...options.shim};
        for (const option of ['timeout', 'timeoutMultiplier', 'fitOnFailure', 'actionability'] as const) {
            if (merged[option] !== undefined) {
                shim[option] = merged[option];
            }
        }
        if (merged.resolverPrefix !== undefined) {
            // The server replaces the resolver as a whole, so this repeats its other defaults.
            shim.resolver = {prefix: merged.resolverPrefix, finder: 'puth', elements: {}};
        }

        return chain(this.context.createBrowserShim(launch, shim).then((browser: Browser) => {
            const handler = merged.portal ?? this.options.portal?.[1];
            if (this.portal !== undefined && handler !== undefined) {
                this.portal.handle(browser.getRepresentation().id, handler);
            }

            return browser;
        }));
    }

    /**
     * Ends the session: marks the context as failed when the test failed, and destroys it. Throws the first error
     * of a portal handler, unless the test failed already.
     */
    async end({failed = false}: {failed?: boolean} = {}): Promise<void> {
        if (this.ended) {
            return;
        }
        this.ended = true;

        try {
            const errors = this.portal?.errors ?? [];
            if (failed || errors.length > 0) {
                await this.context.testFailed();
            }
            await this.context.destroy({});
            if (! failed && errors.length > 0) {
                throw errors[0];
            }
        } finally {
            await this.portal?.close();
        }
    }

    // A path that a browser visits belongs to the application behind the portal.
    private resolved(on: GenericRepresentation, func: string, parameters: any[]): any[] {
        if (this.portal !== undefined && on.represents === 'Browser' && func === 'visit'
            && typeof parameters[0] === 'string' && parameters[0].startsWith('/')) {
            return [this.portal.url + parameters[0], ...parameters.slice(1)];
        }

        return parameters;
    }
}
