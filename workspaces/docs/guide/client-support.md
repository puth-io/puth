---
title: Client support
description: What each client supports and how it is tested.
sdks: [java, js, rust, laravel-rust, go, laravel-go]
---

# Client support

This matrix reflects what the test suites cover. Every client talks to the same server and shares its browser behavior, because `Context` and `Browser` are generated from the server source for PHP, Java, TypeScript, Rust and Go.

| | Laravel | PHP | Java | JavaScript/TypeScript | Rust | Go |
| --- | --- | --- | --- | --- | --- | --- |
| Package | `puth/php` | `puth/php` | `io.puth:puth`, `io.puth:puth-spring` | `@puth/client` | `puth` crate | `go.puth.io` module |
| Readiness | Primary | Supported | Beta | Beta | Beta | Beta |
| Generated `Browser` and `Context` | Yes | Yes | Yes | Yes | `Browser` | `Browser` |
| Browser suite | 80 tests | 19 tests | 74 tests, and 61 in the Spring Boot example | 20 tests, and 53 in the example; also runs in Puth's suite | 13 tests, and 68 in the Laravel Rust example | 24 tests, and 74 in the Laravel Go example |
| Tested in CI with | PHP 8.2 to 8.5, Laravel 12 and 13 | PHP 8.2 to 8.4 | Java 17 | Node 24 | Rust 1.85 and stable, Laravel Rust 0.2 | Go 1.25 and stable, Laravel Go 0.2 |
| Portal | Tested end to end | Not supported | Tested end to end, also with Spring Boot | Tested end to end | Tested end to end with Laravel Rust | Tested end to end with Laravel Go |
| MCP test drafts | Run by real test runner | Run by real test runner | Not available | Not available | Not available | Not available |
| Documentation | Complete | Partial | Partial | Partial | Partial | Partial |

- **Primary** means the most complete integration, with the Dusk-style API and portal support.
- **Beta** means the API works and is tested, but it has fewer conveniences. The [Java client](./java) has `PuthExtension` for JUnit and a session for other frameworks, and its [Spring Boot integration](./spring-boot) is tested in CI through the example application, with MockMvc and with a running server. The [JS client](./js) has a fixture for Vitest and a session for other runners, and its example application answers the browser through portal inside the test. The Rust client's `Context` is written by hand, and its [Laravel Rust integration](./laravel-rust) is tested in CI through the example application, which calls every browser method once passing and once failing. The same holds for the Go client: a test has its context without one being written, and the [Laravel Go integration](./laravel-go) is tested through its example application.
