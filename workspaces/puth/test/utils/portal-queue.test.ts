import { describe, expect, it, vi } from 'vitest';
import { Return } from '../../src/context/Return';
import { Call } from '../../src/utils/Call';
import { CallStack } from '../../src/utils/CallStack';
import { PortalQueue } from '../../src/utils/PortalQueue';

const logger = {
    debug: () => {},
    error: () => {},
    warn: () => {},
};

// A context with two pages, A and B, whose stacks share the portal queue of the context.
function makeQueue(overrides: Record<string, unknown> = {}) {
    const context: any = {
        callStacks: new Map(),
        caches: { dialog: new Map() },
        waitingForDialog: [],
        puth: { logger },
        psuriCache: new Map(),
        portalTimeout: 120000,
        isPageBlockedByDialog: () => false,
        handleCallApply: vi.fn(),
        ...overrides,
    };
    const queue = context.portalQueue = new PortalQueue(context);
    const stackA = new CallStack(context, {} as any);
    const stackB = new CallStack(context, {} as any);
    context.callStacks.set(stackA.page, stackA);
    context.callStacks.set(stackB.page, stackB);

    return { context, queue, stackA, stackB };
}

function makeCall(functionName = 'click') {
    return new Call({ function: functionName }, Promise.withResolvers<unknown>(), {});
}

// A request of the stack, with a handler that records what the browser got.
function request(context: any, stack: CallStack, psuri: string) {
    const handler = vi.fn().mockResolvedValue(undefined);
    context.psuriCache.set(psuri, { stack, handler });

    return { request: { psuri } as any, handler };
}

const ok = (psuri: string) => ({ psuri, type: 'PortalResponse', status: 200, headers: {}, body: '' });

describe('PortalQueue', () => {
    it('sends a request of a page without a call through the call open on another page', async () => {
        const { context, queue, stackA, stackB } = makeQueue();
        const call = makeCall();
        stackA.activeCall = call;

        queue.send(request(context, stackB, '1').request);

        await expect(call.response.promise).resolves.toMatchObject({ type: 'ServerRequest', value: { request: { psuri: '1' } } });
        expect(queue.carrier).toBe(stackA);
        expect(context.psuriCache.get('1').stack).toBe(stackB);
    });

    it('keeps a request while no call is open and answers the next call on any page with it', async () => {
        const { context, queue, stackA, stackB } = makeQueue();
        queue.send(request(context, stackB, '1').request);
        expect(queue.backlog).toHaveLength(1);

        const call = makeCall();
        await stackA.call(call);

        await expect(call.response.promise).resolves.toMatchObject({ type: 'ServerRequest', value: { request: { psuri: '1' } } });
        expect(queue.initial).toEqual({ stack: stackA, call });
        expect(context.handleCallApply).not.toHaveBeenCalled();
    });

    it('runs the call once its backlog is answered and sends its result to the last response', async () => {
        const { context, queue, stackA, stackB } = makeQueue();
        const { request: first, handler } = request(context, stackB, '1');
        queue.send(first);
        const call = makeCall();
        call.setStack(stackA);
        await stackA.call(call);

        const response = Promise.withResolvers<unknown>();
        await queue.respond(ok('1'), response);

        expect(handler).toHaveBeenCalledOnce();
        expect(context.handleCallApply).toHaveBeenCalledWith(call);
        expect(stackA.activeCall).toBe(call);

        await call.result(Return.Self().serialize());
        await expect(response.promise).resolves.toEqual(Return.Self().serialize());
        expect(queue.carrier).toBeUndefined();
    });

    it('rejects a portal response that does not match the active request', async () => {
        const { context, queue, stackA } = makeQueue();
        const active = request(context, stackA, '1');
        const other = request(context, stackA, '2');
        stackA.activeCall = makeCall();
        queue.active.push(active.request);

        await expect(queue.respond({
            psuri: '2',
            type: 'PortalResponse',
            headers: {},
            body: btoa('wrong response'),
            status: 200,
        }, { resolve: vi.fn() })).rejects.toThrow(/does not match/);

        expect(queue.active).toEqual([active.request]);
        expect(active.handler).not.toHaveBeenCalled();
        expect(other.handler).not.toHaveBeenCalled();
        expect(context.psuriCache.has('1')).toBe(true);
        expect(context.psuriCache.has('2')).toBe(true);
    });

    it('fails the requests of a closed page, but keeps the one the client is answering', async () => {
        const { context, queue, stackA, stackB } = makeQueue();
        stackA.activeCall = makeCall();
        const answering = request(context, stackB, '1');
        const waiting = request(context, stackB, '2');
        const other = request(context, stackA, '3');
        queue.send(answering.request);
        queue.send(waiting.request);
        queue.send(other.request);

        queue.failPage(stackB, 'Aborted', 'Page closed before the portal request finished.');

        expect(answering.handler.mock.calls[0][0]).toMatchObject({ reason: 'Aborted' });
        expect(waiting.handler.mock.calls[0][0]).toMatchObject({ reason: 'Aborted' });
        expect(queue.active.map(({ psuri }) => psuri)).toEqual(['1', '3']);
        expect(context.psuriCache.has('2')).toBe(false);

        // The answer to the request of the closed page goes nowhere, and the queue moves on.
        const response = { resolve: vi.fn() };
        await queue.respond(ok('1'), response);
        expect(answering.handler).toHaveBeenCalledOnce();
        expect(response.resolve.mock.calls[0][0]).toMatchObject({ type: 'ServerRequest', value: { request: { psuri: '3' } } });
    });

    it('leaves the queue alone when a stack that does not carry it is disposed', () => {
        const { context, queue, stackA, stackB } = makeQueue();
        stackA.activeCall = makeCall();
        queue.send(request(context, stackA, '1').request);

        stackB.dispose('Page closed while a call was pending.');

        expect(queue.carrier).toBe(stackA);
        expect(queue.active).toHaveLength(1);
    });
});

describe('PortalQueue failures', () => {
    function pendingRequest(overrides: Record<string, unknown> = {}) {
        const { context, queue, stackA: stack } = makeQueue(overrides);
        const { handler } = request(context, stack, '1');
        const call = makeCall();
        stack.activeCall = call;
        queue.carrier = stack;
        queue.active.push({ psuri: '1' } as any);

        return { context, queue, stack, handler, call };
    }

    it('reports a client failure instead of a response', async () => {
        const { queue, handler } = pendingRequest();

        await queue.respond({
            psuri: '1',
            type: 'PortalResponse',
            error: { reason: 'ConnectionRefused', message: 'connect ECONNREFUSED' },
        }, { resolve: vi.fn() });

        expect(handler).toHaveBeenCalledWith(
            { reason: 'ConnectionRefused', message: 'connect ECONNREFUSED' }, undefined, '', [],
        );
        expect(queue.active).toEqual([]);
    });

    it('passes HTTP error responses through as responses', async () => {
        const { queue, handler } = pendingRequest();

        await queue.respond({
            psuri: '1',
            type: 'PortalResponse',
            status: 503,
            headers: {},
            body: btoa('unavailable'),
        }, { resolve: vi.fn() });

        expect(handler).toHaveBeenCalledWith(undefined, 503, btoa('unavailable'), []);
    });

    it('falls back to a generic reason CDP accepts', async () => {
        const { queue, handler } = pendingRequest();

        await queue.respond({
            psuri: '1', type: 'PortalResponse', error: { reason: 'NotACdpReason' },
        }, { resolve: vi.fn() });

        expect(handler.mock.calls[0][0]).toMatchObject({ reason: 'Failed' });
    });

    it('treats a response without status or body as failed', async () => {
        const { context, queue, handler } = pendingRequest();

        await queue.respond({ psuri: '1', type: 'PortalResponse' }, { resolve: vi.fn() });

        expect(handler.mock.calls[0][0]).toMatchObject({ reason: 'Failed' });
        expect(context.psuriCache.has('1')).toBe(false);
    });

    it('fails the request and keeps the queue moving when delivery throws', async () => {
        const { context, queue, stack, handler } = pendingRequest();
        handler.mockRejectedValueOnce(new Error('invalid response'));
        const next = { psuri: '2' } as any;
        queue.active.push(next);
        context.psuriCache.set('2', { stack, handler: vi.fn() });
        const response = { resolve: vi.fn() };

        await queue.respond(ok('1'), response);

        expect(handler).toHaveBeenLastCalledWith({ reason: 'Failed' }, 0, '', []);
        expect(response.resolve.mock.calls[0][0]).toMatchObject({ type: 'ServerRequest' });
        expect(queue.active).toEqual([next]);
    });

    it('fails requests the client never answers', async () => {
        vi.useFakeTimers();
        try {
            const { context, queue, stack, handler } = pendingRequest({ portalTimeout: 5000 });
            const backlogged = vi.fn().mockResolvedValue(undefined);
            context.psuriCache.set('2', { stack, handler: backlogged });
            queue.backlog.push({ psuri: '2' } as any);

            queue.createServerRequest(queue.active[0]);
            await vi.advanceTimersByTimeAsync(5000);

            expect(handler.mock.calls[0][0]).toMatchObject({ reason: 'TimedOut' });
            expect(backlogged.mock.calls[0][0]).toMatchObject({ reason: 'TimedOut' });
            expect(context.psuriCache.size).toBe(0);
            expect(queue.active).toEqual([]);
            expect(queue.backlog).toEqual([]);
        } finally {
            vi.useRealTimers();
        }
    });

    it('does not time out once the client answered', async () => {
        vi.useFakeTimers();
        try {
            const { queue, handler } = pendingRequest({ portalTimeout: 5000 });

            queue.createServerRequest(queue.active[0]);
            await queue.respond(ok('1'), { resolve: vi.fn() });
            await vi.advanceTimersByTimeAsync(5000);

            expect(handler).toHaveBeenCalledOnce();
        } finally {
            vi.useRealTimers();
        }
    });

    it('releases a finished call that only waited for the portal queue', () => {
        const { queue, stack } = pendingRequest();
        const response = { resolve: vi.fn() };
        queue.open = response;
        queue.waiting = { result: Return.Self().serialize() };

        queue.failAll('Aborted', 'The client disconnected.');

        expect(response.resolve).toHaveBeenCalledWith(Return.Self().serialize());
        expect(stack.activeCall).toBeUndefined();
    });

    it('fails portal work when the waiting client disconnects', () => {
        const { context, queue, handler } = pendingRequest();
        const response = Promise.withResolvers<unknown>();
        queue.open = response;

        queue.clientDisconnected(response);

        expect(handler.mock.calls[0][0]).toMatchObject({ reason: 'Aborted' });
        expect(queue.open).toBeUndefined();
        expect(context.psuriCache.size).toBe(0);
    });

    it('fails portal work when a client disconnects from its open call', () => {
        const { queue, handler, call } = pendingRequest();

        queue.clientDisconnected(call.response);

        expect(handler.mock.calls[0][0]).toMatchObject({ reason: 'Aborted' });
    });

    it('ignores disconnects of unrelated clients', () => {
        const { queue, handler } = pendingRequest();

        queue.clientDisconnected(Promise.withResolvers<unknown>());

        expect(handler).not.toHaveBeenCalled();
    });

    it('drops a canceled request from the backlog', () => {
        const { context, queue, stackA: stack } = makeQueue();
        queue.backlog.push({ psuri: '1' } as any, { psuri: '2' } as any);
        context.psuriCache.set('1', { stack });
        context.psuriCache.set('2', { stack });

        queue.cancel('1');

        expect(queue.backlog).toEqual([{ psuri: '2' }]);
        expect(context.psuriCache.has('1')).toBe(false);
    });

    it('keeps a canceled request the client is handling but ignores its answer', async () => {
        const { context, queue, handler } = pendingRequest();

        queue.cancel('1');
        expect(context.psuriCache.has('1')).toBe(true);

        await queue.respond(ok('1'), { resolve: vi.fn() });

        expect(handler).not.toHaveBeenCalled();
        expect(queue.active).toEqual([]);
    });
});
