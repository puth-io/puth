---
title: Java client
description: Write browser tests in Java with io.puth:puth and its JUnit extension.
---

# Java client

::: warning Beta
The Java client is tested in CI, but its API may still change.
:::

The `io.puth:puth` artifact drives a browser from a JUnit test. Its `Browser` methods are generated from the server source, like those of the other clients. With `PuthExtension`, every `Browser` parameter of a test is a browser that ends with its test, and `Session` does the same for [other test frameworks](#other-test-frameworks). The artifact depends on Jackson only. For a Spring Boot application, see the [Spring Boot integration](./spring-boot).

<div class="steps">

## Install the client

The artifacts are not on Maven Central yet. Install them into your local Maven repository from a checkout of the Puth repository:

```sh
mvn -f workspaces/clients/java/pom.xml install -DskipTests
```

Then add the client to the test dependencies of your project:

```xml
<dependency>
    <groupId>io.puth</groupId>
    <artifactId>puth</artifactId>
    <version>0.3.1</version>
    <scope>test</scope>
</dependency>
```

The client needs Java 17 or newer. The extension is one for JUnit Jupiter, which your project brings itself.

## Start the server

Run a Puth server as described in [Getting started](./getting-started#start-the-server). Tests connect to `http://127.0.0.1:7345`; set `PUTH_INSTANCE_URL` to use another instance.

## Write a test

```java
import io.puth.client.junit.PuthExtension;
import io.puth.client.remote.Browser;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

@ExtendWith(PuthExtension.class)
class HomePageTest {
    @Test
    void the_page_loads(Browser browser) {
        browser.visit("https://playground.puth.dev").assertSee("Puth");
    }
}
```

## Run your tests

```sh
mvn test
```

Open the Puth GUI to follow each test while it runs. Tests are listed by the name of their method, or by their `@DisplayName`, and grouped by their class.

</div>

## Browsers

With `PuthExtension`, every `Browser` parameter of a test is a browser of its own, started for the test and closed when it ends. A test that failed is marked as failed on the instance. Every browser has a session of its own in Chrome:

```java
@Test
void two_visitors(Browser first, Browser second) {
    first.visit("https://example.com").assertTitle("Example Domain");
    second.visit("https://example.com/missing").assertDontSee("Example Domain");
}
```

All browsers of a test belong to one context on the instance, so the GUI shows them as one test. A test without a parameter of Puth never reaches the instance.

Test methods can declare these parameters:

| Parameter | Value |
| --- | --- |
| `Browser` | A new browser of the test. |
| `Session` | The session of the test, which starts further browsers with options. |
| `Context` | The [Context](/api/context) of the test, for what a browser does not have, like `context.handoff(browser)`. |

A browser that the `Session` starts takes options:

```java
@Test
void on_a_phone(Session session) {
    Browser phone = session.browser(new BrowserOptions().viewport(390, 844).timeout(2000));
}
```

| Option of `BrowserOptions` | Default | Sets |
| --- | --- | --- |
| `viewport(width, height)` | 1280x720 | The size of the page in pixels. |
| `headless(boolean)` | `true` | Whether the browser runs without a window. |
| `timeout(milliseconds)` | 3000 | How long a call waits for what it needs, like an element or a text. |
| `timeoutMultiplier(factor)` | 1 | What a timeout passed to a call is multiplied with; 1000 makes those timeouts seconds. |
| `resolverPrefix(selector)` | `body` | The selector that every [resolved selector](./selectors-and-resolvers) is searched in. |
| `fitOnFailure(boolean)` | `true` | Whether the window grows to the page before the screenshot of a failed test. |
| `actionability(boolean)` | `true` | Whether [actions wait](./waiting-and-sync#automatic-waiting) until their element can be used. |
| `portal(handler)` | | The [handler](#several-browsers) that answers this browser instead of the one of the test. |
| `launch(key, value)` | | A launch option of the browser, as Puppeteer names it. |
| `shim(key, value)` | | An option of the returned `Browser`, as the server names it. |

### Options for every browser of a test

To set options for every test of a class, register the extension on a field instead of with `@ExtendWith`:

```java
@RegisterExtension
PuthExtension puth = PuthExtension.create().viewport(1440, 900).timeout(5000);
```

| Option of `PuthExtension` | Default | Sets |
| --- | --- | --- |
| `viewport(width, height)` | 1280x720 | The size of the page of every browser. |
| `timeout(milliseconds)` | 3000 | How long a call of every browser waits for what it needs. |
| `browser(options)` | | The `BrowserOptions` that every browser starts with. |
| `instance(url)` | `PUTH_INSTANCE_URL` | The Puth instance of the tests. |
| `snapshot(boolean)` | `true` | Whether the instance [records](#recording) the tests. |
| `portal(url, handler)` | | The application that [answers the browsers](#answer-requests-from-the-test) of a test. |
| `concurrent()` | | Answers the requests of the portal [beside the test](#beside-the-test). |
| `context(key, value)` | | A further [context option](/api/context), as the server names it, like `frames`. |

`browser(options)` adds to what was set before it, and an option that is set twice keeps its last value.

## Method names

Methods are named like those of the other clients. A method returns the browser, so calls chain, and each one runs when it is called:

```java
browser
    .visit("https://app.test/login")
    .type("email", "ada@example.com")
    .type("password", "secret")
    .press("Log in")
    .assertPathIs("/dashboard");

String heading = browser.text("h1");
```

## Optional parameters

A method with optional parameters has an overload for each of them:

```java
browser.waitFor(".result");
browser.waitFor(".result", 10_000);

browser.assertSee("welcome");
browser.assertSee("welcome", true); // ignores case
```

Signatures in this documentation mark optional parameters with `?`. A timeout or a selector that should keep its default is `null`, options and objects are maps, and arrays are `Object[]`:

```java
browser.waitForText("welcome", null, true);
browser.click("#save", Map.of("force", true));
browser.setCookie(new Object[]{Map.of("name", "theme", "value", "dark", "url", "https://app.test")});
```

## Failures

An assertion that does not hold throws JUnit's `org.opentest4j.AssertionFailedError`, with what was expected and found where the instance sent it. A call that the instance could not run, for example because an element was not found, throws an `io.puth.client.PuthException`. The message of both starts with the call: `assertSee("Welcome", false) failed: …`. The steps of a chain after the one that failed don't run.

Catch them for steps that may fail:

```java
boolean banner = true;
try {
    browser.waitFor(".cookie-banner", 500);
} catch (AssertionFailedError missing) {
    banner = false;
}
```

A `PuthException` has the call as `getStep()` and the code of the instance for what went wrong as `getCode()`, if it has one:

```java
try {
    browser.click("#save");
} catch (PuthException failed) {
    System.out.println(failed.getStep() + ": " + failed.getCode());
}
```

JUnit does not count assertions, so the extension publishes the number of assertions that passed as the report entry `puth.assertions` of the test, which IDEs and JUnit's reporting show. `context.getAssertionCount()` returns it.

## Recording

The GUI and [snapshots](./ci-cd) show what a context recorded: its commands, the DOM of its pages, console output and requests. The Java client turns recording on for every test. `snapshot(false)` turns it off, unless the server runs in debug mode, which records everything.

## Answer requests from the test

[Portal](./portal) lets the test process answer the requests of the browser, so an application needs no server of its own and shares its state with the test. `portal` takes the URL of the application and a `PortalHandler`, which turns a `PortalRequest` into a `PortalResponse`:

```java
import io.puth.client.junit.PuthExtension;
import io.puth.client.portal.PortalResponse;
import io.puth.client.remote.Browser;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;

class ApplicationTest {
    @RegisterExtension
    PuthExtension puth = PuthExtension.create()
            .portal("http://app.test", request -> PortalResponse.html("You asked for " + request.path()));

    @Test
    void the_application_answers(Browser browser) {
        browser.visit("/hello").assertSee("You asked for /hello");
    }
}
```

Paths like `/hello` are resolved against the URL of the portal. Requests to other URLs load normally. The handler answers each request with one whole response; see the [limits of portal](./portal#limits). The instance needs the `portal-socket` and `portal-browser-id` capabilities, which a current server has.

A `PortalRequest` has `method()`, `url()`, `path()`, `query()`, `headers()`, `header(name)`, `body()` and `bodyAsString()`. A `PortalResponse` is built by one of these, and `header(name, value)` adds a header to it:

| Call | Response |
| --- | --- |
| `PortalResponse.html(body)` | 200 with `text/html`. |
| `PortalResponse.text(body)` | 200 with `text/plain`. |
| `PortalResponse.of(status, contentType, body)` | A status with a body of text. |
| `PortalResponse.of(status, headers, body)` | A status with headers and a body of bytes. |
| `PortalResponse.status(status)` | A status without a body. |
| `PortalResponse.redirect(location)` | 303 to the location. |
| `PortalResponse.failure(reason, message)` | No response: the request fails in the browser, with one of Chrome's reasons, like `Failed`, `TimedOut` or `ConnectionRefused`. |

`PortalHandler.forward(uri)` is a handler that sends every request to a server that the test started.

### On the thread of the test

A handler runs on the thread of the test, while the test is inside a call on its browser. So the test and its handlers never run at the same time:

- What the test set up is what the handler sees, without a lock: a mock, a fake, a clock.
- What is bound to the thread of the test is the one of the handler too, like a transaction or a security context.
- An exception of a handler is thrown by the call that it answered. This includes the `AssertionError` of a mock that was called unexpectedly, which fails the test. A checked exception is wrapped in a `PuthException`.

The other side of it: nothing is answered while the test does something else, like `Thread.sleep`. A page that polls gets its answers during the next call. To let time pass in the browser, use `browser.pause(milliseconds)`, which is a call.

### Beside the test

`concurrent()` answers every request on a thread of its own, at any time:

```java
@RegisterExtension
PuthExtension puth = PuthExtension.create().portal("http://app.test", handler).concurrent();
```

A test needs it when a page has to be answered while the test does something else. In return, what is bound to the thread of the test is not the one of a handler, and what the test and its handlers share has to be safe for threads. An exception of a handler fails the request in the browser, and the test when it ends, unless the test failed already. When the test ends, it waits for the handlers that still run.

### Several browsers

Every browser of a test has the same portal URL and cookies of its own. The handler may differ per browser:

```java
@RegisterExtension
PuthExtension puth = PuthExtension.create().portal("http://app.test", guest);

@Test
void an_admin_and_a_visitor(Browser visitor, Session session) {
    Browser admin = session.browser(new BrowserOptions().portal(asAdmin));
}
```

One handler can also tell the browsers apart: `request.browserId()` returns the `browser.getId()` of the browser that sent a request, also for its tabs and frames.

## Other test frameworks

The extension is built on a session, which any framework can use:

```java
Session session = Session.start(new SessionOptions().name("the page loads").group("pages"));
try {
    session.browser().visit("https://example.com").assertSee("Example Domain");
    session.end(false);
} catch (Throwable error) {
    session.end(true);
    throw error;
}
```

| Call | Does |
| --- | --- |
| `Session.start(options)` | Creates the context of the test on the instance. `SessionOptions` has `instance`, `name`, `group`, `snapshot`, `portal`, `concurrent`, `context` and `browser`, like the [extension](#options-for-every-browser-of-a-test). |
| `session.browser(options)` | Starts a browser, with the options of [Browsers](#browsers). |
| `session.context()` | The [Context](/api/context) of the test. |
| `session.end(failed)` | Marks the test as failed if `failed` is set, closes its browsers and ends its recording. It throws the first exception of a concurrent portal handler, unless `failed` is set. Ending twice does nothing. |

A `Session` is `AutoCloseable`, and `close()` is `end(false)`. A `try` with resources is therefore enough where no test has to be marked as failed.

`Context.create(url, options)` and `context.createBrowserShim()` still exist below the session. A context that is created this way has no default viewport and no portal, and the test has to destroy it.
