#!/usr/bin/env node
// Writes the version Changesets gave the Java artifacts into their pom.xml files. `npm run version-packages` runs it
// after `changeset version`. io.puth:puth and io.puth:puth-spring are private npm packages only so that Changesets
// versions them; their package.json holds the version, the poms follow it. Both inherit the version of their parent
// pom, and puth-spring depends on puth at its own version, so they share one (they are a fixed group in
// .changeset/config.json). The example requires puth-spring at that version too, and the readme and the documentation
// name it.
import fs from 'node:fs';

const root = new URL('../workspaces/clients/java/', import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root), 'utf8');

const version = JSON.parse(read('client/package.json')).version;
const spring = JSON.parse(read('spring/package.json')).version;
if (version !== spring) {
    throw new Error(`io.puth:puth is at ${version} and io.puth:puth-spring at ${spring}`);
}

// The version that follows the artifactId, which is the one of the project, its parent or the dependency. The readme
// and the documentation show the dependency as users add it.
const versions = [
    ['pom.xml', 'puth-parent'],
    ['client/pom.xml', 'puth-parent'],
    ['spring/pom.xml', 'puth-parent'],
    ['workspaces/spring/pom.xml', 'puth-spring'],
    ['README.md', 'puth'],
    ['../../docs/guide/java.md', 'puth'],
    ['../../docs/guide/spring-boot.md', 'puth-spring'],
];

for (const [file, artifact] of versions) {
    const before = read(file);
    const pattern = new RegExp(`(<artifactId>${artifact}</artifactId>\\s*<version>)[^<]+(</version>)`, 'g');
    if (! pattern.test(before)) {
        throw new Error(`the version of ${artifact} was not found in ${file}`);
    }
    // And the coordinates as Gradle takes them: "io.puth:puth:0.4.0".
    const after = before
        .replace(pattern, `$1${version}$2`)
        .replace(new RegExp(`(io\\.puth:${artifact}:)[0-9][^"']*`, 'g'), `$1${version}`);
    if (after !== before) {
        fs.writeFileSync(new URL(file, root), after);
        console.log(`updated ${file}`);
    }
}
