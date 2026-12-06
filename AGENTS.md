# Puth repository guide

This is a Bun/Node monorepo. The server is `workspaces/puth`; shared code is in
`workspaces/core`; the GUI is `workspaces/gui`; client libraries live in
`workspaces/clients/`, each with an example application under its `workspaces/` whose
tests call every browser method. `workspaces/zstd-decoder` and `workspaces/zstd-encoder` are
zstd built to WebAssembly and committed as binaries; don't rebuild them as a side
effect of other work (their READMEs say how).

- Use the root workspace commands and target a package with `npm -w <package> run <script>`.
- `npm run build` builds the primary published packages. Use `npm run dev:server`,
  `npm run dev:client`, or `npm run dev` for local development.
- Keep changes scoped to the affected package and update its tests/documentation when relevant.
- Do not modify unrelated or untracked worktree files.
- Subsystem rules live in the header comments of their code; read them before
  changing that area: portal (`utils/CallStack.ts`, `Context.ts`), call retry
  (`utils/CallRetry.ts`, `utils/PageStability.ts`), DOM recording
  (`utils/DomRecorder.ts`, `utils/DomRecorderSource.ts`, core's `DomReplay.ts`).
- Functions sent to the page must not contain named functions: `tsx` wraps them in
  a helper that only exists on the server, and Vitest does not catch this.

## Test environment

Use `compose.yml` for the complete test environment. npm tests may run directly on
the host when a compatible Node and the dependencies are available; browser tests
also need a usable Chrome. Ask before installing PHP, Maven, or Chrome system
libraries on the host; Docker with Compose is sufficient.

- Full active test suites: `./docker/dev/test.sh`.
- Setup or restart: `docker compose up --build --wait puth laravel`.
- Focused suite after setup: `docker compose run --rm --no-deps <suite> ...`.
- Direct npm tests: `npm -w puth run test -- test/utils/cy.test.ts`.
- [dev/TESTING.md](dev/TESTING.md) has suite names, filters, logs and cleanup; keep
  it and Compose in sync.
- If container setup fails, fix the Compose environment, and ask before installing
  host tools instead. Report network-policy blockers without weakening TLS verification.

## Puth MCP

To use Puth as an agent, follow the `puth` skill (`.claude/skills/puth`) and
[the MCP guide](workspaces/docs/guide/mcp.md). New operations go in
`workspaces/mcp/src/operations.ts`, with their PHP translations. Keep tool results
and schemas short. `workspaces/puth/test/mcp/tools.json` holds the schemas agents
see; update it on purpose when a tool changes.

## Releases

Add a Changeset for every user-facing change to a publishable package. Run
`npm run release` only when publishing is intended.

The Rust crates `puth` and `puth-macros` are the private npm packages
`@puth/client-rust` and `@puth/client-rust-macros`, a fixed group with one version.
Version with `npm run version-packages`, not `changeset version` alone: it also
writes the versions into their Cargo.toml and Cargo.lock files. The tag of
`@puth/client-rust` publishes both crates to crates.io (`tag.yml`).

The Go modules `go.puth.io` (`workspaces/clients/go`) and `go.puth.io/laravel`
(`workspaces/clients/go/laravel`) are the private npm packages `@puth/client-go` and
`@puth/client-go-laravel`, also a fixed group. `version-packages` writes their version
into the `go.mod` of the integration, which requires the client at the same version, and
into the one of the example;
the `replace` next to it only counts inside this repository. The tag of
`@puth/client-go` pushes the tags that release both modules (`tag.yml`); the repository
`puth-io/go.puth.io` is the site that tells Go where they are. `dev/specs/go-client.md`
lists what is left before the first release.

The Java artifacts `io.puth:puth` (`workspaces/clients/java/client`) and `io.puth:puth-spring`
(`workspaces/clients/java/spring`) are the private npm packages `@puth/client-java` and
`@puth/client-java-spring`, a fixed group too. `version-packages` writes their version into
the parent pom, the poms of both modules, the one of the Spring example and the
dependency snippets of the readme and the documentation. The tag of `@puth/client-java`
publishes them to Maven Central (`tag.yml`), while the repository variable
`MAVEN_CENTRAL_PUBLISH` is true. A version there cannot be changed or removed;
`autoPublish` in the parent pom decides whether an upload waits to be published by hand.

## Client code generation

`@codegen` above a public `Context`/shim method exposes it to the generated PHP,
Java, TypeScript, Rust and Go clients; use explicit parameter and return types. After
changing one, run `node bin/codegen-clients.js` (with Node, not Bun), keep only the
intended diff, and never edit generated methods by hand.
