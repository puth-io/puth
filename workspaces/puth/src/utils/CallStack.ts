// @ts-ignore
import {
    CDPSession,
    ConnectionClosedError,
    Dialog,
    Page,
    type Protocol,
    ProtocolError,
    TargetCloseError,
} from 'puppeteer-core';
import { STATUS_CODES } from 'node:http';
import Context from '../Context';
import { Return } from '../context/Return';
import { Call } from './Call';

const dialogFunctions = ['assertDialogOpened', 'typeInDialog', 'acceptDialog', 'dismissDialog', 'waitForDialog'];

/**
 * The body of a paused request as base64, or undefined if CDP cannot provide all of it. Chrome reports the bytes of
 * each part in postDataEntries. postData is decoded text, which loses every byte that is not UTF-8, so it is only
 * used when there are no entries. A part without bytes is a file from disk, which only a detour receives.
 */
function readableBody(request: Protocol.Network.Request): string|undefined {
    if (! request.hasPostData) {
        return '';
    }

    const entries = request.postDataEntries;
    if (entries !== undefined && entries.length > 0) {
        if (entries.some(entry => entry.bytes === undefined)) {
            return undefined;
        }

        return Buffer.concat(entries.map(entry => Buffer.from(entry.bytes!, 'base64'))).toString('base64');
    }

    // Without entries, a multipart body may lack its files.
    const multipart = Object.entries(request.headers)
        .some(([name, value]) => name.toLowerCase() === 'content-type' && value.trim().startsWith('multipart/'));
    if (request.postData === undefined || multipart) {
        return undefined;
    }

    return Buffer.from(request.postData, 'utf8').toString('base64');
}

export class CallStack {
    private context: Context;
    readonly page: Page;

    activeCall?: Call;
    lastCall?: Call;

    skipCallResponses: Call[] = [];

    private disposed = false;

    constructor(context: Context, page: Page) {
        this.context = context;
        this.page = page;
    }

    async call(call: Call, skipQueue: boolean = false) {
        if (!skipQueue && this.context.portalQueue.offset(this, call)) {
            return;
        }
        if (this.context.isPageBlockedByDialog(this.page) && !dialogFunctions.includes(call.packet.function)) {
            return call.resolve(
                Return.ExpectationFailed(
                    'The page has an open dialog that blocks all function calls except those that interact with it.',
                ).serialize(),
            );
        }
        if (this.activeCall != null) {
            this.logger.error(this.activeCall.packet, 'Tried to run call but has already activeCall.');
            throw new Error('Tried to run call but has already activeCall.');
        }
        
        this.logger.debug(call.packet, 'set active call');
        this.activeCall = call;
        this.context.portalQueue.started(call);

        await this.context.handleCallApply(call);
    }

    conclude(call: Call | undefined, result: any, force = false) {
        if (this.disposed) {
            return;
        }

        this.logger.debug(call?.packet, 'conclude');
        if (call == undefined) {
            this.logger.error({ result }, 'Unhandled call result');
            throw new Error('Unhandled call result');
        }
        if (!force && this.skipCallResponses.includes(call)) {
            this.skipCallResponses.splice(this.skipCallResponses.indexOf(call), 1);
            this.logger.debug(call.packet, 'ignoring call result cause call was in skipCallResponses');

            return;
        }
        if (call != this.activeCall) {
            this.logger.error(
                { call, activeCall: this.activeCall },
                'Tried to call conclude with call that is not currently active',
            );
            throw new Error('Tried to call conclude with call that is not currently active');
        }
        if (this.context.portalQueue.park(this, result)) {
            this.logger.debug('set waiting response');

            return;
        }
        
        this.logger.debug(this.activeCall.packet, 'unset active call');
        this.activeCall = undefined;
        this.lastCall = call;
        
        // if the call carried portal requests its response is already resolved, so the client waits on its last portal response
        const open = this.context.portalQueue.concluded(this);
        if (open !== undefined) {
            if (!call.resolved) {
                throw new Error('Found open portal response but initial call was not resolved.');
            }
            this.logger.debug({ packet: call?.packet, result }, '[Call apply response (from open portal response)]');
            
            open.resolve(result);

            return;
        }
        
        this.logger.debug({ packet: call?.packet, result }, '[Call apply response]');
        return call.resolve(result);
    }

    /**
     * Settles everything still waiting on this stack. Results arriving afterwards are ignored.
     */
    dispose(message: string) {
        if (this.disposed) {
            return;
        }
        this.disposed = true;

        const error = { type: 'error', code: 'PageUnavailable', message };
        const pending = [this.activeCall, this.context.portalQueue.release(this, error)];

        this.activeCall = undefined;
        pending.forEach((call) => void call?.resolve(error));
    }

    disposeAfter(delay: number, message: string) {
        setTimeout(() => this.dispose(message), delay).unref();
    }

    async onPortalRequest(event: Protocol.Fetch.RequestPausedEvent, path: string, cdp: CDPSession) {
        this.logger.debug('[Portal][Intercepted] ' + event.request.url);
        let psuri = this.context.portalSafeUniqueRequestId();
        this.context.psuriCache.set(psuri, { stack: this });

        try {
            return await this.preparePortalRequest(psuri, event, path, cdp);
        } catch (error) {
            this.context.psuriCache.delete(psuri);
            throw error;
        }
    }

    private async preparePortalRequest(
        psuri: string,
        event: Protocol.Fetch.RequestPausedEvent,
        path: string,
        cdp: CDPSession,
    ) {
        let data = readableBody(event.request);
        if (event.request.hasPostData && data === undefined) {
            if (this.context.isDetourEnabled) {
                this.logger.debug('[Portal][Detour unreadable body] ' + event.request.url);
                return this.context.portalRequestDetourToCatcher(psuri, event, path, cdp, this.page);
            }
            if (event.networkId === undefined) {
                throw new Error('Portal request body is unavailable and detour handling is disabled.');
            }

            // Only text, files of multipart bodies are left out. The detour is the way to get them.
            const { postData } = await cdp.send('Network.getRequestPostData', { requestId: event.networkId });
            data = Buffer.from(postData, 'utf8').toString('base64');
        }

        this.context.setPsuriHandler(
            psuri,
            async (failure, status, data, headers) =>
                (failure != null
                    ? cdp.send('Fetch.failRequest', {
                        requestId: event.requestId,
                        errorReason: failure.reason as Protocol.Network.ErrorReason,
                    })
                    : cdp.send('Fetch.fulfillRequest', {
                        requestId: event.requestId,
                        body: data,
                        responseCode: status,
                        // Chrome rejects a code it has no phrase for, like the 419 of Laravel.
                        responsePhrase: STATUS_CODES[status] ?? 'Unknown Status',
                        responseHeaders: headers,
                    }))
                    .catch((error) => {
                        if (error instanceof TargetCloseError) return;
                        if (error instanceof ConnectionClosedError) return;
                        if (
                            error instanceof ProtocolError
                            && error.originalMessage.includes('Invalid InterceptionId')
                        ) {
                            this.logger.debug(
                                { psuri, url: event.request.url },
                                '[Portal][Canceled before response]',
                            );
                            return;
                        }
                        throw error;
                    }),
        );
        await this.context.handlePortalRequest({
            psuri,
            browser: this.context.portalBrowserId(this.page),
            url: event.request.url,
            path,
            headers: event.request.headers,
            data: data ?? '',
            method: event.request.method.toUpperCase(),
        });
    }

    async onDialogOpen(dialog: Dialog) {
        this.context.caches.dialog.set(this.page, dialog);
        
        if (this.activeCall == undefined) {
            return;
        }
        
        // if the dialog opened during an active portal queue but the active call already has a result --> skip dialog response
        if (this.context.portalQueue.isWaitingFor(this)) {
            return;
        }

        if (!dialogFunctions.includes(this.activeCall.packet.function)) {
            this.logger.debug(this.activeCall.packet, 'skipping active calls response because dialog opened');
            this.skipCallResponses.push(this.activeCall);

            this.logger.debug('Resolving active request because dialog opened on page.');
            await this.conclude(
                this.activeCall,
                Return.Dialog({
                    message: dialog.message(),
                    defaultValue: dialog.defaultValue(),
                    type: dialog.type(),
                }).serialize(),
                true,
            );

            return;
        }

        let waiters = this.context.waitingForDialog.filter((i) => i.page == this.page);
        this.context.waitingForDialog = this.context.waitingForDialog.filter((i) => i.page != this.page);

        if (waiters.length === 0) {
            // is this case possible?
            this.logger.error('Dialog opened during active call but no waiter was registered.');
            throw new Error('Dialog opened during active call but no waiter was registered.');
        }
        if (waiters.length > 1) {
            throw new Error('Multiple dialog waiters registered but there should only be one.');
        }

        // the active call is a dialog function so we continue that call
        await waiters[0].resolve(dialog);
    }

    get logger() {
        return this.context.puth.logger;
    }
}
