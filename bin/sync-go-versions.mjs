#!/usr/bin/env node
// Writes the version Changesets gave the Go modules into the go.mod files that require them: go.puth.io/laravel
// requires go.puth.io at its own version (they are a fixed group in .changeset/config.json), and the example requires
// both. The example builds the modules of this checkout through its replace, but Go still refuses a go.mod that
// requires less than its dependencies do. `npm run version-packages` runs it after `changeset version`. A Go module
// has no version in its go.mod, its version is its tag; the modules are private npm packages only so that Changesets
// versions them.
import fs from 'node:fs';

const root = new URL('../workspaces/clients/go/', import.meta.url);
const version = JSON.parse(fs.readFileSync(new URL('package.json', root), 'utf8')).version;
const integration = JSON.parse(fs.readFileSync(new URL('laravel/package.json', root), 'utf8')).version;
if (version !== integration) {
    throw new Error(`go.puth.io is at ${version} and go.puth.io/laravel at ${integration}`);
}

const requirements = {
    'laravel/go.mod': ['go.puth.io'],
    'workspaces/laravel/go.mod': ['go.puth.io', 'go.puth.io/laravel'],
};

for (const [file, modules] of Object.entries(requirements)) {
    const path = new URL(file, root);
    const before = fs.readFileSync(path, 'utf8');
    let after = before;
    for (const module of modules) {
        const pattern = new RegExp(`^(\\t${module.replaceAll('.', '\\.')} )v\\S+$`, 'm');
        if (! pattern.test(after)) {
            throw new Error(`the requirement of ${module} was not found in ${file}`);
        }
        after = after.replace(pattern, `$1v${version}`);
    }
    if (after !== before) {
        fs.writeFileSync(path, after);
        console.log(`updated ${file}`);
    }
}
