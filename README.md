# Puth

[Puth](https://puth.io) is a nice browser testing tool with focus on stability, performance and extensive
feedback. Laravel and PHP are the main clients, with Java, TypeScript and Rust available. See the [client support matrix](workspaces/docs/guide/client-support.md).

Features:

- Native PHP & Laravel clients
- Replaying your tests
- Realtime web GUI
- MCP server for exploring applications and drafting tests with agents
- See for yourself in the Screenshot. What you see can be automatically exported in your CI/CD if a test fails for example. Simply drag and drop the snapshot file into your locally running GUI

![A snapshot of a failed test opened in the Puth GUI, with the failing step selected](workspaces/docs/public/assets/image/puth-replay.png)

Known problems:
- The preview in the GUI is slightly delayed, the actual delay depends on what function is called and on system performance. The slower the system, the bigger the potential delay. The problem being that the browser always renders after the DOM changes but Puth finishes the call when the DOM actions are done, not when the result of the actions are rendered.

## Important

Puth is a browser testing tool designed for development and CI/CD pipelines. Do **not** expose Puth to the internet, only run Puth with the least access needed. It comes with CORS out of the box but disabled in the Docker Image. The security risk with Puth has nothing to do with Puppeteer/Chrome but with Puth allowing calling **any** function and setting/getting any value that exists on remote objects (basically every object in a Puth Context that can be accessed via the API). Although this disclaimer might sound scary, this is true for any applications that exposes a web api locally on your system.

## Usage

You can run Puth either via docker image or via npm package (node >v24 and bun >1.2.19). Choose what fits best for your project/workflow.

### Docker

The image is published to the [GitHub Container Registry](https://github.com/puth-io/puth/pkgs/container/puth). **Keep in mind** if you run Puth in a Docker
container you can access the hosts network via `host.docker.internal` (for linux add `--add-host=host.docker.internal:host-gateway`).

```bash
docker run -it --rm -p 127.0.0.1:7345:7345 ghcr.io/puth-io/puth
```

### npm

Install the `puth` npm package globally. On startup, it automatically downloads and caches the needed chrome installation either in your home directory or in the current working directory (don't worry it will prompt you so you can choose).

```bash
npm install --global puth
puth start
```

## Clients

### Laravel

Puth has a Laravel integration package. You can find more information in the [documentation](https://puth.io/docs/0_x/integrations/laravel).

### PHP

Puth has a client package for PHP. Currently undocumented.

### TypeScript

`@puth/client` has generated, typed classes:

```ts
import { Context } from '@puth/client';

const context = await Context.create('http://127.0.0.1:7345');
const browser = await context.createBrowserShim();
await browser.visit('http://localhost:8000');
await browser.assertSee('Welcome');
await context.destroy();
```

### Rust

The [`puth` crate](https://crates.io/crates/puth) runs browser tests with `cargo test`. Its `laravel` feature tests a
[Laravel Rust](https://laravel.com/rust) application that answers the browser inside the test. See the
[Rust client](workspaces/docs/guide/rust.md) and [Laravel Rust integration](workspaces/docs/guide/laravel-rust.md) guides.

```rust
use puth::Browser;

#[puth::test]
async fn the_page_loads(browser: Browser) {
    browser.visit("http://localhost:8000").assert_see("Welcome").await;
}
```

### Go

The `go.puth.io` module runs browser tests with `go test`. `go.puth.io/laravel` tests a
[Laravel Go](https://laravel.com/go) application that answers the browser inside the test. See the
[Go client](workspaces/docs/guide/go.md) and [Laravel Go integration](workspaces/docs/guide/laravel-go.md) guides.

```go
func TestThePageLoads(t *testing.T) {
	puth.NewBrowser(t).Visit("http://localhost:8000").AssertSee("Welcome")
}
```

## Agents

`@puth/mcp` gives Claude Code, Codex and other MCP clients isolated browser sessions for exploring applications, validating behavior, and drafting PHP and Laravel tests. See the [MCP guide](workspaces/docs/guide/mcp.md).

## Documentation development

The VitePress site lives in [`workspaces/docs`](workspaces/docs). Run `npm run docs:dev` to start it, `npm run docs:build` to build static files, and `npm run docs:preview` to preview the build.
