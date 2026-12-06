# Puth Java client

Browser tests for Java with [Puth](https://puth.io). The tests drive a real Chrome through a Puth instance, and every
test is recorded with its commands, snapshots and network requests for the Puth GUI.

```java
@ExtendWith(PuthExtension.class)
class HomePageTest {
    @Test
    void the_page_loads(Browser browser) {
        browser.visit("https://example.com").assertSee("Example Domain");
    }
}
```

There are two artifacts:

- [`io.puth:puth`](client) is the client, with an extension for JUnit. It needs Java 17 and depends on Jackson only.
- [`io.puth:puth-spring`](spring) lets a Spring Boot application answer the browsers of its tests, with `@PuthTest`.

## Installation

The artifacts are not on Maven Central yet. Install them into your local Maven repository from a checkout of this
repository:

```bash
mvn -f workspaces/clients/java/pom.xml install -DskipTests
```

```xml
<dependency>
    <groupId>io.puth</groupId>
    <artifactId>puth</artifactId>
    <version>0.4.0</version>
    <scope>test</scope>
</dependency>
```

The tests need a running Puth instance. Start one with Docker or npm:

```bash
docker run -it --rm -p 127.0.0.1:7345:7345 ghcr.io/puth-io/puth
```

```bash
npm install --global puth
puth start
```

Tests connect to `http://127.0.0.1:7345`. Set `PUTH_INSTANCE_URL` to use another instance.

## Writing tests

With `PuthExtension`, every `Browser` parameter of a test is a browser of its own, started for the test and closed when
it ends. The test is named and grouped by its class on the instance, and a test that failed is marked as failed there. A
`Session` parameter starts further browsers, which take options:

```java
@ExtendWith(PuthExtension.class)
class VisitorsTest {
    @Test
    void two_visitors(Browser first, Session session) {
        Browser phone = session.browser(new BrowserOptions().viewport(390, 844).timeout(2000));

        first.visit("https://example.com").assertTitle("Example Domain");
        phone.visit("https://example.com/missing").assertDontSee("Example Domain");
    }
}
```

Browsers default to a viewport of 1280x720. Timeouts are in milliseconds. To set options for every test of a class,
register the extension on a field instead:

```java
@RegisterExtension
PuthExtension puth = PuthExtension.create().viewport(1440, 900).timeout(1000);
```

A method returns the browser, so calls chain, and each one runs when it is called. A method with optional parameters has
an overload for each of them.

### Failures

An assertion that does not hold throws JUnit's `AssertionFailedError`, with what was expected and found where the
instance sent it. A call that the instance could not run throws a `PuthException`. The message of both starts with the
call: `assertSee("Welcome", false) failed: …`.

JUnit does not count assertions, so the extension publishes the number of assertions that passed as the report entry
`puth.assertions` of the test.

## Answering requests from the test

The portal answers the requests of the browser from the test process, so an application needs no server and shares its
state with the test. It takes the URL of the application and a `PortalHandler`:

```java
@RegisterExtension
PuthExtension puth = PuthExtension.create()
        .portal("http://app.test", request -> PortalResponse.html("You asked for " + request.path()));

@Test
void hello(Browser browser) {
    browser.visit("/hello").assertSee("You asked for /hello");
}
```

A handler runs on the thread of the test, while the test is inside a call on its browser. The test and its handlers
never run at once, and what is bound to the thread, like a transaction, is the same for both. An exception of a handler
is thrown by the call that it answered. `concurrent()` answers every request on a thread of its own instead, for a page
that has to be answered while the test does something else.

`PortalHandler.forward(uri)` sends the requests to a server that the test started. `request.browserId()` names the
browser that sent a request, which is the `getId()` of the `Browser`.

## Spring Boot

`@PuthTest` of `io.puth:puth-spring` goes on a `@SpringBootTest`. The browser is answered by the MockMvc of the test, or
by the server that the test started on a random port:

```java
@SpringBootTest
@AutoConfigureMockMvc
@PuthTest
class HomePageTest {
    @Test
    void shows_the_home_page(Browser browser) {
        browser.visit("/").assertSee("Welcome");
    }
}
```

The [example application](workspaces/spring) has tests for links, forms and script requests, and tests that call every
method of the browser.

## Other test frameworks

The extension is built on a session, which any framework can use:

```java
Session session = Session.start(new SessionOptions().name("the page loads"));
try {
    session.browser().visit("https://example.com").assertSee("Example Domain");
    session.end(false);
} catch (Throwable failure) {
    // Marks the test as failed on the instance before it ends the session.
    session.end(true);
    throw failure;
}
```

A `Session` is also `AutoCloseable`; `close()` ends it as a test that did not fail.

## Development

`client/src/main/java/io/puth/client/remote` is written by `node bin/codegen-clients.js` from the server source; don't
edit it by hand. The tests need a Puth instance:

```bash
mvn -f workspaces/clients/java/pom.xml test
```

## License

MIT
