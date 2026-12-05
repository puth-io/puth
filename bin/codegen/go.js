import path from 'node:path';
import fs from 'node:fs';
import {classes} from '../codegen-clients.js';

// Writes the methods of the server's Browser as Go. A method that returns the browser on the server returns the
// *Browser, so calls chain, and a method that returns a value returns it.
//
// A method with optional parameters is written twice: `Name` takes the required ones, so the server applies its
// defaults, and `NameWith` takes all of them. A parameter that may be null there is `any`, so nil can be passed
// for the default of one that comes before another.

const OUT = path.join(import.meta.dirname, '../../workspaces/clients/go/browser_generated.go');

// Written in browser.go.
const BY_HAND = {
    visit: 'resolves paths against the URL of the portal',
    value: 'returns the browser or a string depending on its arguments; it is Value and SetValue',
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

// Their selector is optional on the server, to click where the mouse is. `Click("#save")` is the common call, so
// the selector stays in the method without the optional parameters.
const SELECTOR_STAYS = ['click', 'clickAndHold', 'doubleClick', 'rightClick', 'controlClick'];

// Parameters that have a default on the server, but without which the call does nothing.
const REQUIRED = {
    keys: ['keys'],
};

// Objects on the server that the package has no type for.
const HANDLES = ['Page', 'Frame', 'ElementHandle', 'RemoteObject'];

const KEYWORDS = [
    'break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else', 'fallthrough', 'for', 'func', 'go', 'goto',
    'if', 'import', 'interface', 'map', 'package', 'range', 'return', 'select', 'struct', 'switch', 'type', 'var',
];

function pascal(name) {
    return name.charAt(0).toUpperCase() + name.slice(1);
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
 * How a parameter is declared. Returns null for one the package can't express.
 * `required` is for a nullable parameter that the method takes without the null.
 */
function mapParameter(parameter, required = false) {
    // `b` is the receiver.
    const name = KEYWORDS.includes(parameter.name) || parameter.name === 'b' ? `${parameter.name}_` : parameter.name;
    const all = types(parameter.type);
    const given = all.filter(type => type !== 'null');
    const nullable = given.length !== all.length && !required;

    if (given.some(isHandle)) {
        return null;
    }

    const [type] = given.length === 1 ? given : [];
    const scalar = {string: 'string', int: 'int', number: 'float64', boolean: 'bool', 'string[]': '[]string'}[type];

    // Objects, `any`, unions like `string[] | string`, and what may be nil.
    return {name, type: scalar && !nullable ? scalar : 'any', nullable: scalar != null && nullable ? scalar : null};
}

/** How the method ends its call, and what it returns. Returns null for a type the package has no type for. */
function mapReturn(method) {
    if (!method.returnsDeclared && UNDECLARED[method.name] == null) {
        throw new Error(`Browser.${method.name} declares no return type. Declare it, or add it to UNDECLARED in bin/codegen/go.js.`);
    }

    const declared = method.returnsDeclared ? method.returns : [UNDECLARED[method.name]];
    const all = (RETURNS[method.name] ? [RETURNS[method.name]] : declared).flatMap(types);
    const given = [...new Set(all.filter(type => type !== 'null'))];

    if (given.some(isHandle)) {
        return null;
    }
    if (given.every(type => type === 'this' || type === 'void')) {
        return {call: 'step', type: '*Browser'};
    }

    const [type] = given.length === 1 ? given : [];

    if (type === 'Browser') {
        return {call: 'page', type: '*Browser'};
    }
    if (type === 'Uint8Array') {
        return {call: 'bytes', type: '[]byte'};
    }

    // A value that may be null is its zero value then, or nil for `any`.
    return {call: 'value', type: {string: 'string', boolean: 'bool', int: 'int', number: 'float64', 'string[]': '[]string'}[type] ?? 'any'};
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
    const name = pascal(method.name);
    const doc = documentation(method);

    const plain = {name, doc, returns, function: method.name, parameters: required.map(parameter => mapParameter(parameter, selectorStays))};
    if (plain.parameters.includes(null)) {
        return {skipped: 'takes an object of the server'};
    }
    if (split === method.parameters.length) {
        return {methods: [plain]};
    }

    const withAll = {
        name: `${name}With`,
        doc: [`[Browser.${name}] with its optional parameters.`, ...(doc.length ? ['', ...doc] : [])],
        returns,
        function: method.name,
        parameters: method.parameters.map(parameter => mapParameter(parameter)),
    };
    if (withAll.parameters.includes(null)) {
        return {methods: [plain], skippedWith: `${withAll.name}: takes an object of the server`};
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

function emit(method) {
    const nullable = method.parameters.filter(parameter => parameter.nullable);
    const doc = [...method.doc];
    if (nullable.length) {
        doc.push(...(doc.length ? [''] : []), `${nullable.map(parameter => `${parameter.name} is a ${parameter.nullable}`).join(', ')}, or nil for the default.`);
    }

    // Parameters of the same type that follow each other are declared together, as gofmt leaves them.
    const declared = method.parameters.map((parameter, index) => (
        method.parameters[index + 1]?.type === parameter.type ? parameter.name : `${parameter.name} ${parameter.type}`
    ));
    const passed = [`"${method.name}"`, `"${method.function}"`, ...method.parameters.map(parameter => parameter.name)];
    const body = method.returns.call === 'value'
        ? [`\tvar returned ${method.returns.type}`, `\tb.value(&returned, ${passed.join(', ')})`, '', '\treturn returned']
        : [`\treturn b.${method.returns.call}(${passed.join(', ')})`];

    return [
        ...doc.map(line => `// ${line}`.trimEnd()),
        `func (b *Browser) ${method.name}(${declared.join(', ')}) ${method.returns.type} {`,
        '\tb.s.t.Helper()',
        '',
        ...body,
        '}',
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
        '// Code generated by bin/codegen-clients.js. DO NOT EDIT.',
        '//',
        '// Change the server source or bin/codegen/go.js instead.',
        '//',
        '// Not generated:',
        ...skipped.map(line => `//   - ${line}`),
        '',
        'package puth',
        '',
        methods.map(emit).join('\n\n'),
        '',
    ].join('\n');

    fs.mkdirSync(path.dirname(OUT), {recursive: true});
    fs.writeFileSync(OUT, content, 'utf8');
    console.log(`Generated ${methods.length} Go methods for the Browser, ${skipped.length} left out.`);
}
