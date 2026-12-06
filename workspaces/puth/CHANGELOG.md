# puth

## 0.12.2

### Patch Changes

- 71ab6ad: The readme says that the Java artifacts are on Maven Central.
- db284b0: Without a terminal, `puth start` no longer crashes on the prompt to download Chrome when none is installed. It exits with an error that names `puth browser install home` and `puth browser install cwd`, which the help now lists.

## 0.12.1

### Patch Changes

- e8b83f2: The parameter of `waitForLocation` is named `url` instead of `selector`, and the one of `assertPathIs` and `assertPathIsNot` is `path` instead of `scheme`. Only a call with named arguments notices. The internal `_assertLocationProperty` and `_assertQueryStringParameter` return nothing, as their signatures say, instead of a handle of the page.
- 7bb3b80: The readme names the Java artifacts `io.puth:puth` and `io.puth:puth-spring`, and links to the new pages of the Java and JS clients.
- Updated dependencies [e8b83f2]
- Updated dependencies [b87b041]
  - @puth/client@0.4.0

## 0.12.0

### Minor Changes

- 812ccbf: `assertMissing`, `assertInputMissing` and `assertDontSeeLink` pass for an element that is in the page but not displayed, as in Dusk. They failed for it. When they fail, the message is `Saw unexpected element [selector].`
- 8d4d925: `assertSeeLink`, `assertDontSeeLink` and `waitForLink` look for a displayed link that contains the given text, as in Dusk. They matched the `href` of the link. Their messages are those of Dusk, `Did not see expected link [text] within [body].` and `Saw unexpected link [text] within [body].`
- cc23121: A portal request names the browser that sent it. Its `browser` field is the id of the object that `createBrowserShim` returned, also for the tabs, popups and frames of that browser, so a client with several browsers in one context can answer each of them differently. Instances that do this have the `portal-browser-id` capability.
- c6a7ac9: A client can connect a portal socket for its context at `/portal/socket?context=<id>`. Portal requests then reach it as they happen and are answered in any order, also while none of its calls is open. Instances list this as the `portal-socket` capability. Without a socket the portal works through calls as before.

### Patch Changes

- 8629904: `drag` moves the mouse to the target in several steps before it releases. With a single move Chrome could get the release before the drag had started, which dropped nothing on a busy browser.
- 98b0a9e: `dragOffset`, `dragUp`, `dragDown`, `dragLeft` and `dragRight` move the element by the offset and release the mouse. They moved the mouse to the offset as a point of the page and kept it pressed. `doubleClick` without a selector now sends a double click instead of two clicks.
- 98b0a9e: `inputValue` returns the value of the field. It threw `value is not a function` for every field.
- b89a621: The clients are licensed under MIT, so they can be added to a project like any other test dependency. The server, the GUI, the core and the MCP server state the licence they already had, FSL-1.1-MIT, in their package and ship its text.
- 9e333f1: A page that the page opens, with `target="_blank"` or `window.open`, is answered through the portal from its first request. It got a connection error. The portal now only pauses the requests to its URL prefixes; other requests no longer wait for Puth.
- 236a347: A client without a portal socket now answers the portal requests of every page through its open call, whichever page that call is on. A request from a page without a call waited until the test called that page, so a call on another page that depended on it hung until it timed out, for example when a tab waited for a message that a request from another tab saved.
- f249f86: Portal responses with a status code that has no standard phrase, like Laravel's 419, reach the browser instead of failing the request.
- 83b8eb7: An assertion that never passes reports why it failed. When its last attempt started just before the timeout, it could report `Waited 1ms for selector [...]` instead.
- 002dba9: `waitUntil` and `waitUntilAttribute` take their timeout like every other wait: multiplied by the timeout multiplier of the browser, and the timeout of the browser when none is given. The PHP client's `waitUntil($script, 3)` waited 3 milliseconds per attempt instead of 3 seconds.
- 2ecb64c: The websockets of a server with CORS enabled, which is the default, work again. The CORS headers made the server lose the handlers of its websocket routes: a connection was accepted but nothing was sent or received, so the GUI got no live updates and the portal socket of a client was never attached.
- Updated dependencies [b89a621]
  - @puth/client@0.3.1
  - @puth/core@0.1.1
  - @puth/gui@0.4.1

## 0.11.0

### Minor Changes

- 9dcb07c: The DOM recording includes iframes, also of other sites and nested in each other, and the GUI shows them in place. Typed values in frames of another origin than a page above them are masked, like payment fields.
- 48a972b: The DOM recording includes open shadow roots, also nested and attached later, the stylesheets that documents and shadow roots adopt, and which dialogs are modal and which popovers are open. The GUI rebuilds web components with their styles and shows dialogs and popovers in the top layer.
- 720449a: Snapshots record the DOM of each page, and the GUI shows a step's Before and After rebuilt from it instead of the nearest frame: exact to the command, with the page's stylesheets, fonts and images served from the recording, without running scripts or loading anything from the network. Frames stay available through **Frame**. Set the context option `dom` to `false` to record frames only. Password and card number fields are masked.
  
  The snapshot format is version 2. The GUI no longer opens snapshots saved by earlier versions.
- 262cb0d: Actions record the element they act on and, for mouse actions, where they press. The GUI marks both in the recorded DOM of a step, Before and After, also inside frames. `clickAtPoint` counts as an action now, so it never runs twice. Toggles next to the page URL hide these marks and darken the preview.
- 78ecfc2: Recorded frames are off by default, since the GUI shows the recorded DOM. Turn them on with the context option `frames`, with `Context.enableFrames()` and `disableFrames()` while a test runs, or in Laravel with the `PuthEnableFrames` trait. MCP sessions keep recording them, and `puth_context` takes the last address from the recorded navigations. Frames are stored as Chrome sends them and the GUI crops them to the viewport, so Puth no longer depends on `sharp`.
- 409b86e: Recordings are compressed with zstd: `.puth` files, the snapshot interface and the websocket, which sends the recordings a GUI connects to compressed and large packets like DOM keyframes when that saves space. A recording without frames shrinks about six times. The GUI decodes them with the new `@puth/zstd-decoder` package, zstd's own decoder built to WebAssembly, and compresses the snapshots it exports with the new `@puth/zstd-encoder` package, which it loads only when something is exported. Uncompressed snapshots still open in the GUI and the MCP server.

### Patch Changes

- Updated dependencies [9dcb07c]
- Updated dependencies [48a972b]
- Updated dependencies [720449a]
- Updated dependencies [262cb0d]
- Updated dependencies [78ecfc2]
- Updated dependencies [409b86e]
  - @puth/gui@0.4.0
  - @puth/core@0.1.0
  - @puth/client@0.3.0

## 0.10.0

### Minor Changes

- 2ededa1: The call after an action no longer waits 20ms. It makes one round trip to the page instead, which receives a navigation that the action requested, such as a submitted form, and costs well under a millisecond. A navigation that starts later, from a timer or after a request, needs a wait or an assertion before the next action. `timeouts.actionSettle` now defaults to `0` and still adds a fixed delay when set.
- 7436000: - `evaluate()` calls the source of a function with its arguments, like Puppeteer: `evaluate('(a, b) => a + b', [1, 2])` returns `3`. Other sources stay expressions.
  - The new `pause(milliseconds)` waits on the server, so the portal keeps answering requests of the page meanwhile. In PHP it is `_pause()`; Laravel's `pause()`, and therefore `waitUsing()`, use it instead of `usleep()`.
  - A selector that starts with the resolver prefix is no longer prefixed again, so `text('body')` no longer looks for `body body`.
  - `clickAtXPath()` accepts parenthesised expressions such as `(//button)[last()]`.
  - Binary results such as screenshots are sent as `application/octet-stream`, so the PHP and Java clients save PNG bytes instead of `GenericObject(…)`, and the JS client returns a `Uint8Array` instead of failing to parse JSON.
- 149699a: Puth uses Puppeteer 25 and Chrome 157. `puth browser install` unpacks Chrome without the `unzip` command, and it installs again when an earlier download left an incomplete folder behind. Downloads through an HTTP proxy need the optional `proxy-agent` package now. The other dependencies of both packages are updated, among them h3 2.0 and zod 4.

### Patch Changes

- 7436000: Portal fixes:
  
  - A detoured request, such as a multipart upload, reaches the client with its headers. They are sent as a plain object, without the `host` and `puth-portal-*` headers of the detour.
  - Detours have their own listener on an ephemeral loopback port, and only that address counts as public in Chrome. Chrome no longer blocks a detour from a page that is not a secure context, while such pages still cannot reach the API, the websocket, or other local services.
  - Laravel serves static files with the type of their extension, so Vite bundles that sniff as `text/x-java` load as JavaScript.
  - Laravel sets `QUERY_STRING`, so `getQueryString()` and `fullUrl()` keep the query.
  - Laravel passes the cookies of the browser to the application, parsed without changing their names. Cookies set by the test take precedence.
  - Multipart names are nested like PHP does for `$_POST` and `$_FILES`, for example `files[0]` and `meta[a][b]`, and a subclass can override `parseMultipart()`.
  - Binary request bodies reach the client byte for byte. They were read as text, which lost every byte that is not UTF-8. Multipart bodies with files from memory no longer need a detour; files from disk still take it.
- Updated dependencies [7436000]
- Updated dependencies [0f79d22]
  - @puth/client@0.2.0
  - @puth/gui@0.3.0

## 0.9.1

### Patch Changes

- dda5c04: The Docker image moved to the GitHub Container Registry: `ghcr.io/puth-io/puth`. New versions are no longer published to Docker Hub.
- 0539d10: Show a README on the npm package page.
- Updated dependencies [dda5c04]
  - @puth/gui@0.2.1

## 0.9.0

### Minor Changes

- 4b0739a: Limit recordings with configurable budgets, by default 256 MiB per context and 1 GiB per instance, set through the `recording` option. A context that reaches a budget stops recording and shows one warning while its browser keeps working, and finished recordings are evicted before active ones are truncated. `GET /diagnostics` reports recording sizes, truncation status, active contexts and pooled browsers.

  Pages can no longer cause unhandled rejections on the server by logging objects that can't be encoded, such as circular ones.

- cf13b4d: Add `assertTextIs()`, which passes only when an element contains exactly the given text, ignoring surrounding and repeated whitespace. `assertSeeIn()` keeps checking that the text is contained.
- e0c9813: Add `GET /health` and `GET /context/:id/snapshot`, and answer calls on unknown or destroyed contexts with a structured `ContextNotFound` error. Add `Browser.openPages()` and `Browser.onPage(index)`. The `track: ['network']` context option records network summaries without a debug server, and uncaught page errors are now recorded as console errors. Client request errors no longer go to stdout.
- c103158: Make browser calls flake resistant. Assertions retry until they pass or time out, and safe reads retry when the page changes under them. Actions wait until their element can be acted on: visible, enabled, attached, not readonly, not moving and not covered. Calls pause while the page transitions to the next document, up to `timeouts.pageLoad` milliseconds (30000 by default). After an action, the next call that does not retry on its own waits `timeouts.actionSettle` milliseconds (20 by default, 0 turns it off) in case a navigation is about to start. An action that reached the page now succeeds even if the page closes because of it. Pass `force: true` to `click` to skip the checks.
- e9aa8d8: Add `Context.handoff()` and `$browser->handoff()` in Laravel. A test can set up what it needs, then hand its browser to another client while it keeps answering portal requests, and continues once the browser is released. `GET /contexts` lists what an instance knows about, and `GET /context/:id/snapshot` now also serves finished contexts. Failed requests record why they failed.
- 382ee95: Clean up the default snapshot directory after saving, keeping at most 200 snapshots, 1 GiB and 14 days. Configure this with `snapshotRetention`, or set it to `false`. Custom locations are not touched. Servers in debug mode now only save snapshots of failed tests on their own.
- aac19a4: Watch agents in the GUI. The new Agents view lists sessions of the MCP server, live ones first, and tests an agent took over. Steps are grouped by tool call, drafts appear next to the steps they were made of, and what the server does for itself, such as reading the page outline, is left out. Follow keeps the newest step selected. Puth records `handoff` packets when a test waits for, is claimed by and gets back its browser, and contexts accept `annotate()` marks, which the MCP server sends.

  Steps are numbered, colored by what they do (open a page, act, check or read), and split by dividers into the pages they ran on. Puth records a `navigation` packet when the main frame navigates, also within the document, and when `setContent` sets a page, with its title. Each step is one line, and its full arguments, a console message or a request show up when the mouse rests on it. Durations only show where they matter. Console output and requests sit collapsed between the steps they followed, and failed requests appear in the failure summary and a Network tab.

### Patch Changes

- 5c4fecd: Report the result of a test after releasing its handoff, list test classes in `puth_contexts`, show one command with its full arguments in `puth_context`, and summarize failures in the order they happened. Commands that test runners make around a test are left out unless `all` is set.
- 82893ed: Report portal transport failures to the browser instead of leaving requests pending. Clients can answer with `error: {reason, message}`, which fails direct requests through CDP and returns a marked 502 for detours, while HTTP error responses stay ordinary responses. Requests no client answers now time out after `timeouts.portal` milliseconds (120000 by default), and detours deliver responses without a body such as 204 and 304.
- 50a59a4: Version snapshots and show why an import failed. Importing a damaged file used to leave the GUI on "Importing snapshot..." forever, and rejected files only logged to the console. Files without a version keep importing as version 1.
- 623da01: Keep contexts isolated when another context closes, settle pending calls when a page, context or browser disappears, and release browser pool references, user data directories and temporary files after failures. Repeated context destruction is now safe.
- fbbc6c8: Stop recording screencast frames and final screenshots for contexts created with `snapshot: false`. Console messages are still captured, because clients read them.
- 13b118d: Stop reporting calls as successful when their page closes, and fail them with a `PageClosed` error instead. Browser asserts and waits now retry for their timeout when a navigation replaces the page under them, where they previously passed or failed by accident. Actions are not repeated.
- Updated dependencies [50a59a4]
- Updated dependencies [cf13b4d]
- Updated dependencies [8903ec4]
- Updated dependencies [aac19a4]
- Updated dependencies [33dc85c]
- Updated dependencies [e0c9813]
- Updated dependencies [e6f04bb]
- Updated dependencies [0759ec8]
- Updated dependencies [e9aa8d8]
- Updated dependencies [1fc99c3]
- Updated dependencies [aac19a4]
  - @puth/core@0.0.3
  - @puth/gui@0.2.0
  - @puth/client@0.1.0

## 0.8.5

### Patch Changes

- e30d9eb: Give portal detours distinct browser cache identities per context, original URL, and portal path, while retaining stable URLs for repeated requests.
- cad1f02: Preserve base64 response bodies until portal fulfillment so detoured requests return the original bytes without double decoding.
- b47444a: Honor typing delays in mixed text and special-key sequences, and replace removed Puppeteer timeout calls when releasing keys and selecting all.

## 0.8.4

### Patch Changes

- c9ce01c: Build the GUI without requiring Core's generated runtime entry point during publishing, and release Puth so its Docker image includes the GUI update.
- Updated dependencies [c9ce01c]
  - @puth/gui@0.1.4

## 0.8.3

### Patch Changes

- de2f1f5: Deduplicate identical recorded response bodies in snapshots, resolve their references in the GUI, and add Laravel Dusk-compatible `assertCount` support.
- 1e10c04: Return `unknown error` for calls that reject without an error value.
- Updated dependencies [de2f1f5]
  - @puth/core@0.0.2
  - @puth/gui@0.1.3

## 0.8.2

### Patch Changes

- 7eadda5: Add a Docker Compose development stack for Puth, the GUI, Laravel, and on-demand Java tests.
- af2c35a: Release call stacks, CDP sessions, listeners, dialogs, and portal state when pages close.
- ef32905: Add per-context controls for portal request handling and detours.
- 23a5aee: Fix browser event waits so listeners remain active until their event is observed.
- ef32905: Fix browser interaction state leaks and honour timeouts consistently for event waits and element assertions.
- b97ad4f: Fix the `--disable-cors` option so Docker's default configuration permits GUI WebSocket connections. Log CORS allowlisted origins on startup when CORS is enabled. Fix portal and JavaScript client URL construction so HTTP URLs retain their protocol separator. Make `clickLink` select links by visible text.
- ef32905: Keep text waits polling while a navigation temporarily replaces the document.
- f05ebd2: Continue portal response queues when Chrome cancels an intercepted request before its response arrives.
- a745c61: Fail paused browser requests cleanly when asynchronous portal interception fails.
- 86bdfca: Preserve dialog responses when a browser call is interrupted by portal request handling.
- 049245a: Preserve UTF-8 and omitted POST data when forwarding portal requests without detours.
- a92b484: Keep portal and detour controls as context creation options instead of runtime APIs.
- a72fdbd: Store iframe browser call stacks under their parent page consistently.
- 8ad8d25: Reject portal responses that do not match the active intercepted request.
- Updated dependencies [e87f57e]
- Updated dependencies [b97ad4f]
  - @puth/client@0.0.2

## 0.8.1

### Patch Changes

- c26b29f: Publish the ESM core build required by puth at runtime.
- Updated dependencies [c26b29f]
- Updated dependencies [c26b29f]
  - @puth/core@0.0.1
  - @puth/client@0.0.1

## 0.8.0

### Minor Changes

- 8917b3c: release autogen

## 0.7.2

### Patch Changes

- 2bfd053: bump @puth/gui to v0.1.2

## 0.7.1

### Patch Changes

- eebe942: fixed puth inside docker image not binding to any interface

## 0.7.0

### Minor Changes

- eac694f: update dependencies, small bug fixes

### Patch Changes

- Updated dependencies [eac694f]
  - @puth/gui@0.1.1

## 0.6.11

### Patch Changes

- 385f5bf: move image repo

## 0.6.10

### Patch Changes

- ce0f194: test new ci/cd

## 0.6.9

### Patch Changes

- 2d52e28: test new ci/cd

## 0.6.8

### Patch Changes

- edf9740: test new ci/cd

## 0.6.7

### Patch Changes

- bf15d88: added @puth/client

## 0.6.6

### Patch Changes

- Updated dependencies [d4f0513]
  - @puth/gui@0.1.0
