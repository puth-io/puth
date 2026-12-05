#!/usr/bin/env node
// Writes the versions Changesets gave the Rust crates into their Cargo.toml and the Cargo.lock files that list them.
// `npm run version-packages` runs it after `changeset version`. The crates are private npm packages only so that
// Changesets versions them; their package.json holds the version, Cargo.toml follows it.
// `puth` pins `puth-macros` exactly, because the attribute expands to calls into `puth`, so both share one version
// (they are a fixed group in .changeset/config.json).
import fs from 'node:fs';

const root = new URL('../workspaces/clients/rust/', import.meta.url);
const crates = [
    { name: 'puth', dir: 'client' },
    { name: 'puth-macros', dir: 'macros' },
];
const lockfiles = ['client/Cargo.lock', 'workspaces/laravel/Cargo.lock'];

const read = (path) => fs.readFileSync(new URL(path, root), 'utf8');
const write = (path, from, to) => {
    if (from !== to) {
        fs.writeFileSync(new URL(path, root), to);
        console.log(`updated ${path}`);
    }
};
const replace = (text, pattern, replacement, what) => {
    if (! pattern.test(text)) {
        throw new Error(`${what} not found`);
    }
    return text.replace(pattern, replacement);
};

for (const crate of crates) {
    crate.version = JSON.parse(read(`${crate.dir}/package.json`)).version;
}
const macros = crates.find((crate) => crate.name === 'puth-macros');

for (const crate of crates) {
    const path = `${crate.dir}/Cargo.toml`;
    const before = read(path);
    let after = replace(before, /^(\[package\]\nname = "[^"]+"\nversion = )"[^"]+"/m, `$1"${crate.version}"`, `version of ${path}`);
    if (crate.name === 'puth') {
        after = replace(after, /^(puth-macros = \{ version = )"=[^"]+"/m, `$1"=${macros.version}"`, `puth-macros in ${path}`);
    }
    write(path, before, after);
}

for (const path of lockfiles) {
    const before = read(path);
    let after = before;
    for (const crate of crates) {
        after = replace(after, new RegExp(`^(name = "${crate.name}"\nversion = )"[^"]+"`, 'm'), `$1"${crate.version}"`, `${crate.name} in ${path}`);
    }
    write(path, before, after);
}
