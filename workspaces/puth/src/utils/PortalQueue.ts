import type { Protocol } from 'puppeteer-core';
import type Context from '../Context';
import { Return } from '../context/Return';
import type { Call } from './Call';
import type { CallStack } from './CallStack';

export type PortalRequest = {
    psuri: string;
    // The id of the browser that sent the request, see Context.portalBrowserId.
    browser?: string;
    ip: string|undefined;
    url: string;
    path: string;
    headers: TODO;
    data: string;
    method: string;
};

export type PortalFailure = {
    reason: string;
    message?: string;
};

export type PortalResponse = {
    psuri: string;
    type: string;
    headers?: TODO;
    body?: string;
    status?: number;
    // Set when the client got no HTTP response at all. HTTP error responses use status instead.
    error?: Partial<PortalFailure>;
};

// Network.ErrorReason values accepted by Fetch.failRequest.
const PORTAL_FAILURE_REASONS = [
    'Failed',
    'Aborted',
    'TimedOut',
    'AccessDenied',
    'ConnectionClosed',
    'ConnectionReset',
    'ConnectionRefused',
    'ConnectionAborted',
    'ConnectionFailed',
    'NameNotResolved',
    'InternetDisconnected',
    'AddressUnreachable',
    'BlockedByClient',
    'BlockedByResponse',
];

function resolvePortalFailure({ error, status, body }: PortalResponse): PortalFailure | undefined {
    if (error != null) {
        const reason = PORTAL_FAILURE_REASONS.includes(error.reason as string) ? error.reason as string : 'Failed';
        return { reason, message: error.message };
    }
    if (typeof status !== 'number' || typeof body !== 'string') {
        return { reason: 'Failed', message: 'Portal response has no status or body.' };
    }
}

type Holder = { resolve(value: unknown): unknown };

/**
 * The portal requests of a context whose client has no portal socket, so it answers them only through its calls:
 * a call is answered with a ServerRequest instead of its result, the client sends its answer to /portal/response,
 * and that is answered with the next request, and at last with the result of the call.
 *
 * Rules:
 * - The client is one process for all pages of a context and answers one request at a time, so a context has one
 *   queue. A request of any page goes out through the open call, whatever page that call is on.
 * - The first request in the active queue is with the client. The others wait behind it.
 * - A request that arrives while no call is open waits in the backlog. The next call, on any page, is answered with
 *   the backlog first and runs once it is answered.
 * - The call that carries the queue keeps its result until the queue is empty. When the page of that call goes away
 *   meanwhile, the client gets the error at the end of the queue instead.
 * - Each request keeps the stack of its own page in psuriCache. Closing that page fails its requests. A request the
 *   client is answering, closed or canceled, stays in the queue so its answer keeps the queue moving, but that answer
 *   goes nowhere.
 * - The client is gone when it does not answer in time or a connection it waits on closes. Then all portal work of
 *   the context fails.
 */
export class PortalQueue {
    backlog: PortalRequest[] = [];
    active: PortalRequest[] = [];

    // The stack whose call the client is in while it answers the queue.
    carrier?: CallStack;
    // A call that was answered with the backlog and runs once that is answered.
    initial?: { stack: CallStack, call: Call };
    // The connection of a client that answered the last request while the call of the carrier still runs.
    open?: Holder;
    // The result of the call of the carrier, held until the queue is empty.
    waiting?: { result: unknown };
    // What the client gets at the end of the queue when the page of the carrier went away.
    orphaned?: unknown;

    private timeout?: NodeJS.Timeout;

    constructor(private readonly context: Context) {}

    /**
     * Sends a request out through the open call, or keeps it until there is one.
     */
    send(request: PortalRequest) {
        this.logger.debug(`[PortalQueue] ${request.psuri} ${request.method} ${request.url}`);

        if (this.active.length > 0) {
            this.active.push(request);
            return;
        }

        const carrier = this.findCarrier();
        if (carrier === undefined) {
            this.backlog.push(request);
            return;
        }

        this.carrier = carrier;
        this.active.push(request);
        const serverRequest = this.createServerRequest(request);
        if (this.open !== undefined) {
            const open = this.open;
            this.open = undefined;
            return open.resolve(serverRequest);
        }

        return carrier.activeCall!.resolve(serverRequest);
    }

    /**
     * Answers a call that starts while requests wait with the first of them. Returns whether it did.
     */
    offset(stack: CallStack, call: Call): boolean {
        if (this.backlog.length === 0 || this.active.length > 0) {
            return false;
        }

        this.logger.debug('[PortalQueue] offsetting call');
        this.carrier = stack;
        this.initial = { stack, call };
        this.active = this.backlog;
        this.backlog = [];
        void call.resolve(this.createServerRequest(this.active[0]));

        return true;
    }

    started(call: Call) {
        if (this.initial?.call === call) {
            this.initial = undefined;
        }
    }

    /**
     * Holds the result of a call that carries the queue until the queue is empty. Returns whether it did.
     */
    park(stack: CallStack, result: unknown): boolean {
        if (this.carrier !== stack || this.active.length === 0) {
            return false;
        }

        this.waiting = { result };
        return true;
    }

    /**
     * Ends carrying the queue with the call of the stack. Returns the connection the client waits on for its result,
     * if the call carried requests.
     */
    concluded(stack: CallStack): Holder|undefined {
        if (this.carrier !== stack) {
            return undefined;
        }

        const open = this.open;
        this.carrier = undefined;
        this.open = undefined;

        return open;
    }

    /**
     * Whether the call of the stack finished and only waits for the queue.
     */
    isWaitingFor(stack: CallStack): boolean {
        return this.carrier === stack && this.active.length > 0 && this.waiting !== undefined;
    }

    async respond(response: PortalResponse, res: Holder) {
        const current = this.active[0];
        if (current === undefined) {
            throw new Error(`Received portal response [${response.psuri}] but there is no active portal request.`);
        }
        if (current.psuri !== response.psuri) {
            throw new Error(
                `Portal response [${response.psuri}] does not match the active portal request [${current.psuri}].`,
            );
        }

        await this.deliver(response);
        this.active.shift();

        // queue not empty --> continue sending portal requests to client
        if (this.active.length !== 0) {
            return res.resolve(this.createServerRequest(this.active[0]));
        }

        // queue empty and the call already finished --> send its result
        if (this.waiting !== undefined) {
            const { result } = this.waiting;
            this.waiting = undefined;
            this.finishCarrier();

            return res.resolve(result);
        }

        // queue empty and the call still runs --> hold the connection for its result or the next request
        if (this.carrier?.activeCall != null) {
            this.open = res;
            return;
        }

        // queue empty and it was answered before the call that started it --> run that call now
        if (this.initial !== undefined) {
            const { stack, call } = this.initial;
            this.open = res;

            return stack.call(call, true);
        }

        // queue empty and the page of the call is gone
        const orphaned = this.orphaned ?? { type: 'error', code: 'PortalFailed', message: 'No call waits for the portal queue.' };
        this.orphaned = undefined;
        this.carrier = undefined;

        return res.resolve(orphaned);
    }

    /**
     * Hands the answer of a client to the browser.
     */
    async deliver(response: PortalResponse) {
        clearTimeout(this.timeout);

        let body = response.body ?? '';
        this.logger.debug(
            {
                status: response.status,
                headers: response.headers,
                error: response.error,
                body: body.length > 500 ? body.length : body,
            },
            `[PortalQueue] deliver ${response.psuri}`,
        );

        let cache = this.context.psuriCache.get(response.psuri);
        if (cache == undefined) {
            throw new Error('TODO');
        }
        if (cache.handler == undefined) {
            throw new Error('TODO');
        }
        this.context.psuriCache.delete(response.psuri);

        let headers: Protocol.Fetch.HeaderEntry[] = [];
        for (let header of Object.keys(response.headers ?? {})) {
            let values = response.headers[header];
            if (!Array.isArray(values)) values = [values];
            values.forEach((value: string) => headers.push({ name: header, value }));
        }

        // A failed delivery must not stop the queue, otherwise later requests would stay pending.
        const failure = resolvePortalFailure(response);
        try {
            await cache.handler(failure, response.status as number, body, headers);
        } catch (error) {
            this.logger.error({ error, psuri: response.psuri }, '[Portal] Could not deliver response');
            if (failure === undefined) {
                await this.deliverFailure(cache.handler, { reason: 'Failed' });
            }
        }
    }

    createServerRequest(request: PortalRequest) {
        // Once the request is handed over no connection is open, so a vanished client can only be noticed by timing out.
        clearTimeout(this.timeout);
        this.timeout = setTimeout(
            () => this.failAll('TimedOut', 'Timed out waiting for the client to answer a portal request.'),
            this.context.portalTimeout,
        );
        this.timeout.unref();

        return Return.ServerRequest(request).serialize();
    }

    /**
     * Drops a single request the browser gave up on.
     */
    cancel(psuri: string) {
        const cached = this.context.psuriCache.get(psuri);

        if (this.active[0]?.psuri === psuri) {
            if (cached !== undefined) {
                cached.handler = async () => {};
            }
            return;
        }

        this.active = this.active.filter((request) => request.psuri !== psuri);
        this.backlog = this.backlog.filter((request) => request.psuri !== psuri);
        this.context.psuriCache.delete(psuri);
    }

    /**
     * Fails the requests of a page that went away.
     */
    failPage(stack: CallStack, reason: string, message: string) {
        this.context.portalHandoff?.forget(stack);

        const failed = new Set<string>();
        for (const [psuri, cached] of this.context.psuriCache) {
            if (cached.stack !== stack) {
                continue;
            }

            failed.add(psuri);
            const handler = cached.handler;
            if (this.active[0]?.psuri === psuri) {
                cached.handler = async () => {};
            } else {
                this.context.psuriCache.delete(psuri);
            }
            if (handler !== undefined) {
                void this.deliverFailure(handler, { reason, message });
            }
        }

        this.active = this.active.filter((request, index) => index === 0 || ! failed.has(request.psuri));
        this.backlog = this.backlog.filter((request) => ! failed.has(request.psuri));
    }

    /**
     * Settles what waits on the call of a stack that is disposed. Returns its call if it waited behind the queue.
     */
    release(stack: CallStack, error: unknown): Call|undefined {
        let initial: Call|undefined;
        if (this.initial?.stack === stack) {
            initial = this.initial.call;
            this.initial = undefined;
        }
        if (this.carrier !== stack) {
            return initial;
        }

        this.carrier = undefined;
        this.waiting = undefined;
        if (this.active.length > 0) {
            // The client is answering a request and gets the error once the queue is empty.
            this.orphaned = error;
        } else {
            this.open?.resolve(error);
            this.open = undefined;
        }

        return initial;
    }

    /**
     * Called when a connection of the client closes before it received its response.
     */
    clientDisconnected(response: Holder) {
        if (this.open === response) {
            this.open = undefined;
        } else if (
            this.initial?.call.response !== response
            && ! [...this.context.callStacks.values()].some((stack) => stack.activeCall?.response === response)
        ) {
            return;
        }

        this.failAll('Aborted', 'The client disconnected.');
    }

    /**
     * Fails all portal work of the context, for when no client can answer it anymore.
     */
    failAll(reason: string, message: string) {
        clearTimeout(this.timeout);
        this.context.portalHandoff?.forgetAll();

        for (const [psuri, cached] of this.context.psuriCache) {
            this.context.psuriCache.delete(psuri);
            if (cached.handler !== undefined) {
                void this.deliverFailure(cached.handler, { reason, message });
            }
        }

        this.active = [];
        this.backlog = [];
        this.initial = undefined;
        this.orphaned = undefined;

        // The call already finished and only waited for the queue, so nothing else will release the client.
        if (this.waiting !== undefined) {
            const { result } = this.waiting;
            this.waiting = undefined;
            this.finishCarrier();
            this.open?.resolve(result);
            this.open = undefined;
        } else if (this.carrier?.activeCall == null) {
            this.carrier = undefined;
            this.open?.resolve({ type: 'error', code: 'PortalFailed', message });
            this.open = undefined;
        }
    }

    private findCarrier(): CallStack|undefined {
        if (this.carrier?.activeCall != null) {
            return this.carrier;
        }

        return [...this.context.callStacks.values()].find((stack) => stack.activeCall != null);
    }

    private finishCarrier() {
        const stack = this.carrier;
        this.carrier = undefined;
        if (stack !== undefined) {
            stack.lastCall = stack.activeCall;
            stack.activeCall = undefined;
        }
    }

    private async deliverFailure(handler: TODO, failure: PortalFailure) {
        try {
            await handler(failure, 0, '', []);
        } catch (error) {
            this.logger.error({ error, failure }, '[Portal] Could not fail request');
        }
    }

    private get logger() {
        return this.context.puth.logger;
    }
}
