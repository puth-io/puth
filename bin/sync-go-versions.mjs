#!/usr/bin/env node
// Writes the version Changesets gave the Go modules into the go.mod of go.puth.io/laravel, which requires go.puth.io
// at its own version (they are a fixed group in .changeset/config.json). `npm run version-packages` runs it after
// `changeset version`. A Go module has no version in its go.mod, its version is its tag; the modules are private npm
// packages only so that Changesets versions them.
import fs from 'node:fs';

const root = new URL('../workspaces/clients/go/', import.meta.url);
const version = JSON.parse(fs.readFileSync(new URL('package.json', root), 'utf8')).version;
const integration = JSON.parse(fs.readFileSync(new URL('laravel/package.json', root), 'utf8')).version;
if (version !== integration) {
    throw new Error(`go.puth.io is at ${version} and go.puth.io/laravel at ${integration}`);
}

const path = new URL('laravel/go.mod', root);
const before = fs.readFileSync(path, 'utf8');
const pattern = /^(\tgo\.puth\.io )v\S+$/m;
if (! pattern.test(before)) {
    throw new Error('the requirement of go.puth.io was not found in laravel/go.mod');
}

const after = before.replace(pattern, `$1v${version}`);
if (after !== before) {
    fs.writeFileSync(path, after);
    console.log('updated laravel/go.mod');
}
