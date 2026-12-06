import {readdirSync, readFileSync} from 'node:fs';
import {assert, test} from 'vitest';

// Every method of the browser is called by a test of this directory.
test('every browser method is called', () => {
    const read = (path: URL) => readFileSync(path, 'utf8');

    const generated = read(new URL('../../../client/src/generated/Browser.ts', import.meta.url));
    const methods = [...generated.matchAll(/^ {4}(\w+)\(.*\): (?:Chain|Promise)</gm)].map(match => match[1]);
    assert.isAtLeast(methods.length, 185, `only ${methods.length} methods were found`);

    // A chain starts its lines with the dot, so the name of a method can follow it on the next line.
    const calls = readdirSync(new URL('.', import.meta.url))
        .filter(file => file.endsWith('.test.ts'))
        .map(file => read(new URL(file, import.meta.url)).replace(/\s+/g, ''))
        .join('');

    assert.deepEqual(methods.filter(method => ! calls.includes(`.${method}(`)), [], 'no test calls these methods');
});
