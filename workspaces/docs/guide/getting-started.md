---
sdks: [spring, java, js, rust, laravel-rust, go, laravel-go]
---

# Getting started

::: warning Development and CI only
Puth exposes remote browser objects through its API. Keep the server restricted to your development environment or CI network; do not expose it to the internet.
:::

Run a Puth server, open its GUI, then connect your test client. For an overview of how these pieces fit together, see [What is Puth?](./what-is-puth).

<div class="steps">

## Start the server

Choose npm or Docker to run Puth.

### npm

Use Node.js 24 or newer:

```sh
npm install --global puth
puth start
```

On startup, Puth downloads and caches the required Chrome installation if needed. Follow the prompt to choose its location.

Without a terminal to answer the prompt, as in a container or in CI, `puth start` stops with an error instead. Install Chrome beforehand with `puth browser install home` or `puth browser install cwd`.

Puth checks `~/.cache/puth` and `.cache/puppeteer` relative to the server's working directory. Using the home directory cache avoids downloading separate copies for each project.

### Docker

```sh
docker run -it --rm -p 127.0.0.1:7345:7345 ghcr.io/puth-io/puth
```

`latest` follows the newest release. To keep CI reproducible, pin a version from the [package page](https://github.com/puth-io/puth/pkgs/container/puth), for example `ghcr.io/puth-io/puth:0.9.0`.

When a browser running in Docker needs to reach an application on your host, use `host.docker.internal`. On Linux, add `--add-host=host.docker.internal:host-gateway` to the Docker command.

### Docker Compose

The OCI image includes Chrome and can also run with Podman. To start it alongside your development services:

```yaml
services:
  puth:
    image: ghcr.io/puth-io/puth
    ports:
      - '127.0.0.1:7345:7345'
    volumes:
      - ./puth/snapshots:/puth/storage/snapshots
```

The volume preserves snapshots from the container so you can keep them as [CI artifacts](./ci-cd). Configure your client with the server address it can reach: `http://127.0.0.1:7345` from your host, or `http://puth:7345` from another service on the same Compose network.

## Open the GUI

Visit `http://localhost:7345` while the server is running. The GUI shows browser activity and can open exported snapshot files by drag and drop.

![The Puth GUI with a failed test: its steps on the left, the page at the failing step on the right](/assets/image/puth-welcome.png)

Each test lists its steps, split into the pages they ran on. Hover a step to see the page at that moment, click it to keep it, and switch between the page before and after it. Console output and requests sit collapsed under the step that caused them, and a failed test starts with a summary that leads to the failing step.

## Connect a client

<SdkContent sdk="laravel">

Follow [Laravel setup](./laravel) to install `puth/php`, configure the server address and run your first `$this->browse()` test.

</SdkContent>

<SdkContent sdk="spring">

Follow [Spring Boot integration](./spring-boot) to install `io.puth:puth-spring`, put `@PuthTest` on a `@SpringBootTest` and run your first test with `mvn test`.

</SdkContent>

<SdkContent sdk="php">

The standalone PHP client is in development. Its current assertion metadata handling expects a bound Laravel test case, so this standalone example checks a returned value with ordinary PHP. Generated assertion methods are listed in the reference, but are not yet safe to use without that binding.

Install the standalone client in your PHP project:

```sh
composer require --dev puth/php
```

Create a context, then a Browser shim. Use absolute application URLs with the standalone client:

```php
require 'vendor/autoload.php';

$context = \Puth\Context::create('http://127.0.0.1:7345');
try {
    $browser = $context->createBrowserShim();
    $browser->visit('https://playground.puth.dev');
    if (!str_contains($browser->text('body'), 'Puth')) {
        throw new \RuntimeException('Expected Puth on the page.');
    }
} finally {
    $context->destroy(['immediately' => true]);
}
```

`$context->destroy()` releases the context and its browsers. Standalone clients manage their own lifecycle; there is no Laravel test case to clean up automatically.

</SdkContent>

<SdkContent sdk="java">

Add `io.puth:puth` from Maven Central to your test dependencies, as described in [Install the client](./java#install-the-client). It needs Java 17 or newer.

`PuthExtension` is an extension for JUnit Jupiter. Every `Browser` parameter of a test is a browser of its own, closed when the test ends. Calls return the browser, so they chain, and assertions throw when they fail:

```java
import io.puth.client.junit.PuthExtension;
import io.puth.client.remote.Browser;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

@ExtendWith(PuthExtension.class)
class ExampleTest {
    @Test
    void shows_puth(Browser browser) {
        browser.visit("https://playground.puth.dev").assertSee("Puth");
    }
}
```

Run it with `mvn test`. Tests connect to `http://127.0.0.1:7345`; set `PUTH_INSTANCE_URL` to use another instance. [Java client](./java) describes browsers, options, failures and how a test answers the requests of its browser. For a Spring Boot application, use the [Spring Boot integration](./spring-boot).

</SdkContent>

<SdkContent sdk="js">

Install the client in your project. It needs Node 22 or newer:

```sh
npm install --save-dev @puth/client
```

`test` of `@puth/client/vitest` is the `test` of Vitest with a `browser` that is started for the test and closed when it ends. Every call returns a promise, and assertions reject when they fail. Calls that return the browser can be chained under one `await`: they run one after another and stop at the first failure:

```ts
import {test} from '@puth/client/vitest';

test('shows Puth', async ({browser}) => {
    await browser.visit('https://playground.puth.dev').assertSee('Puth');
});
```

Run it with `npx vitest run`. Tests connect to `http://127.0.0.1:7345`; set `PUTH_INSTANCE_URL` to use another instance. [JS client](./js) describes browsers, options, failures, how a test answers the requests of its browser and how [other test runners](./js#other-test-runners) use the client.

</SdkContent>

<SdkContent sdk="laravel-rust">

Follow [Laravel Rust integration](./laravel-rust) to add the `puth` crate with its `laravel` feature and run your first `#[puth::test]` that takes your `Application`.

</SdkContent>

<SdkContent sdk="laravel-go">

Follow [Laravel Go integration](./laravel-go) to add the `go.puth.io/laravel` module and run your first test with `puthlaravel.NewBrowser(t, client)`.

</SdkContent>

<SdkContent sdk="rust">

Add the crate to the dev-dependencies of your project. It needs Rust 1.85 or newer:

```sh
cargo add --dev puth
```

`#[puth::test]` replaces `#[test]` on an `async fn`. Every `Browser` argument is a browser of its own, closed when the test returned or panicked. Calls build a chain that runs once it is awaited, and awaiting panics when a step fails:

```rust
use puth::Browser;

#[puth::test]
async fn shows_puth(browser: Browser) {
    browser.visit("https://playground.puth.dev").assert_see("Puth").await;
}
```

Run it with `cargo test`. Tests connect to `http://127.0.0.1:7345`; set `PUTH_INSTANCE_URL` to use another instance. [Rust client](./rust) describes browsers, chains and how the method names differ from the other clients.

</SdkContent>

<SdkContent sdk="go">

Add the module to your project. It needs Go 1.25 or newer:

```sh
go get go.puth.io
```

`puth.NewBrowser(t)` starts a browser for the test and closes it when the test ends. Every call runs when it is called, and a step that fails ends the test with `t.Fatal`:

```go
package example_test

import (
	"testing"

	puth "go.puth.io"
)

func TestShowsPuth(t *testing.T) {
	puth.NewBrowser(t).Visit("https://playground.puth.dev").AssertSee("Puth")
}
```

Run it with `go test ./...`. Tests connect to `http://127.0.0.1:7345`; set `PUTH_INSTANCE_URL` to use another instance. [Go client](./go) describes browsers, options and how the method names differ from the other clients.

</SdkContent>

</div>

## Learn the Browser API

Once your first test runs, explore:

- [Browser basics](./browser-basics) for navigation, frames and page data.
- [Selectors and resolvers](./selectors-and-resolvers) for stable element lookup.
- [Interacting with elements](./interacting-with-elements) for forms and mouse input.
- [Waiting and sync](./waiting-and-sync) for asynchronous page changes.
- [Assertions](./assertions) for checking test results.

Moving existing Laravel tests? See [migrating from Dusk](./migration-from-dusk). For individual methods, use the [Browser](/api/browser) and [Context](/api/context) references.
