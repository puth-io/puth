# Puth

[Puth](https://puth.io) is a browser testing framework built on Puppeteer. Write tests in the language of your
application, watch them run in a realtime GUI, and replay a failed test from CI on your own machine.

This package is the server: it runs Chrome and serves the GUI. Your tests talk to it through a client.

- Native clients for Rust, Go, PHP, Java and TypeScript, generated from the server source
- Framework integrations for Laravel, Laravel Rust, Laravel Go and Spring Boot
- Dusk-style API for Laravel, see [migrating from Dusk](https://puth.io/guide/migration-from-dusk)
- [Portal](https://puth.io/guide/portal): the test answers the requests of its browser, so it needs no running
  application server
- Snapshots record the page, commands, console output and requests of a test. Drag a `.puth` file from CI into your
  local GUI to replay it
- Assertions retry, actions wait for their target, calls pause while pages load
- [MCP server](https://puth.io/guide/mcp) for exploring applications and drafting tests with agents

![A snapshot of a failed test opened in the Puth GUI, with the failing step selected](https://puth.io/assets/image/puth-replay.png)

The documentation is at [puth.io](https://puth.io/guide/getting-started).

## Security

Puth is made for development and CI. Its API can call any function on the objects of a browser context, so do
**not** expose it to the internet, and run it with the least access needed. The server checks CORS origins by
default; the Docker image disables that check.

## Usage

```bash
npm install --global puth
puth start
```

Then open the GUI at `http://localhost:7345`. The package needs Node.js 24 or newer. On first start it downloads
Chrome and asks whether to cache it in your home directory or in the current working directory.

Puth is also available as a Docker image that includes Chrome,
[`ghcr.io/puth-io/puth`](https://github.com/puth-io/puth/pkgs/container/puth):

```bash
docker run -it --rm -p 127.0.0.1:7345:7345 ghcr.io/puth-io/puth
```

## Clients

| Language | Client | Install | Status | Guide |
| --- | --- | --- | --- | --- |
| Rust | Laravel Rust | `cargo add --dev puth --features laravel` | Beta | [Laravel Rust integration](https://puth.io/guide/laravel-rust) |
| Rust | Plain | `cargo add --dev puth` | Beta | [Rust client](https://puth.io/guide/rust) |
| Go | Laravel Go | `go get go.puth.io/laravel` | Beta | [Laravel Go integration](https://puth.io/guide/laravel-go) |
| Go | Plain | `go get go.puth.io` | Beta | [Go client](https://puth.io/guide/go) |
| PHP | Laravel | `composer require --dev puth/php` | Primary | [Laravel](https://puth.io/guide/laravel) |
| PHP | Plain | `composer require --dev puth/php` | Supported | [Getting started](https://puth.io/guide/getting-started?sdk=php#connect-a-client) |
| Java | Spring Boot | `io.puth.client:client`, built from the repository | Beta | [Spring Boot integration](https://puth.io/guide/spring-boot) |
| Java | Plain | `io.puth.client:client`, built from the repository | Beta | [Getting started](https://puth.io/guide/getting-started?sdk=java#connect-a-client) |
| TypeScript | Plain | `npm install --save-dev @puth/client` | Beta | [Getting started](https://puth.io/guide/getting-started?sdk=js#connect-a-client) |

The [client support matrix](https://puth.io/guide/client-support) lists what each client supports and how it is
tested.

## License

FSL-1.1-MIT, see [LICENSE](https://github.com/puth-io/puth/blob/master/workspaces/puth/LICENSE).
