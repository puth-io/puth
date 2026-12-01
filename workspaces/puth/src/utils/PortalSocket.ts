import type Context from '../Context';
import type { CallStack, PortalRequest, PortalResponse } from './CallStack';

/**
 * The connection of a client that answers portal requests at any time, not only while one of its calls is open.
 *
 * Rules:
 * - While a context has a socket, every portal request goes to it and none enters the queues of a call stack, so
 *   calls are never answered with a ServerRequest. Without a socket the portal works through calls as before.
 * - Requests are sent as they arrive and answered in any order. Each is matched by its psuri.
 * - An answer for a psuri that is no longer pending is dropped: the browser gave up on it or it timed out.
 * - When the socket closes, what it still had pending fails in the browser, because no one is left to answer it.
 *
 * Messages are JSON text frames:
 *   server -> client  { type: 'ready' }                             the context sends its requests here from now on
 *   server -> client  { type: 'request', request: PortalRequest }
 *   server -> client  { type: 'cancel', psuri }                     the browser gave up on the request
 *   client -> server  { type: 'response', response: PortalResponse }
 */
export class PortalSocket {
    private pending = new Map<string, NodeJS.Timeout>();
    private closed = false;

    constructor(
        private readonly context: Context,
        private readonly peer: { send(data: string): unknown },
    ) {}

    /**
     * Hands a request to the client. It fails in the browser if the client does not answer in time.
     */
    send(request: PortalRequest) {
        const timeout = setTimeout(
            () => this.fail(request.psuri, 'TimedOut', 'Timed out waiting for the client to answer a portal request.'),
            this.context.portalTimeout,
        );
        timeout.unref();
        this.pending.set(request.psuri, timeout);

        this.peer.send(JSON.stringify({ type: 'request', request }));
    }

    /**
     * Drops a request the browser gave up on and tells the client, which may still be working on it.
     */
    cancel(psuri: string) {
        if (! this.forget(psuri)) {
            return;
        }

        this.context.psuriCache.delete(psuri);
        this.peer.send(JSON.stringify({ type: 'cancel', psuri }));
    }

    async receive(data: string) {
        let message: any;
        try {
            message = JSON.parse(data);
        } catch {
            return this.context.puth.logger.warn('[PortalSocket] Received a message that is not JSON.');
        }

        const response: PortalResponse|undefined = message?.type === 'response' ? message.response : undefined;
        if (typeof response?.psuri !== 'string' || ! this.forget(response.psuri)) {
            return;
        }

        const stack: CallStack|undefined = this.context.psuriCache.get(response.psuri)?.stack;
        await stack?.deliverPortalResponse(response);
    }

    close() {
        if (this.closed) {
            return;
        }
        this.closed = true;

        for (const psuri of [...this.pending.keys()]) {
            this.fail(psuri, 'ConnectionClosed', 'The client closed its portal socket.');
        }
    }

    private forget(psuri: string): boolean {
        clearTimeout(this.pending.get(psuri));

        return this.pending.delete(psuri);
    }

    private fail(psuri: string, reason: string, message: string) {
        if (! this.forget(psuri)) {
            return;
        }

        const stack = this.context.psuriCache.get(psuri)?.stack;
        void stack?.deliverPortalResponse({ psuri, type: 'PortalResponse', error: { reason, message } });
    }
}
