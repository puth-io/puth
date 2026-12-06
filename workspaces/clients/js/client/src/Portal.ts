/**
 * The portal lets the test answer the requests of its browsers, so the application under test needs no server and
 * shares its state with the test.
 *
 * Rules:
 * - The instance sends every request of a browser to the URL of the portal over one socket, as it happens, and
 *   takes the responses in any order.
 * - A handler is a fetch handler: it takes a Request and returns a Response, or a promise of one. It runs on the
 *   event loop of the test, so the test and its handlers never run at once, but a handler may run while the test
 *   awaits anything, not only a call of this package.
 * - The URL belongs to the session of the test, the handler to the browser. A request is routed by the id of the
 *   browser that the instance names on it, which is also the one of the tabs and frames of that browser.
 * - The signal of a request aborts when the browser gave up on it and when the session ends.
 * - A handler that throws fails its request in the browser. The error is kept, and the end of the session throws
 *   the first one, so a test does not pass over it.
 *
 * Messages are JSON text frames, see workspaces/puth/src/utils/PortalSocket.ts:
 *
 *   server -> client  { type: 'ready' }
 *   server -> client  { type: 'request', request }
 *   server -> client  { type: 'cancel', psuri }
 *   client -> server  { type: 'response', response }
 */

/** Answers a request of a browser inside the test. `app.fetch` of Hono and similar frameworks is one. */
export type PortalHandler = (request: Request) => Response | Promise<Response>;

// A request of a browser, as the instance sends it.
type PortalRequest = {
    psuri: string;
    browser: string;
    url: string;
    method: string;
    headers: Record<string, string | string[]>;
    // The body as base64.
    data?: string;
};

const BROWSER_IDS = new WeakMap<Request, string>();

/** The id of the browser that sent a request of the portal, which is the `id` of the browser that the session started. */
export function browserId(request: Request): string | undefined {
    return BROWSER_IDS.get(request);
}

export class Portal {
    /** The errors that handlers threw. */
    readonly errors: unknown[] = [];
    private readonly handlers = new Map<string, PortalHandler>();
    private readonly pending = new Map<string, AbortController>();
    private readonly running = new Set<Promise<void>>();

    private constructor(
        readonly url: string,
        private readonly socket: WebSocket,
    ) {
        socket.addEventListener('message', (event) => this.receive(event.data));
        socket.addEventListener('close', () => this.abort());
    }

    static connect(instance: string, context: string, url: string): Promise<Portal> {
        if (typeof WebSocket === 'undefined') {
            throw new Error('The portal needs a global WebSocket, which Node has from version 22 on.');
        }

        const address = `ws${instance.replace(/^http/, '')}/portal/socket?context=${encodeURIComponent(context)}`;
        const socket = new WebSocket(address);

        // The instance sends its requests here from its first message on.
        return new Promise((resolve, reject) => {
            socket.addEventListener('message', () => resolve(new Portal(url, socket)), {once: true});
            socket.addEventListener('error', () => reject(new Error(`The portal socket could not be connected to ${address}.`)), {once: true});
            socket.addEventListener('close', () => reject(new Error('The portal socket was closed by the instance.')), {once: true});
        });
    }

    handle(browser: string, handler: PortalHandler) {
        this.handlers.set(browser, handler);
    }

    /** Stops answering: aborts what is still pending, waits for the handlers that run and closes the socket. */
    async close() {
        this.abort();
        await Promise.all(this.running);
        this.socket.close();
    }

    private abort() {
        for (const controller of this.pending.values()) {
            controller.abort();
        }
        this.pending.clear();
    }

    private receive(data: unknown) {
        let message: any;
        try {
            message = JSON.parse(String(data));
        } catch {
            return;
        }

        if (message?.type === 'request' && message.request) {
            const answer = this.answer(message.request).finally(() => this.running.delete(answer));
            this.running.add(answer);
        } else if (message?.type === 'cancel') {
            // The browser gave up on the request, so its response would go nowhere.
            this.pending.get(message.psuri)?.abort();
            this.pending.delete(message.psuri);
        }
    }

    private async answer(item: PortalRequest) {
        const controller = new AbortController();
        this.pending.set(item.psuri, controller);

        let response: Record<string, unknown>;
        try {
            response = await this.respond(item, controller.signal);
        } catch (error) {
            if (controller.signal.aborted) {
                return;
            }
            this.errors.push(error);
            response = failure(`The portal handler threw: ${error instanceof Error ? error.message : String(error)}`);
        } finally {
            this.pending.delete(item.psuri);
        }

        // A socket that closed has failed the request in the browser already.
        if (! controller.signal.aborted && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({type: 'response', response: {...response, type: 'PortalResponse', psuri: item.psuri}}));
        }
    }

    private async respond(item: PortalRequest, signal: AbortSignal): Promise<Record<string, unknown>> {
        const handler = this.handlers.get(item.browser);
        if (handler === undefined) {
            return failure(`No handler answers the browser [${item.browser}] of this request.`);
        }

        const headers = new Headers();
        for (const [name, value] of Object.entries(item.headers ?? {})) {
            for (const single of Array.isArray(value) ? value : [value]) {
                headers.append(name, String(single));
            }
        }
        const method = item.method.toUpperCase();
        const request = new Request(item.url, {
            method,
            headers,
            // A request of these methods has no body.
            body: method === 'GET' || method === 'HEAD' || ! item.data ? undefined : fromBase64(item.data),
            redirect: 'manual',
            signal,
        });
        BROWSER_IDS.set(request, item.browser);

        const response = await handler(request);
        if (! (response instanceof Response)) {
            throw new TypeError(`The portal handler returned ${response === undefined ? 'nothing' : typeof response} for ${method} ${item.url}, not a Response.`);
        }

        // A header that is set several times, like Set-Cookie, is sent as a list.
        const sent: Record<string, string[]> = {};
        response.headers.forEach((value, name) => {
            if (name !== 'set-cookie') {
                sent[name] = [value];
            }
        });
        const cookies = response.headers.getSetCookie();
        if (cookies.length > 0) {
            sent['set-cookie'] = cookies;
        }

        return {
            status: response.status,
            headers: sent,
            body: toBase64(new Uint8Array(await response.arrayBuffer())),
        };
    }
}

// The answer for a request that no handler answered, which fails in the browser.
function failure(message: string) {
    return {error: {reason: 'Failed', message}};
}

function fromBase64(data: string): Uint8Array<ArrayBuffer> {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) {
        bytes[index] = binary.charCodeAt(index);
    }

    return bytes;
}

function toBase64(bytes: Uint8Array): string {
    let binary = '';
    // In pieces, because a call takes only so many arguments.
    for (let index = 0; index < bytes.length; index += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    }

    return btoa(binary);
}
