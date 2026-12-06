import {magicClassMethods} from './Utils';
import {createRemoteObject} from './RemoteObject';

export class ExpectationFailedError extends Error {
    readonly expected: unknown;
    readonly actual: unknown;
    /** The call that failed, as the test wrote it: `assertSee("Welcome")`. */
    step: string | undefined;
    
    constructor({message, expected, actual}: {message: string, expected?: unknown, actual?: unknown}) {
        super(message);
        this.name = 'ExpectationFailedError';
        this.expected = expected;
        this.actual = actual;
    }
}

/** The instance could not run a call, for example because an element was not found. */
export class PuthError extends Error {
    /** The code of the instance for what went wrong, if it has one. */
    readonly code: string | undefined;
    /** The call that failed, as the test wrote it: `click("#save")`. */
    step: string | undefined;

    constructor({message, code}: {message: string, code?: string}) {
        super(code ? `${code}: ${message}` : message);
        this.name = 'PuthError';
        this.code = code;
    }
}

export interface GenericRepresentation {
    id: string;
    type: string;
    represents: string;
}

export const MagicCustomObject = magicClassMethods(
    class AnonymousCustomObjectClass {
        private _promise;
        private options;
        
        constructor(resolver, options?) {
            this.options = options;
            
            if (typeof resolver === 'function') {
                this._promise = new Promise(resolver);
            } else if (resolver?.constructor?.name === 'Promise') {
                this._promise = resolver;
            } else {
                this._promise = Promise.resolve(resolver);
            }
        }
        
        // TODO append "should" object in constructor
        //      this.should = {see: () => {}, ...}
        
        catch(onRejected: (parameter) => any) {
            this._promise = this._promise.catch(onRejected);
            return this;
        }
        
        // Do NOT name this 'then' or it will completely break
        _then(onFulfilled: (parameter) => any, onRejected?: (parameter) => any) {
            let _p = this._promise.then(onFulfilled, onRejected);
            // ALWAYS return a new MagicCustomObject so we don't
            // alter the promise chain on then
            return new MagicCustomObject(_p.then.bind(_p));
        }
        
        __get(property) {
            // This has to be in the magic __get function because else
            // 'await' would return the initialized value. In here we
            // can return so 'await' thinks the function does not exist
            // on MagicCustomObject.
            if (property === 'then') {
                if (this.options?.skip) {
                    return;
                }
                return (onFulfilled: (parameter) => any, onRejected?: (parameter) => any) =>
                    this._then(onFulfilled, onRejected);
            }
            
            return (...args) => {
                return this._then((el) => {
                    return el[property](...args);
                });
            };
        }
        
        __set(property, value) {
            return this._then((el) => {
                return (el[property] = value);
            });
        }
        
        __deleteProperty(property) {
            return this._then((el) => {
                return delete el[property];
            });
        }
    },
);

// tslint:disable-next-line:no-shadowed-variable max-classes-per-file
export const Remote = magicClassMethods(
    // tslint:disable-next-line:no-shadowed-variable max-classes-per-file
    class AnonymousRemoteObjectClass {
        private readonly context: any;
        private readonly representation;
        
        constructor(context, representation) {
            this.context = context;
            this.representation = representation;
        }
        
        __get(property) {
            return genericGet(this, this.context, this.getRepresentation(), property);
        }
        
        async __set(property, value) {
            return await this.context.set(this.getRepresentation(), property, value);
        }
        
        async __deleteProperty(property) {
            return await this.context.delete(this.getRepresentation(), property);
        }
        
        getRepresentation(): GenericRepresentation {
            return this.representation;
        }
    },
);

// tslint:disable-next-line:no-shadowed-variable max-classes-per-file
export const RemoteContext = magicClassMethods(
    // tslint:disable-next-line:no-shadowed-variable max-classes-per-file
    class AnonymousRemoteContextClass {
        private readonly puth: any;
        private readonly representation;
        private options: {
            debug: boolean;
        };
        
        constructor(puth, representation, options?) {
            this.puth = puth;
            this.representation = representation;
            this.options = options;
        }
        
        call(genericObject, func, args) {
            return this.puth.contextCall({
                context: this.getRepresentation(),
                ...genericObject,
                function: func,
                parameters: args,
            });
        }
        
        get(genericObject, property) {
            return this.puth.contextGet({
                context: this.getRepresentation(),
                ...genericObject,
                property,
            });
        }
        
        set(genericObject, property, value) {
            return this.puth.contextSet({
                context: this.getRepresentation(),
                ...genericObject,
                property,
                value,
            });
        }
        
        delete(genericObject, property, value) {
            return this.puth.contextDelete({
                context: this.getRepresentation(),
                ...genericObject,
                property,
                value,
            });
        }
        
        destroy(options = null) {
            return this.puth.contextDestroy({...this.getRepresentation(), options});
        }
        
        __get(property) {
            return genericGet(this, this, this.getRepresentation(), property);
        }
        
        callAssertionHandler(assertion) {
            let handler = this.getPuth().getAssertionHandler();
            
            if (handler) {
                handler(assertion);
            }
        }
        
        debug(...args) {
            if (this.isDebug) {
                // TODO implement logger
                // tslint:disable-next-line:no-console
                console.log(...args);
            }
        }
        
        getRepresentation(): GenericRepresentation {
            return this.representation;
        }
        
        getPuth() {
            return this.puth;
        }
        
        get isDebug() {
            return this.options?.debug === true;
        }
    },
);

// Turns a server response into what the caller gets, for dynamic and generated objects alike.
export function resolveResponse(on, context, response) {
    if (response instanceof Uint8Array) {
        return response;
    }
    if (response?.type === 'GenericObject') {
        return createRemoteObject(context, response) ?? new MagicCustomObject(new Remote(context, response), {skip: true});
    } else if (response?.type === 'GenericObjects') {
        return response.value.map((ro) => resolveResponse(on, context, ro));
    } else if (response?.type === 'GenericValue') {
        return response.value;
    } else if (response?.type === 'GenericValues') {
        return response.value;
    } else if (response?.type === 'GenericSelf') {
        return on;
    } else if (response?.type === 'GenericNull') {
        return null;
    } else if (response?.type === 'GenericUndefined') {
        return on;
    } else if (response?.type === 'GenericArray') {
        return response.value.map((ro) => resolveResponse(on, context, ro));
    } else if (response?.type === 'PuthAssertion') {
        context.callAssertionHandler(response);
        return on;
    } else if (response?.type === 'ExpectationFailed') {
        throw new ExpectationFailedError(response.value);
    } else if (response?.type === 'error') {
        throw new PuthError(response);
    }
    
    return on;
}

export function genericGet(on, context, representation, property) {
    // await keeps calling then on the new returned GenericObject
    // maybe this is intentional but couldn't debug more at the moment
    // TODO validate that await behaviour is correct or if code is wrong
    if (property === 'then') {
        return;
    }
    
    const handleResponse = (response) => {
        context.debug(`${representation.type} __get =>`, property, response);
        
        return resolveResponse(on, context, response);
    };
    
    if (property === '_getProperty') {
        return async function (name) {
            return handleResponse(await context.get(representation, name));
        };
    }
    
    if (property === '_setProperty') {
        return async function (name, value) {
            return handleResponse(await context.set(representation, name, value));
        };
    }

    if (property === '_deleteProperty') {
        return async function (name) {
            return handleResponse(await context.delete(representation, name));
        };
    }
    
    return async function (...args) {
        return await handleResponse(await context.call(representation, property, args));
    };
}
