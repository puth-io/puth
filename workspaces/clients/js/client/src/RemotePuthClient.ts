import {RemoteContext} from './Remote';

const catchBrokenPipe = (error) => {
    if (error instanceof SyntaxError && error.message.includes('Unexpected end of JSON input')) {
        return Promise.resolve();
    }
    throw error;
};

// Binary results, such as screenshots, arrive as bytes. Everything else is JSON.
function body(response: Response): Promise<unknown> {
    if (response.headers.get('content-type')?.includes('application/octet-stream')) {
        return response.arrayBuffer().then(buffer => new Uint8Array(buffer));
    }

    return response.json();
}

/** No Puth instance answers at the URL. */
export class InstanceUnreachableError extends Error {
    constructor(readonly instance: string, cause: unknown) {
        super(`Could not reach the Puth instance at ${instance}.`, {cause});
        this.name = 'InstanceUnreachableError';
    }
}

export class RemotePuthClient {
    private readonly externalUri: string;
    private options: any;
    private assertionHandler: ((assertion) => any)|undefined;
    
    constructor(externalUri, options?) {
        this.externalUri = externalUri;
        this.options = options;
    }
    
    setAssertionHandler(assertionHandler: (assertion) => any) {
        this.assertionHandler = assertionHandler;
    }
    
    getAssertionHandler() {
        return this.assertionHandler;
    }
    
    async contextCreate(options = {}) {
        let response = await this.request('POST', '/context', options)
            .then(res => res.json())
            .catch(catchBrokenPipe);
        
        return new RemoteContext(this, response, {debug: this.options?.debug});
    }
    
    async contextCall(rpcPacket) {
        return await this.request('PATCH', '/context/call', rpcPacket)
            .then(body)
            .catch(catchBrokenPipe);
    }
    
    async contextGet(rpcPacket) {
        return await this.request('PATCH', '/context/get', rpcPacket)
            .then(res => res.json())
            .catch(catchBrokenPipe);
    }
    
    async contextSet(rpcPacket) {
        return await this.request('PATCH', '/context/set', rpcPacket)
            .then(res => res.json())
            .catch(catchBrokenPipe);
    }
    
    async contextDelete(rpcPacket) {
        return await this.request('PATCH', '/context/delete', rpcPacket)
            .then(res => res.json())
            .catch(catchBrokenPipe);
    }
    
    async contextDestroy(rpcPacket) {
        return await this.request('DELETE', '/context', rpcPacket)
            .then(res => res.text())
            .catch(catchBrokenPipe);
    }
    
    request(method, url, data = {}) {
        return fetch(new URL(url, this.externalUri), {
            method: method,
            body: JSON.stringify(data),
            headers: {
                'Content-Type': 'application/json',
            },
        })
            .catch((error) => {
                throw new InstanceUnreachableError(this.externalUri, error);
            })
            .then(async response => {
                if (! response.ok) {
                    console.error(method, url, data);
                    console.error(await response.text());
                    throw new Error(`Request failed. Status: ${response.status}`);
                }
                return response;
            });
    }
}
