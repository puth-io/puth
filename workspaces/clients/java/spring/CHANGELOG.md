# @puth/client-java-spring

## 0.4.0

### Minor Changes

- b5da4ab: The Java client is two artifacts. `io.puth:puth` no longer depends on Spring: it has `PuthExtension` for JUnit, where every `Browser` parameter of a test is a browser of its own in a context that is named after the test, marked as failed and destroyed, and `Session` for other test frameworks. Its portal answers the requests of a browser with a `PortalHandler` over the portal socket, on the thread of the test while it is inside a call, or on threads of their own with `concurrent()`.
  
  `io.puth:puth-spring` has `@PuthTest` for a `@SpringBootTest`. It answers the browser with the MockMvc of the test, or sends its requests to the server that the test started, and resolves paths like `visit("/login")` against `portal`, which is `http://localhost` by default. It replaces `PuthPortalExtension.forMockMvc(...)` and `forRandomPort(...)`, and the `supports.portal.urlPrefixes` option that went with them.
  
  Also changed: a parameter that is `null` is sent in its place instead of being left out, which shifted the parameters after it. `screenshot()` returns a `byte[]`. A call that the instance could not run throws a `PuthException` with the step and the code instead of nested `RuntimeException`s, and the message of a failed assertion starts with the call.
