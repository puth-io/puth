# Feature roadmap

Features most developers need from Puth, the GUI and the clients. Ordered by
priority inside each section. Each item came from a scan of the code; verify the gap
before starting work on it.

## Puth server / Browser API

- [ ] **Network waits and mocking**
  - [ ] `waitForRequest(urlPattern)` / `waitForResponse(urlPattern, status?)`
  - [ ] Stub responses per context (status, headers, JSON/body) by URL pattern or method
  - [ ] Abort or delay matching requests
  - [ ] Keep it separate from portal: portal routes to the app, mocks replace it
  - [ ] Add the new methods to `utils/CallRetry.ts` and expose them via `@codegen`
- [ ] **Failing on console and page errors**
  - [ ] `assertNoConsoleErrors()` (optionally including warnings)
  - [ ] Per-context option to fail on uncaught page exceptions
  - [ ] Per-context option to fail on 5xx responses or failed requests
- [ ] **Emulation**
  - [ ] Device presets (viewport, device pixel ratio, touch, user agent)
  - [ ] Color scheme (`prefers-color-scheme: dark`)
  - [ ] Locale and timezone
  - [ ] Geolocation and permissions (grant/deny)
  - [ ] Offline mode and network throttling presets
- [ ] **Animation setting** (per context, like `portal`/`detour`)
  - [ ] `animations: 'normal' | 'reduce' | 'disabled'`; today `prefers-reduced-motion: reduce`
    is always on
  - [ ] `disabled`: finish finite CSS/Web Animations and transitions right away, cancel
    infinite ones (`Animation.setPlaybackRate` plus an injected style, like Playwright's
    screenshot `animations: 'disabled'`)
  - [ ] Keep the "not moving" actionability check for apps that animate with JS
- [ ] **Navigation timing**: see `dev/specs/navigation-timing.md`
- [ ] **DOM recording for Before/After**: see `dev/specs/snapshot-v2.md` (mostly done on `feat/dom-snapshots`; shadow DOM, target highlight and the PR are next)
- [ ] **Command performance**, and a comparison with Playwright and Cypress: see `dev/specs/command-performance.md`
- [ ] **Web storage**
  - [ ] `localStorage` / `sessionStorage` get, set, clear and assertions
  - [ ] Save and restore auth state (cookies + storage) across contexts, for clients without `loginAs`
- [ ] **Downloads**
  - [ ] Wait for a download and return its file name, path and contents
  - [ ] `assertDownloaded(name)` helper
- [ ] **Parallel runs**
  - [ ] Document and test ParaTest / `--parallel` with Laravel
  - [ ] Server-side limit on concurrent contexts with queueing
- [ ] **Visual and accessibility checks**
  - [ ] `assertScreenshotMatches(name, threshold?)` with stored baselines
  - [ ] `assertAccessible(selector?, rules?)` based on axe-core
- [ ] **Other browsers (longer term)**
  - [ ] Evaluate Firefox through WebDriver BiDi in Puppeteer

## GUI

- [ ] **Network and console tabs**, built in the GUI instead of embedding Chrome DevTools
  (the panels depend on DevTools' SDK and build; replaying CDP into them costs more than rebuilding them)
  - [ ] Record more per request: timings (`Network.*` timestamps / `response.timing()`),
    initiator, redirect chain, request body, and response bodies with a size limit
    (today bodies are only kept with `debug`)
  - [ ] Record console messages with stack traces and uncaught page errors
  - [ ] Network tab: list with method, status, type, size and duration; filters by type,
    status and text; detail view with headers, payload, response preview and timing
  - [ ] Console tab: level filters, text search, expandable arguments, source location
  - [ ] Both tabs follow the selected step and link each entry back to the step that caused it
  - [ ] HAR export
- [ ] **Selector picker**
  - [ ] Pick an element in the snapshot preview
  - [ ] Suggest stable selectors (dusk, label, role) over position-based `~` selectors
  - [ ] Copy a ready-made client call, e.g. `->click('@save')`
- [ ] **Comparing runs**
  - [ ] Show a failed run next to the last passing run of the same test
  - [ ] Diff steps, DOM and network between the two
- [ ] **CI report**
  - [ ] Static HTML report built from exported snapshots
  - [ ] `puth show-report <dir>` CLI command
- [ ] **Filters**
  - [ ] Step filters: only problems, only network, only assertions
  - [ ] Duration bar per step to find slow steps

## Clients

- [ ] **JS/TS test runner integration**
  - [ ] Vitest fixture that creates/destroys the context and reports `testSuccess`/`testFailed`
  - [ ] Jest equivalent
- [ ] **Pest support for Laravel**
  - [ ] `puth()` helper / Pest plugin
  - [ ] Documentation and an example test
- [ ] **Portal for plain PHP and JS**
  - [ ] Plain PHP (PSR-15 / PSR-7 handler)
  - [ ] JS (Express, Next.js, Nest in-process handlers)
  - [ ] Update the client support matrix
- [ ] **MCP drafts for Java and JS**
  - [ ] JUnit draft export
  - [ ] TypeScript draft export
  - [ ] Translations in `workspaces/mcp/src/operations.ts`
- [ ] **Documentation**
  - [ ] API reference generated from the `@codegen` sources
  - [ ] Complete PHP docs
  - [ ] Java and JS guides beyond getting started
- [ ] **Java conveniences**
  - [ ] JUnit 5 `@PuthTest` extension that injects a `Browser`
  - [ ] Store screenshot and snapshot on failure
