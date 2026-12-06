# Running tests with Compose

Run commands from the repository root. Docker Engine and Docker Compose are the
only host prerequisites for the full runner; Node, Chrome libraries, PHP, Composer,
Maven, and Cargo run in containers. npm builds and tests may also run directly on the host
when a compatible Node version and the required dependencies are available. For
example, run `npm -w puth run test -- test/utils/cy.test.ts`. Browser tests also
require a usable Chrome installation and its system libraries; use Compose when
these are unavailable instead of installing Chrome system libraries on the host.
On Linux, if your user/group IDs differ from 1000, export `LOCAL_UID`
and `LOCAL_GID` with the output of `id -u` and `id -g` before building.

## Full run

```sh
./docker/dev/test.sh
```

The script builds the development images, waits for Puth and Laravel, and runs
each active suite in order. It stops at the first failure and returns a nonzero
exit status. Services stay running for investigation or another focused run.

The `setup` service installs the root lockfile with `npm ci`, builds the published
packages, and downloads the Chrome version required by Puppeteer. The Laravel
entrypoint installs its Composer and frontend dependencies, builds its assets,
creates `.env` from `.env.example` if absent, and migrates SQLite. Compose supplies
the container URLs and database path, overriding host-specific `.env` values.
The source checkout and builds are bind-mounted, so source edits are visible
immediately. Node dependencies and npm/Maven caches use named volumes to keep
container dependencies separate from host installations. Laravel screenshots,
console logs, and page sources use shared named volumes to preserve existing
host artifacts and avoid permission conflicts; PHPUnit's cache is temporary.

This runs the active Node, docs, JS client and its example, PHP client, Java client, Spring Boot, Rust client, Laravel
Rust example, Go client, Laravel Go example, and Laravel suites. It does not reproduce CI's PHP/Laravel version matrix or Docker
release-image smoke tests.

## Individual suites

Prepare the environment once:

```sh
docker compose up --build --wait puth laravel
docker compose --profile test build
```

Then run any suite without restarting setup or its dependencies:

| Service | Suite | Command |
| --- | --- | --- |
| `node-test` | Puth unit and browser tests | `docker compose run --rm --no-deps node-test` |
| `docs-test` | Documentation tests | `docker compose run --rm --no-deps docs-test` |
| `js-test` | JS client: sessions, portal and the Vitest fixture | `docker compose run --rm --no-deps js-test` |
| `js-example-test` | Example of the JS client and its browser tests | `docker compose run --rm --no-deps js-example-test` |
| `php-test` | Standalone PHP client | `docker compose run --rm --no-deps php-test` |
| `java-test` | Java client and its Spring integration | `docker compose run --rm --no-deps java-test` |
| `rust-test` | Rust client | `docker compose run --rm --no-deps rust-test` |
| `rust-laravel-assets` | Builds the Inertia pages of the Laravel Rust example | `docker compose run --rm --no-deps rust-laravel-assets` |
| `rust-laravel-test` | Laravel Rust example and its browser tests | `docker compose run --rm --no-deps rust-laravel-test` |
| `go-test` | Go client | `docker compose run --rm --no-deps go-test` |
| `go-laravel-assets` | Builds the Inertia pages of the Laravel Go example | `docker compose run --rm --no-deps go-laravel-assets` |
| `go-laravel-test` | Laravel Go example and its browser tests | `docker compose run --rm --no-deps go-laravel-test` |
| `spring-test` | Spring Boot example and its portal tests | `docker compose run --rm --no-deps spring-test` |
| `laravel-test` | Laravel unit and browser tests | `docker compose run --rm --no-deps laravel-test` |

The Laravel Rust and Laravel Go examples serve Inertia pages from their
`public/build`, which Git ignores. Run `rust-laravel-assets` once before
`rust-laravel-test` and `go-laravel-assets` once before `go-laravel-test`, and again
after a change under the example's `resources/`.

The Go services run without the race detector, which needs cgo. On a host with Go and a
C compiler, run `go test ./... -race` in `workspaces/clients/go`.

Focused Node and Laravel examples:

```sh
docker compose run --rm --no-deps node-test npm -w puth run test -- test/utils/portal-detour-response.test.ts
docker compose run --rm --no-deps laravel-test php artisan test --without-tty --cache-directory=/tmp/phpunit-cache --filter=PortalTest
docker compose run --rm --no-deps java-test mvn --batch-mode --no-transfer-progress -Dtest=InteractsWithElementsTest -Dsurefire.failIfNoSpecifiedTests=false test
```

The Node suite creates its own local and HTTP servers, including ephemeral fixture
origins. The JS client and its example, Java, Spring Boot, Rust, Go and Laravel connect to
`http://puth:7345`. The JS suites use the built `@puth/client`, so rebuild it with
`npm -w @puth/client run build` after changing its source. The Spring
Boot example installs the Java artifacts from the checkout into the shared Maven
cache before it runs, so it always tests the current client. Its portal tests run
every browser scenario twice, answered by MockMvc and by a server on a random
port. The standalone PHP test
case currently hardcodes `127.0.0.1:7345`, so `php-test` shares Puth's network
namespace.

GUI tests in `workspaces/puth/test/gui` drive the built GUI with Puth itself, so
rebuild it with `npm -w @puth/gui run build` after changing GUI source. `setup`
does this whenever the Compose environment starts.

## Browser fixtures

A test that only interacts with a page sets its own small HTML with `setContent`.
The local origins in `dev/fixtures` are for what needs real HTTP: URLs,
navigation, redirects, slow responses, cookies and a second origin. The
`fixtures` service starts with `puth` and serves a minimal page on each origin,
plus helper routes such as `/redirect`, `/cookies/set` and `/slow`, described in
`dev/fixtures/server.mjs`. `setContent` keeps the URL, so a test can visit a
fixture page first and then set its own content on that origin. Tests that can
only open pages by URL, like MCP sessions, pass their HTML to `/html?body=`.
Keep fixture pages plain, without stylesheets, scripts or other assets.

| Variable | Compose | Direct runs |
| --- | --- | --- |
| `PUTH_FIXTURE_URL` | `http://fixtures:8081` | `http://127.0.0.1:8081` |
| `PUTH_FIXTURE_ALT_URL` | `http://fixtures-alt:8082` | `http://localhost:8082` |

These URLs are resolved by the browser, so they must be reachable from wherever
Puth runs Chrome. The origins use different hostnames because cookies are not
isolated by port. For direct PHP, Laravel, or Java runs, start them with
`node dev/fixtures/server.mjs`. The Node suite starts its own origins unless both
variables are set. `test/fixtures.test.ts` fails if a suite references the public
Puth websites.

## MCP drafts

`./docker/dev/test-mcp-drafts.sh` drives a workflow through the MCP server, writes
the exported PHP and Laravel drafts into the real test suites, runs them, and
checks that copies with a wrong assertion fail. The files are removed afterwards.
`./docker/dev/test-mcp-handoff.sh` runs a Laravel test that hands its browser to the
MCP server, and checks that a request of the agent ran inside the test. The full
runner includes both.

## Benchmarks

`dev/benchmarks/recording.ts` reports memory, recording size, and command latency
for a long run and for concurrent contexts, using the local fixtures. To compare
a change, measure both versions in the same environment, because the numbers vary
between machines:

```sh
docker compose run --rm --no-deps node-test npm -w puth run benchmark
mkdir .benchmark-base && git archive master workspaces/puth/src | tar -x -C .benchmark-base
# The copy resolves Puth's dependencies from the workspace's node_modules.
ln -s ../../../workspaces/puth/node_modules .benchmark-base/workspaces/puth/node_modules
docker compose run --rm --no-deps node-test npm -w puth run benchmark -- --src ../../.benchmark-base/workspaces/puth/src
rm -r .benchmark-base
```

## Failures and cleanup

```sh
docker compose logs --tail=100 setup puth laravel
docker compose ps --all
docker compose config --quiet
docker compose down
```

Copy Laravel browser artifacts out of the running service when needed:

```sh
docker compose cp laravel:/workspace/workspaces/clients/php/workspaces/laravel/tests/Browser/console /tmp/puth-console
docker compose cp laravel:/workspace/workspaces/clients/php/workspaces/laravel/tests/Browser/screenshots /tmp/puth-screenshots
docker compose cp laravel:/workspace/workspaces/clients/php/workspaces/laravel/tests/Browser/source /tmp/puth-source
```

Image builds and dependency installation need access to the configured Docker,
Debian, npm, Composer, Maven, and Chrome-download hosts. If sandbox network
policies block a required host, allow that host before rerunning. Treat missing page
elements and certificate errors as possible environment failures first; do not
disable TLS checks or skip tests to obtain a green run.

For a fresh dependency install after lockfile changes, stop the services and run
setup again through the normal startup command. `docker compose down` preserves
the checkout and Maven cache; avoid `down --volumes` unless deleting caches is
intentional. Do not delete or overwrite unrelated existing test artifacts to
work around permission errors.
