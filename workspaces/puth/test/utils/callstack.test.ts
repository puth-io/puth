import { describe, expect, it, vi } from 'vitest';
import { ProtocolError } from 'puppeteer-core';
import Context from '../../src/Context';
import { Return } from '../../src/context/Return';
import { Browser } from '../../src/shims/Browser';
import { Call } from '../../src/utils/Call';
import { CallStack } from '../../src/utils/CallStack';
import { PortalQueue } from '../../src/utils/PortalQueue';

const logger = {
    debug: () => {},
    error: () => {},
    warn: () => {},
};

function makeStack(overrides: Record<string, unknown> = {}) {
    const page = {};
    const context: any = {
        callStacks: new Map(),
        handlePortalRequest: vi.fn((request) => context.portalQueue.send(request)),
        caches: { dialog: new Map() },
        waitingForDialog: [],
        puth: { logger },
        psuriCache: new Map(),
        isDetourEnabled: false,
        portalTimeout: 120000,
        portalSafeUniqueRequestId: () => '1',
        portalBrowserId: () => undefined,
        setPsuriHandler(psuri, handler) {
            this.psuriCache.get(psuri).handler = handler;
        },
        ...overrides,
    };
    context.portalQueue = new PortalQueue(context);
    const stack = new CallStack(context, page as any);
    context.callStacks.set(page, stack);

    return { context, page, stack, queue: context.portalQueue as PortalQueue };
}

function makeCall(functionName = 'click') {
    return new Call(
        { function: functionName },
        Promise.withResolvers<unknown>(),
        {},
    );
}

function makeEventTarget(properties: Record<string, unknown> = {}) {
    const listeners = new Map<string, Set<(...args: any[]) => void>>();

    return {
        ...properties,
        listeners,
        on: vi.fn((event: string, listener: (...args: any[]) => void) => {
            if (!listeners.has(event)) listeners.set(event, new Set());
            listeners.get(event).add(listener);
        }),
        off: vi.fn((event: string, listener: (...args: any[]) => void) => {
            listeners.get(event)?.delete(listener);
        }),
        emit(event: string, ...args: any[]) {
            for (const listener of [...(listeners.get(event) ?? [])]) listener(...args);
        },
    };
}

describe('CallStack', () => {
    it('returns an unknown error when a call rejects without a reason', async () => {
        const context = new Context({ logger, debug: false } as any);
        const call = new Call(
            { function: 'reject', parameters: [] },
            Promise.withResolvers<unknown>(),
            { reject: () => Promise.reject() },
        );

        await context.handleCallApply(call);

        await expect(call.response.promise).resolves.toMatchObject({
            type: 'error',
            code: 'MethodException',
            message: 'Function reject threw error: unknown error',
            error: expect.objectContaining({ message: 'unknown error' }),
        });
    });

    it('keeps a dialog result when the interrupted call finishes during a portal request', async () => {
        const { context, stack, queue } = makeStack();
        const call = makeCall();
        const dialog = {
            message: () => 'Confirm?',
            defaultValue: () => '',
            type: () => 'confirm',
        };

        await call.resolve(Return.ServerRequest({ psuri: '1' }).serialize());
        stack.activeCall = call;
        queue.carrier = stack;
        queue.active.push({ psuri: '1' } as any);

        await stack.onDialogOpen(dialog as any);

        expect(context.caches.dialog.get(stack['page'])).toBe(dialog);
        expect(queue.waiting).toEqual({
            result: Return.Dialog({ message: 'Confirm?', defaultValue: '', type: 'confirm' }).serialize(),
        });

        stack.conclude(call, Return.Self().serialize());

        expect(queue.waiting).toEqual({
            result: Return.Dialog({ message: 'Confirm?', defaultValue: '', type: 'confirm' }).serialize(),
        });
        expect(stack.skipCallResponses).not.toContain(call);
    });

    it('stores an iframe browser stack under its parent page', async () => {
        const parentPage = {};
        const frame = { page: () => parentPage };
        const browser = new Browser({} as any, frame as any);
        const context = new Context({ logger } as any);
        context.addToCache('GenericObject', 'browser', browser);
        const call = vi.spyOn(CallStack.prototype, 'call').mockResolvedValue(undefined);

        context.call(
            { type: 'GenericObject', id: 'browser', function: 'isPage', parameters: [] },
            Promise.withResolvers<unknown>(),
        );

        expect(context.callStacks.get(parentPage as any)).toBeInstanceOf(CallStack);
        expect(context.callStacks.has(frame as any)).toBe(false);
        expect(call).toHaveBeenCalledOnce();

        call.mockRestore();
    });

    it('encodes direct portal request bodies as UTF-8', async () => {
        const { context, stack } = makeStack();
        const handle = context.handlePortalRequest;
        const cdp = { send: vi.fn() };
        const postData = JSON.stringify({ message: 'Grüße 👋' });

        await stack.onPortalRequest({
            requestId: 'fetch-1',
            request: {
                url: 'https://example.test/action',
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                hasPostData: true,
                postData,
            },
        } as any, '/action', cdp as any);

        expect(Buffer.from(handle.mock.calls[0][0].data, 'base64').toString('utf8')).toBe(postData);
    });

    it('retrieves omitted portal request bodies when detours are disabled', async () => {
        const { context, stack } = makeStack();
        const handle = context.handlePortalRequest;
        const cdp = {
            send: vi.fn().mockResolvedValue({ postData: 'large request body' }),
        };

        await stack.onPortalRequest({
            requestId: 'fetch-1',
            networkId: 'network-1',
            request: {
                url: 'https://example.test/action',
                method: 'POST',
                headers: { 'Content-Type': 'text/plain' },
                hasPostData: true,
            },
        } as any, '/action', cdp as any);

        expect(cdp.send).toHaveBeenCalledWith('Network.getRequestPostData', { requestId: 'network-1' });
        expect(Buffer.from(handle.mock.calls[0][0].data, 'base64').toString('utf8')).toBe('large request body');
    });

    it('fails a paused request when portal interception throws', async () => {
        const error = vi.fn();
        const context = new Context({ logger: { ...logger, error } } as any, {
            supports: { portal: { urlPrefixes: ['https://example.test'] } },
        });
        const stack = {
            onPortalRequest: vi.fn().mockRejectedValue(new Error('interception failed')),
        };
        const cdp = { send: vi.fn().mockResolvedValue(undefined) };
        const event = {
            requestId: 'fetch-1',
            request: { url: 'https://example.test/action' },
        };

        await context['handleRequestPaused'](stack as any, event as any, cdp as any);

        expect(cdp.send).toHaveBeenCalledWith('Fetch.failRequest', {
            requestId: 'fetch-1',
            errorReason: 'Failed',
        });
        expect(error).toHaveBeenCalled();
    });

    it('removes portal request cache entries when interception setup fails', async () => {
        const { context, stack } = makeStack();
        const cdp = { send: vi.fn().mockRejectedValue(new Error('body unavailable')) };

        await expect(stack.onPortalRequest({
            requestId: 'fetch-1',
            networkId: 'network-1',
            request: {
                url: 'https://example.test/action',
                method: 'POST',
                headers: {},
                hasPostData: true,
            },
        } as any, '/action', cdp as any)).rejects.toThrow('body unavailable');

        expect(context.psuriCache.has('1')).toBe(false);
    });

    it('releases page, CDP, dialog, waiter, and portal state when a page closes', async () => {
        const cdp = makeEventTarget({ send: vi.fn().mockResolvedValue({ frameTree: { frame: { id: 'main' } } }) });
        const page = makeEventTarget({
            emulateMediaFeatures: vi.fn().mockResolvedValue(undefined),
            createCDPSession: vi.fn().mockResolvedValue(cdp),
            mouse: { move: vi.fn().mockResolvedValue(undefined) },
        });
        const context = new Context({ logger } as any, {
            supports: { portal: { urlPrefixes: ['https://example.test'] } },
        });
        const reject = vi.fn();

        await context['trackPage'](page as any);
        const stack = context.callStacks.get(page as any);
        context.caches.dialog.set(page as any, {} as any);
        context.waitingForDialog.push({ page: page as any, resolve: vi.fn(), reject });
        context.psuriCache.set('1', { stack });

        page.emit('close');

        expect(context.callStacks.has(page as any)).toBe(false);
        expect(context['pageCDPSessions'].has(page as any)).toBe(false);
        expect(context.caches.dialog.has(page as any)).toBe(false);
        expect(context.waitingForDialog).toHaveLength(0);
        expect(reject).toHaveBeenCalledOnce();
        expect(context.psuriCache.has('1')).toBe(false);
        expect(page.listeners.get('dialog')).toHaveLength(0);
        expect(cdp.listeners.get('Fetch.requestPaused')).toHaveLength(0);
    });

    it('continues the portal queue when Chrome already canceled the intercepted request', async () => {
        const { stack, queue } = makeStack();
        const call = makeCall();
        const protocolError = new ProtocolError();
        protocolError.originalMessage = 'Invalid InterceptionId.';
        const cdp = { send: vi.fn().mockRejectedValue(protocolError) };
        const response = { resolve: vi.fn() };

        stack.activeCall = call;
        await stack.onPortalRequest({
            requestId: 'fetch-1',
            request: {
                url: 'https://example.test/app.css',
                method: 'GET',
                headers: {},
                hasPostData: false,
            },
        } as any, '/app.css', cdp as any);
        queue.park(stack, Return.Self().serialize());

        await queue.respond({
            psuri: '1',
            type: 'PortalResponse',
            headers: { 'Content-Type': 'text/css' },
            body: btoa('body {}'),
            status: 200,
        }, response);

        expect(queue.active).toHaveLength(0);
        expect(response.resolve).toHaveBeenCalledWith(Return.Self().serialize());
    });
});

describe('CallStack disposal', () => {
    it('settles the active call and ignores its late result', async () => {
        const { stack } = makeStack();
        const call = makeCall();
        call.setStack(stack);
        stack.activeCall = call;

        stack.dispose('Page closed while a call was pending.');

        await expect(call.response.promise).resolves.toMatchObject({
            type: 'error',
            code: 'PageUnavailable',
            message: 'Page closed while a call was pending.',
        });
        await expect(call.result({ type: 'value' })).resolves.toBeUndefined();
        expect(stack.activeCall).toBeUndefined();
    });

    it('settles the portal response a client is waiting on', async () => {
        const { stack, queue } = makeStack();
        const response = Promise.withResolvers<unknown>();
        stack.activeCall = makeCall();
        queue.carrier = stack;
        queue.open = response;

        stack.dispose('Context destroyed while a call was pending.');

        await expect(response.promise).resolves.toMatchObject({ type: 'error', code: 'PageUnavailable' });
        expect(queue.carrier).toBeUndefined();
    });

    it('tells a client that answers a request at the end of the queue, which keeps the requests of other pages', async () => {
        const { context, stack, queue } = makeStack();
        const call = makeCall();
        await call.resolve(Return.ServerRequest({ psuri: '1' }).serialize());
        stack.activeCall = call;
        queue.carrier = stack;
        queue.active.push({ psuri: '1' } as any, { psuri: '2' } as any);
        context.psuriCache.set('1', { stack, handler: vi.fn() });
        context.psuriCache.set('2', { stack: {}, handler: vi.fn() });

        stack.dispose('Page closed while a call was pending.');

        const first = { resolve: vi.fn() };
        await queue.respond({ psuri: '1', type: 'PortalResponse', status: 200, headers: {}, body: '' }, first);
        expect(first.resolve.mock.calls[0][0]).toMatchObject({ type: 'ServerRequest', value: { request: { psuri: '2' } } });

        const last = { resolve: vi.fn() };
        await queue.respond({ psuri: '2', type: 'PortalResponse', status: 200, headers: {}, body: '' }, last);
        expect(last.resolve).toHaveBeenCalledWith(expect.objectContaining({ code: 'PageUnavailable' }));
    });

    it('settles an initial call that was waiting behind the portal queue', async () => {
        const { stack, queue } = makeStack();
        const call = makeCall();
        queue.initial = { stack, call };

        stack.dispose('Page closed while a call was pending.');

        await expect(call.response.promise).resolves.toMatchObject({ code: 'PageUnavailable' });
    });

    it('leaves a call alone that finishes before the delayed disposal', async () => {
        vi.useFakeTimers();
        try {
            const { stack } = makeStack();
            const call = makeCall('quit');
            call.setStack(stack);
            stack.activeCall = call;

            stack.disposeAfter(1000, 'Page closed while a call was pending.');
            await call.result({ type: 'value', value: 'closed' });
            await vi.advanceTimersByTimeAsync(1000);

            await expect(call.response.promise).resolves.toEqual({ type: 'value', value: 'closed' });
        } finally {
            vi.useRealTimers();
        }
    });

    it('settles a hanging call after the delayed disposal', async () => {
        vi.useFakeTimers();
        try {
            const { stack } = makeStack();
            const call = makeCall();
            stack.activeCall = call;

            stack.disposeAfter(1000, 'Page closed while a call was pending.');
            await vi.advanceTimersByTimeAsync(1000);

            await expect(call.response.promise).resolves.toMatchObject({ code: 'PageUnavailable' });
        } finally {
            vi.useRealTimers();
        }
    });
});
