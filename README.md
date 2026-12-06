# Puth

[Puth](https://puth.io) is a browser testing framework built on Puppeteer. Write tests in the language of your
application, watch them run in a realtime GUI, and replay a failed test from CI on your own machine.

- Native clients for Rust, Go, PHP, Java and TypeScript, generated from the server source
- Framework integrations for Laravel, Laravel Rust, Laravel Go and Spring Boot
- Dusk-style API for Laravel, see [migrating from Dusk](workspaces/docs/guide/migration-from-dusk.md)
- [Portal](workspaces/docs/guide/portal.md): the test answers the requests of its browser, so it needs no running
  application server
- Snapshots record the page, commands, console output and requests of a test. Drag a `.puth` file from CI into your
  local GUI to replay it
- Assertions retry, actions wait for their target, calls pause while pages load
- [MCP server](workspaces/docs/guide/mcp.md) for exploring applications and drafting tests with agents

![A snapshot of a failed test opened in the Puth GUI, with the failing step selected](workspaces/docs/public/assets/image/puth-replay.png)

The documentation is at [puth.io](https://puth.io/guide/getting-started).

## Security

Puth is made for development and CI. Its API can call any function on the objects of a browser context, so do
**not** expose it to the internet, and run it with the least access needed. The server checks CORS origins by
default; the Docker image disables that check.

## Server

Run the server with Docker or npm, then open the GUI at `http://localhost:7345`.

```bash
docker run -it --rm -p 127.0.0.1:7345:7345 ghcr.io/puth-io/puth
```

The [image](https://github.com/puth-io/puth/pkgs/container/puth) includes Chrome. To reach an application on your
host, use `host.docker.internal` (on Linux add `--add-host=host.docker.internal:host-gateway`).

```bash
npm install --global puth
puth start
```

The npm package needs Node.js 24 or newer and downloads Chrome on first start.

## Clients

| Language | Client | Install | Status | Guide |
| --- | --- | --- | --- | --- |
| Rust | Laravel Rust | `cargo add --dev puth --features laravel` | Beta | [Laravel Rust integration](workspaces/docs/guide/laravel-rust.md) |
| Rust | Plain | `cargo add --dev puth` | Beta | [Rust client](workspaces/docs/guide/rust.md) |
| Go | Laravel Go | `go get go.puth.io/laravel` | Beta, not released yet | [Laravel Go integration](workspaces/docs/guide/laravel-go.md) |
| Go | Plain | `go get go.puth.io` | Beta, not released yet | [Go client](workspaces/docs/guide/go.md) |
| PHP | Laravel | `composer require --dev puth/php` | Primary | [Laravel](workspaces/docs/guide/laravel.md) |
| PHP | Plain | `composer require --dev puth/php` | Supported | [Getting started](workspaces/docs/guide/getting-started.md#connect-a-client) |
| Java | Spring Boot | `io.puth.client:client`, built from this repository | Beta | [Spring Boot integration](workspaces/docs/guide/spring-boot.md) |
| Java | Plain | `io.puth.client:client`, built from this repository | Beta | [Getting started](workspaces/docs/guide/getting-started.md#connect-a-client) |
| TypeScript | Plain | `npm install --save-dev @puth/client` | Beta | [Getting started](workspaces/docs/guide/getting-started.md#connect-a-client) |

The [client support matrix](workspaces/docs/guide/client-support.md) lists what each client supports and how it is
tested. A login test in Rust:

```rust
#[puth::test]
async fn user_can_log_in(browser: Browser) {
    browser
        .visit("https://app.test/login")
        .type_("email", "ada@example.com")
        .type_("password", "secret")
        .press("Log in")
        .assert_path_is("/dashboard")
        .assert_see("Welcome back, Ada")
        .await;
}
```

in Go:

```go
func TestUserCanLogIn(t *testing.T) {
	puth.NewBrowser(t).
		Visit("https://app.test/login").
		Type("email", "ada@example.com").
		Type("password", "secret").
		Press("Log in").
		AssertPathIs("/dashboard").
		AssertSee("Welcome back, Ada")
}
```

and in Laravel:

```php
public function test_user_can_log_in(): void
{
    $this->browse(function (Browser $browser) {
        $browser->visit('/login')
            ->type('email', 'ada@example.com')
            ->type('password', 'secret')
            ->press('Log in')
            ->assertPathIs('/dashboard')
            ->assertSee('Welcome back, Ada');
    });
}
```

## Agents

`@puth/mcp` gives Claude Code, Codex and other MCP clients isolated browser sessions for exploring applications,
validating behavior, and drafting PHP and Laravel tests. See the [MCP guide](workspaces/docs/guide/mcp.md).

## Development

This is an npm workspaces monorepo: the server in `workspaces/puth`, the GUI in `workspaces/gui`, the clients in
`workspaces/clients`. `npm run dev` starts the server and the GUI, `./docker/dev/test.sh` runs all test suites in
Docker Compose; see [dev/TESTING.md](dev/TESTING.md).

The documentation is a VitePress site in [`workspaces/docs`](workspaces/docs): `npm run docs:dev` starts it,
`npm run docs:build` builds it and `npm run docs:preview` previews the build.

## License

The server, GUI and MCP server are licensed under FSL-1.1-MIT, the clients under MIT. See [LICENCE.md](LICENCE.md) and the `LICENSE` file of each client.
