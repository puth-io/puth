---
title: Spring Boot integration
description: Run browser tests against your Spring Boot application with @PuthTest, JUnit and MockMvc.
---

# Spring Boot integration

::: warning Beta
The Spring Boot integration is tested in CI, but its API may still change.
:::

The `io.puth:puth-spring` artifact connects the [Java client](./java) to Spring Boot. `@PuthTest` on a `@SpringBootTest` passes a `Browser` to each test method, and the requests of that browser to your application go through [portal](./portal) to the test, which answers them with MockMvc. The test needs no running server, and the browser sees the transaction, the security context and the mocks of the test.

<div class="steps">

## Install the integration

The artifacts are not on Maven Central yet. Install them into your local Maven repository from a checkout of the Puth repository:

```sh
mvn -f workspaces/clients/java/pom.xml install -DskipTests
```

Then add the integration to the test dependencies of your project. It brings the Java client, `io.puth:puth`, with it:

```xml
<dependency>
    <groupId>io.puth</groupId>
    <artifactId>puth-spring</artifactId>
    <version>0.4.0</version>
    <scope>test</scope>
</dependency>
```

The integration needs Spring Boot 4 and Java 17 or newer. For `@AutoConfigureMockMvc`, also add `spring-boot-starter-webmvc-test` to the test dependencies.

## Start the server

Run a Puth server as described in [Getting started](./getting-started#start-the-server). Tests connect to `http://127.0.0.1:7345`; set `PUTH_INSTANCE_URL` to use another instance.

## Annotate the test

Put `@PuthTest` on a `@SpringBootTest` with MockMvc. Paths like `/` are resolved against the `portal` URL of the annotation, which is `http://localhost` by default. Nothing has to listen there:

```java
import io.puth.client.remote.Browser;
import io.puth.spring.PuthTest;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@PuthTest
class HomePageTest {
    @Test
    void shows_the_home_page(Browser browser) {
        browser.visit("/")
            .assertSee("Welcome");
    }
}
```

Requests of the browser to the portal URL are answered by MockMvc, all others load normally. Streamed responses, long polling and WebSockets are [not supported through portal](./portal#limits).

## Run your tests

```sh
mvn test
```

Open the Puth GUI to follow each test while it runs. Tests are listed by the name of their method, or by their `@DisplayName`, and grouped by their class.

</div>

## Options

`@PuthTest` has these attributes:

| Attribute | Default | Sets |
| --- | --- | --- |
| `portal` | `http://localhost` | The URL of the application for the browser. Requests to it are answered inside the test, and paths are resolved against it. |
| `instance` | `PUTH_INSTANCE_URL` | The Puth instance of the tests. |
| `snapshot` | `true` | Whether the instance [records](./java#recording) the tests. |
| `viewport` | `{}`, which is 1280x720 | The width and the height of the page of every browser in pixels, like `{390, 844}`. |
| `timeout` | `0`, which is the 3000 of the server | How long a call waits for what it needs, in milliseconds. |
| `concurrent` | `false` | Answers every request on a [thread of its own](#on-the-thread-of-the-test). |

```java
@SpringBootTest
@AutoConfigureMockMvc
@PuthTest(portal = "http://shop.test", viewport = {390, 844}, timeout = 5000)
class CheckoutTest {
}
```

The annotation is inherited, so it can go on a base class of your browser tests.

## Test parameters

Test methods can declare these parameters:

| Parameter | Value |
| --- | --- |
| `Browser` | A new browser of the test. Every `Browser` parameter is a browser of its own, with its own cookies. |
| `Session` | The session of the test, which starts further browsers with [options](./java#browsers): `session.browser(new BrowserOptions().viewport(390, 844))`. |
| `Context` | The [Context](/api/context) of the test, for example to call `context.handoff(browser)`. |

All browsers of a test belong to one context on the instance. When a test fails, its context is marked as failed before it is destroyed, so the GUI and its snapshot show the test as failed. A test without one of these parameters never reaches the instance.

Assertions of Puth that fail throw JUnit's `AssertionFailedError`, and a call that the instance could not run throws a `PuthException`; see [Failures](./java#failures). JUnit does not count assertions, so the number of assertions that passed is published as the report entry `puth.assertions` of the test, which IDEs and JUnit's reporting show.

## Use a running server

A test without MockMvc is answered by the server that it started. Leave `@AutoConfigureMockMvc` out and start one on a random port:

```java
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@PuthTest
class HomePageTest {
    @Test
    void shows_the_home_page(Browser browser) {
        browser.visit("/").assertSee("Welcome");
    }
}
```

The browser still visits the `portal` URL, and the test sends its requests on to the server over HTTP. Use it when a test needs a real HTTP server rather than the simulated requests of MockMvc. `@PuthTest` uses the MockMvc of the test if there is one, and fails with a message that says so when it finds neither.

## On the thread of the test

A request of the browser is answered on the thread of the test, while the test is inside a call on its browser. With MockMvc the application runs on that thread too, so the test and the application never run at the same time, and what Spring binds to the thread is the same for both:

- A `@Transactional` test and the application share one transaction. The browser sees what the test wrote without a commit, and the rollback of the test removes what the browser wrote.
- The security context of the test is the one of the request.
- A mock that the test put in place of a bean is the one that the application calls. An `Error` that it throws, like a failed assertion, is thrown by the call on the browser that caused the request.

An exception that the application did not handle is answered with a 500 and its stack trace, as a server would, so it shows in the page and not as an exception of the test.

The other side of it: nothing is answered while the test does something else, like `Thread.sleep`. A page that polls gets its answers during the next call. To let time pass in the browser, use `browser.pause(milliseconds)`, which is a call.

`@PuthTest(concurrent = true)` answers every request on a thread of its own instead, at any time. What is bound to the thread of the test, like its transaction, is then not the one of the request. The same holds for a [running server](#use-a-running-server), which answers on its own threads.

## Example application

`workspaces/clients/java/workspaces/spring` in the Puth repository is a small Spring Boot application with tests for links, forms, query strings and script requests, each run with MockMvc and with a server on a random port. It also has tests that call every method of the browser. Use it as a starting point or to check your setup.
