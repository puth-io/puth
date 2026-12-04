import path from 'node:path';
import fs from 'node:fs';
import {classes} from '../codegen-clients.js';

// Writes the methods of the server's Browser as Rust, once on Browser, where a method starts a chain, and once on
// Chain, where it continues one. A method that returns a value ends the chain.
//
// A method with optional parameters is written twice: `name` takes the required ones, so the server applies its
// defaults, and `name_with` takes all of them.

const OUT = path.join(import.meta.dirname, '../../workspaces/clients/rust/client/src/generated/browser.rs');

// `type` and `move` are keywords, and a Browser already has `clone` from the Clone trait.
const NAMES = {
    type: 'type_',
    move: 'move_',
    clone: 'clone_browser',
};

// Written in src/browser.rs.
const BY_HAND = {
    visit: 'resolves paths against the URL of the application',
    value: 'returns the browser or a string depending on its arguments; it is value and set_value',
};

// What the methods without a declared return type return.
const UNDECLARED = {
    waitUntil: 'this',
    waitUntilAttribute: 'this',
    isPage: 'boolean',
    resolveSelectOptions: 'string[]',
    resolveForTyping: 'ElementHandle',
    resolveForChecking: 'ElementHandle',
    resolveForRadioSelection: 'ElementHandle',
    resolveForSelection: 'ElementHandle',
    resolveForField: 'ElementHandle',
};

// Where the server declares less than it returns. `attribute` reads a property, which can be a boolean or missing.
const RETURNS = {
    attribute: 'any',
};

// Their selector is optional on the server, to click where the mouse is. `click("#save")` is the common call, so
// the selector stays in the method without the optional parameters.
const SELECTOR_STAYS = ['click', 'clickAndHold', 'doubleClick', 'rightClick', 'controlClick'];

// Parameters that have a default on the server, but without which the call does nothing.
const REQUIRED = {
    keys: ['keys'],
};

// Objects on the server that the crate has no type for.
const HANDLES = ['Page', 'Frame', 'ElementHandle', 'RemoteObject'];

const KEYWORDS = ['as', 'async', 'await', 'box', 'fn', 'for', 'in', 'loop', 'match', 'move', 'mut', 'ref', 'type', 'use', 'where'];

function snake(name) {
    return name.replace(/([a-z0-9])([A-Z])/gu, '$1_$2').toLowerCase();
}

function types(type) {
    return type.split('|').map(part => part.trim().replace(/^\(|\)$/gu, '')).filter(part => part !== '');
}

function isHandle(type) {
    return HANDLES.includes(type.replace(/\[\]$/u, ''));
}

function hasDefault(parameter) {
    return parameter.isOptional || parameter.initializer != null;
}

/**
 * How a parameter is declared and how it becomes JSON. Returns null for one the crate can't express.
 * `required` is for a nullable parameter that the method takes without the null.
 */
function mapParameter(parameter, required = false) {
    const name = KEYWORDS.includes(snake(parameter.name)) ? `${snake(parameter.name)}_` : snake(parameter.name);
    const all = types(parameter.type);
    const given = all.filter(type => type !== 'null');
    const nullable = given.length !== all.length && !required;

    if (given.some(isHandle)) {
        return null;
    }

    const [type] = given.length === 1 ? given : [];

    if (type === 'string') {
        return nullable
            ? {declaration: `${name}: Option<&str>`, value: `Value::from(${name})`}
            : {declaration: `${name}: impl Into<String>`, value: `Value::String(${name}.into())`};
    }
    if (type === 'int' || type === 'number') {
        return {declaration: `${name}: ${nullable ? 'Option<i64>' : 'i64'}`, value: `Value::from(${name})`};
    }
    if (type === 'boolean') {
        return {declaration: `${name}: ${nullable ? 'Option<bool>' : 'bool'}`, value: `Value::from(${name})`};
    }
    if (type === 'string[]' && !nullable) {
        return {
            declaration: `${name}: impl IntoIterator<Item = impl Into<String>>`,
            value: `${name}.into_iter().map(|item| Value::String(item.into())).collect()`,
        };
    }

    // Objects, `any` and unions like `string[] | string`. serde_json converts strings, numbers, booleans, arrays,
    // options and what json!() builds.
    return {declaration: `${name}: impl Into<Value>`, value: `${name}.into()`};
}

/** The Chain method that adds the call, and what it returns. Returns null for a type the crate has no type for. */
function mapReturn(method) {
    if (!method.returnsDeclared && UNDECLARED[method.name] == null) {
        throw new Error(`Browser.${method.name} declares no return type. Declare it, or add it to UNDECLARED in bin/codegen/rust.js.`);
    }

    const declared = method.returnsDeclared ? method.returns : [UNDECLARED[method.name]];
    const all = (RETURNS[method.name] ? [RETURNS[method.name]] : declared).flatMap(types);
    const given = [...new Set(all.filter(type => type !== 'null'))];
    const optional = type => (given.length !== all.length ? `Option<${type}>` : type);

    if (given.some(isHandle)) {
        return null;
    }
    if (given.every(type => type === 'this' || type === 'void')) {
        return {call: 'step', onBrowser: 'Chain', onChain: 'Self'};
    }

    const [type] = given.length === 1 ? given : [];
    const value = {string: 'String', boolean: 'bool', int: 'i64', 'string[]': 'Vec<String>'}[type];

    if (type === 'Browser') {
        return ends('returns_browser', 'Browser');
    }
    if (type === 'Uint8Array') {
        return ends('returns_bytes', 'Vec<u8>');
    }

    return ends('returns', value ? optional(value) : 'Value');
}

function ends(call, type) {
    return {call, onBrowser: `Pending<${type}>`, onChain: `Pending<${type}>`};
}

/** The methods to write for a method of the server, or the reason why there is none. */
function variants(method) {
    const returns = mapReturn(method);
    if (returns == null) {
        return {skipped: 'returns an element handle'};
    }

    const isOptional = parameter => hasDefault(parameter) && !REQUIRED[method.name]?.includes(parameter.name);
    const optionalFrom = method.parameters.findIndex(isOptional);
    const split = optionalFrom === -1 ? method.parameters.length : optionalFrom;
    if (method.parameters.slice(split).some(parameter => !isOptional(parameter))) {
        throw new Error(`Browser.${method.name} has a required parameter after an optional one.`);
    }

    const selectorStays = SELECTOR_STAYS.includes(method.name);
    const required = method.parameters.slice(0, selectorStays ? 1 : split);
    const name = NAMES[method.name] ?? snake(method.name);
    const doc = documentation(method);

    const plain = {name, doc, returns, function: method.name, parameters: required.map(parameter => mapParameter(parameter, selectorStays))};
    if (plain.parameters.includes(null)) {
        return {skipped: 'takes an object of the server'};
    }
    if (split === method.parameters.length) {
        return {methods: [plain]};
    }

    const withName = `${NAMES[method.name]?.endsWith('_') ? snake(method.name) : name}_with`;
    const withAll = {
        name: withName,
        doc: [`[\`${name}\`](Self::${name}) with its optional parameters.`, ...(doc.length ? ['', ...doc] : [])],
        returns,
        function: method.name,
        parameters: method.parameters.map(parameter => mapParameter(parameter)),
    };
    if (withAll.parameters.includes(null)) {
        return {methods: [plain], skippedWith: `${withName}: takes an object of the server`};
    }

    return {methods: [plain, withAll]};
}

function documentation(method) {
    const tag = method.doc.findIndex(line => line.startsWith('@'));
    const lines = tag === -1 ? method.doc : method.doc.slice(0, tag);

    while (lines.length && lines.at(-1) === '') {
        lines.pop();
    }

    return lines;
}

function emit(method, on) {
    const names = method.parameters.map(parameter => parameter.declaration.split(':')[0]);
    const receiver = on === 'Browser' ? '&self' : 'self';
    const returns = on === 'Browser' ? method.returns.onBrowser : method.returns.onChain;
    const body = on === 'Browser'
        ? `self.chain().${method.name}(${names.join(', ')})`
        : `self.${method.returns.call}("${method.name}", "${method.function}", vec![${method.parameters.map(parameter => parameter.value).join(', ')}])`;

    return [
        ...method.doc.map(line => `    /// ${line}`.trimEnd()),
        '    #[track_caller]',
        `    pub fn ${method.name}(${[receiver, ...method.parameters.map(parameter => parameter.declaration)].join(', ')}) -> ${returns} {`,
        `        ${body}`,
        '    }',
    ].join('\n');
}

export function generate() {
    const browser = classes.find(cls => cls.name === 'Browser');
    const methods = [];
    const skipped = [];

    for (const method of browser.methods.values()) {
        if (method.name.startsWith('_')) {
            continue;
        }
        if (BY_HAND[method.name]) {
            skipped.push(`${method.name}: written by hand, it ${BY_HAND[method.name]}`);
            continue;
        }
        if (method.doc.some(line => line.startsWith('@deprecated'))) {
            skipped.push(`${method.name}: deprecated`);
            continue;
        }

        const result = variants(method);
        methods.push(...result.methods ?? []);
        if (result.skipped) {
            skipped.push(`${method.name}: ${result.skipped}`);
        }
        if (result.skippedWith) {
            skipped.push(result.skippedWith);
        }
    }

    const content = [
        '// Generated by bin/codegen-clients.js. Do not edit this file, change the server source or bin/codegen/rust.js',
        '// instead.',
        '//',
        '// Not generated:',
        ...skipped.map(line => `// - ${line}`),
        '',
        'use serde_json::Value;',
        '',
        'use crate::{Browser, Chain, Pending};',
        '',
        'impl Browser {',
        methods.map(method => emit(method, 'Browser')).join('\n\n'),
        '}',
        '',
        'impl Chain {',
        methods.map(method => emit(method, 'Chain')).join('\n\n'),
        '}',
        '',
    ].join('\n');

    fs.mkdirSync(path.dirname(OUT), {recursive: true});
    fs.writeFileSync(OUT, content, 'utf8');
    console.log(`Generated ${methods.length} Rust methods for the Browser, ${skipped.length} left out.`);
}
