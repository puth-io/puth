# Snapshot v2: DOM recording

Replace frame-based Before/After views with a recorded DOM timeline: one full DOM
snapshot per document, then the changes a `MutationObserver` reports, pushed to Puth
as they happen. The GUI rebuilds the DOM at any point in that timeline. Screencast
frames stay for the live view and as a fallback.

Every phase has a benchmark gate: a phase is only merged when its numbers meet the
budgets below. If the recorder can't meet them, it stays off by default.


## Status (2026-11-14)

Implemented on `feat/dom-snapshots`, not merged yet; the next steps continue on that branch:

- Recorder in an isolated world of every frame: keyframes, children, attributes, text, form values (also multiple
  selects), CSSOM rules of `<style>` elements (fingerprint: rule count, first and last rule), scroll (elements
  that ever scrolled are tracked, so keyframes keep their positions), viewport, masking (passwords, `cc-*`, every
  typed value in frames of another origin), overflow keyframes and a keyframe when the changes outgrow
  max(keyframe size, 128 KB)
- Flush at every command start, merged with page stability's round trip, and on `beforeunload`; listeners are
  added again on each flush (`document.open()` removes them); pages blocked by a dialog are skipped
- Sequence numbers per document with resync
- Iframes of every origin, nested: auto-attach to out-of-process frames, `dom-frame` links, nested replay frames
  with their own `?depth=` address
- Format D4: flat pre-order tokens with a per-document string table (names at once, values and texts on their
  second occurrence); DOM packets carry only `context: {id}`
- Stylesheet, font and image bodies; `DomReplay` in `@puth/core`; the GUI's replay worker with fail-closed
  `frame.html` and Cache Storage; DOM/Frame switch; file format 2 (no version 1 support or migration, on purpose)
- Frames (screencasts) off by default: `frames` option, `enableFrames()`/`disableFrames()`, Laravel
  `PuthEnableFrames`; MCP sessions keep frames on. `sharp` removed, the GUI crops frames with CSS
- zstd everywhere a recording leaves Puth: `.puth` files, the snapshot endpoint, websocket history and large live
  packets (Node zlib, level 3). The GUI decodes with `@puth/zstd-decoder` and compresses exports with
  `@puth/zstd-encoder` (loaded on first export); both are WebAssembly built locally with Docker, no CI job
- Tests: random changes, navigation, overflow, masking, resources, iframes, scroll and every other op, GUI replay,
  compressed recordings and exports, imported snapshot without the application, no scripts or links
- A demo test with nested frames, navigations on every layer and a step for every op

Measured (400 commands): +0.3 to 0.6 ms per command at p50, p95 within noise. DOM data with D4: 0.10 MiB on a small
page, 0.35 MiB with 10,000 nodes, 1.06 MiB with 4 contexts of 10,000 nodes. zstd: the demo recording without frames
goes from 129 KB to 20 KB.

### Next, in this order

1. [x] Shadow roots and `adoptedStyleSheets`, and the top layer (2026-11-15): open roots in their host's props and
   observed like the document, `SHADOW` for roots attached later (found on custom elements and on elements that
   changed), adopted sheets sent once per sheet (`SHEET`, `ADOPT`), `TOP_LAYER` for modal dialogs and open popovers.
   Not recorded: closed roots, and roots a built-in element attaches later without any other change.
2. [x] Highlight the command's target and click point in the replay (2026-11-15, branch `feat/dom-target-highlight`):
   `dom.target` of a command is `{doc, node, point}`, looked up in `actionable()` before the action dispatches
   (`backendNodeId`, `DOM.resolveNode` in the recorder's world, `idOf`). The GUI draws the element's box and the press
   point over the replay frame, also for targets in nested frames. The cost per action is
   unclear, see `dev/specs/command-performance.md`.
3. [ ] Before the PR: the user publishes `@puth/zstd-encoder` 0.0.0 (the decoder too, if not done yet), so installing
   the released packages works; then `./docker/dev/test.sh` in full and the PR to `master`.

Later:

- [ ] Undo log for stepping back, Web Worker decoding, two frames for Before/After
- [ ] Recorder main-thread time and GUI step-switch time in the benchmark
- [ ] Leak test in CI with every host mapped to a trap, and the URL-bearing feature fixture
- [ ] Offline app shell for the GUI itself, `navigator.storage.persist()`
- [ ] Render a DOM point to an image for MCP's `puth_context` frame view, so agents see failed tests without frames

The checklists below are the original plan and are not all ticked; where they disagree with this section, this
section is current (for example, version 1 files are not read anymore).

## Naming

- The snapshot **file format** goes from version 1 (`SNAPSHOT_VERSION` in
  `workspaces/core/src/Snapshot.ts`) to **version 2**.
- Earlier Puth versions had DOM snapshot packets up to `version: 4` (full HTML before and
  after each command, with `diff-match-patch` diffs; removed in `c76ce8e`). The new packets
  use their own types (`dom-*`) with `version: 1`, so they don't clash with that history.

## Why the earlier DOM snapshots were slow

From `workspaces/puth/src/Snapshots.ts` at `168a80a`:

- Every command ran **two** full serializations of the page in `page.evaluate`: before
  and after. Each one blocked the page's main thread and added a round trip to the command.
- The server diffed the whole HTML string against the previous one with
  `diff-match-patch`. That is expensive on large pages and grows with page size, not
  with how much changed.
- Navigations broke the "after" snapshot, which was retried.
- The GUI rewrote `src`/`href` URLs to blobs from recorded responses
  (`SnapshotRecovering.tsx`), which missed `srcset`, CSS `url()`, `@import`, fonts and
  anything added later.

v2 avoids each of these:

| v4 problem | v2 approach |
| --- | --- |
| Two serializations per command | One full snapshot per document, then only changes |
| Round trips added to commands | The page pushes batches through a binding; the existing post-action round trip doubles as the flush |
| Server-side string diffing | No diffing: the observer already reports what changed |
| Rewriting URLs in the DOM | A service worker answers the replay iframe's requests from recorded responses; the DOM keeps its original URLs |
| Navigation breaks "after" | The page flushes on `pagehide`; each document has its own id |

## Recording in the page

- [ ] Inject the recorder with `Page.addScriptToEvaluateOnNewDocument` in an **isolated
  world** (`worldName: 'puth-recorder'`). It shares the DOM with the page but not its
  globals, so the app can't see or break it, and Puth doesn't patch the app's prototypes.
  It runs in every frame.
- [ ] Deliver batches through `Runtime.addBinding` with `executionContextName:
  'puth-recorder'`. Puth receives them as `Runtime.bindingCalled` events, also from
  documents created later.
- [ ] Give each node an id (a `WeakMap` in the recorder). Changes reference node ids.
- [ ] **Full snapshot** (keyframe) at `DOMContentLoaded`, or when a command starts and the
  document has none yet. It contains the node tree, attributes, text, form values,
  scroll positions, the viewport, and the CSS described below.
- [ ] **Changes** from `MutationObserver` (`childList`, `attributes`, `characterData`, subtree).
  Compact arrays, not objects: `[op, nodeId, ...]`.
- [ ] **Form state** that mutations don't report (properties, not attributes): `value`,
  `checked`, `selectedIndex`. Listen for `input`/`change` in the isolated world. Values the
  app sets from code without events are reconciled on each flush by comparing the form
  controls' current values with the recorded ones.
- [ ] **Scroll**: `scroll` events (capture phase) for the window and elements, throttled
  to one entry per element per batch.
- [ ] **Resize**: `resize` on the window (`innerWidth`, `innerHeight`, `devicePixelRatio`),
  plus Puth's own `setViewport` / `setBounds` calls. The GUI sizes the replay iframe from
  these. Element sizes need no tracking because the replay lays the page out again.
- [ ] **CSS that isn't in the DOM**: rules added with `insertRule`/`deleteRule` (CSS-in-JS
  libraries in production mode) and `adoptedStyleSheets`. On each flush, compare
  `cssRules.length` and a cheap fingerprint per sheet and re-serialize sheets that changed.
  Benchmark this separately, since large CSS-in-JS sheets can make it slow.
- [ ] **Shadow DOM**: observe each open shadow root found in the snapshot or in added nodes.
  Closed roots are recorded as empty hosts.
- [ ] **Top layer**: `<dialog>` opened with `showModal()` and popovers, which attributes
  alone don't fully describe.
- [ ] **Cross-origin iframes** (Stripe Elements, PayPal, 3-D Secure challenges, embeds): with
  site isolation they are separate CDP targets. Auto-attach to child targets
  (`Target.setAutoAttach` with `flatten`) and install the recorder script and binding in each
  child session. Each frame records its own document. The parent's keyframe and changes refer to
  the child through the iframe element (map `frameId` to its owner with `DOM.getFrameOwner`).
  Stripe resizes its iframe from the outside, which the parent's recorder sees as style changes.
- [ ] **Masking payment and secret fields** by default: `type=password`, `autocomplete="cc-*"`,
  and every input in a cross-origin frame. The recorder replaces the value before it leaves the
  page, so card data never reaches Puth or snapshot files (CI artifacts).
- [ ] `flush(commandId)` goes to the recorders of all frames in parallel. Measure the cost per
  frame in the benchmark.
- [ ] **Out of scope**: `<canvas>` content (recorded as an empty element with its size),
  video frames (the poster only).
- [ ] Don't record `<script>` contents. The replay never runs scripts anyway.

## Consistency between keyframes and changes

The invariant: **applying batch _n_ to the state after batch _n−1_ yields the DOM exactly
as it was when batch _n_ was flushed.** A keyframe is the state at its own flush.

- [ ] **Only the recorder takes keyframes, in one synchronous task:** `takeRecords()`
  (discard pending records, the keyframe covers them), serialize, send. No page code runs
  inside that task, so no change can fall between the observer's queue and the keyframe.
  Puth never serializes the DOM itself: a CDP snapshot (`DOMSnapshot.captureSnapshot`)
  can't clear the observer's queue at the same moment.
- [ ] The observer is installed at document start and keeps running. Keyframes are taken at
  `DOMContentLoaded`, on the first flush of a document that has none, when the changes since
  the last keyframe grow too large, on buffer overflow, and on `resync()` from Puth.
- [ ] Serializing reads only native DOM properties (isolated world), so it runs no page code.
- [ ] **Batches carry current state, not the record history.** Records arrive after the fact,
  so at each flush:
  - removed nodes are dropped unless they are connected again
  - added nodes, including known nodes added again, are serialized fully as they are now
    (the observer stops seeing a detached node's changes after the next microtask)
  - changed attributes and text carry their current value, never `oldValue`
  - parents whose children changed carry their complete current list of child ids, with new
    nodes inline. This covers moves and order without anchors to nodes that may not exist
    yet. Measure the cost on long lists; switch to finer ops only if the benchmark requires it.
  - form values, CSS sheets and scroll positions are reconciled in the same task
- [ ] Every flush (timer, `flush(commandId)`, `pagehide`) is one task and marks one point in time.
- [ ] Sequence numbers per document start at 0 with the first keyframe. Puth checks they have
  no gaps; on a gap it marks the document incomplete and calls `resync()`.
- [ ] Each frame has its own recorder, document id and sequence; the parent's keyframe
  references the frame's document id.
- [ ] **Verification mode** (tests only): after each flush the recorder also sends a full
  serialization. The test rebuilds the state from the keyframe and batches and compares.
- [ ] **Fuzz fixture**: random adds, moves, removes, re-adds of detached nodes changed while
  detached, attribute and text changes, form values set from code and `insertRule`, mixed
  with flushes, all checked in verification mode. Run it in phase 0.

## Batching, flushing and attribution

- [ ] Batch changes in the recorder and send at most once per animation frame, or after
  50 ms when the page doesn't render (background or headless).
- [ ] `flush(marker)` sends the pending batch at once, including the form-value and CSS
  reconciliation, and tags it with the marker. Puth calls it through `Runtime.evaluate` in
  the recorder's context.
- [ ] **After** of a command: make the post-action round trip in `PageStability` (see
  `dev/specs/navigation-timing.md`) call `flush(commandId)` instead of evaluating `0`.
  Binding events from the renderer arrive before that evaluate's response, so everything
  the action changed synchronously is attributed to it, without an extra round trip.
- [ ] **Before** of a command: the state after the last batch received before it started.
  A flush at command start would make it exact, but costs a round trip per command. Make
  it an option and let the benchmark decide the default.
- [ ] On `pagehide`, flush synchronously. The binding message leaves before the document is
  torn down, so "click → form submit → navigate" keeps its last changes.
- [ ] Each document gets an id, tied to the navigation's `loaderId` from the navigation spec.
  Every batch carries its document id and a sequence number, so lost or reordered batches
  are detected.
- [ ] Changes that happen between commands (timers, responses) stay in the timeline. The GUI
  can show them between steps.
- [ ] Record the command's target element: resolve Puth's element handle to its
  `backendNodeId`, resolve that in the recorder's world (`DOM.resolveNode` with
  `executionContextId`) and ask the recorder for the node id. Only for actions, plus the
  click point Puth already computes.

## Limits and recovery

- [ ] Cap the recorder's buffer (number of changes and bytes per batch). When a page goes
  over it (an infinite list, a clock updating every frame), drop the pending changes and
  take a new keyframe instead.
- [ ] Take a new keyframe when the changes since the last one exceed a share of its size
  (start with 50 %). This also keeps seeking in the GUI fast.
- [ ] A gap in the sequence numbers or a crashed renderer marks the document as incomplete.
  The next keyframe repairs it.
- [ ] Per-context option `snapshot.dom: true | false` to turn the recorder off. Frames keep
  working without it.
- [ ] Option to mask input values (`type=password` masked by default).

## Resources for the replay

- [ ] Record response bodies for the resource types the replay needs: `stylesheet`,
  `font`, `image`. Keep using the existing hash deduplication (`contentHash`,
  `contentReference`) and add a size limit per body and per context.
- [ ] Bodies of other types stay governed by the network tab item in the roadmap.

## Replay in the GUI

- [ ] Render into an iframe with `sandbox="allow-same-origin"` and **without**
  `allow-scripts`: nothing from the page runs, and the GUI can still build its DOM.
- [ ] The iframe loads a fixed page under a **service worker** scope. The service worker
  answers the iframe's requests, including cross-origin ones, from the recorded responses by
  URL, and returns `404` for unknown URLs (no network fallback, so replays don't change after
  the fact). The DOM keeps its original URLs. A prototype verified this in Chrome 157,
  including cross-origin fonts without `Access-Control-Allow-Origin` (a synthesized
  `Response` is not opaque). The setup that works, in this order:
  1. Register `/__replay/sw.js` with scope `/__replay/`; the worker calls `skipWaiting()` and
     `clients.claim()`.
  2. Wait until the registration's worker is `activated` (`statechange`). Don't use
     `navigator.serviceWorker.ready`: it never resolves when the GUI page is outside the scope.
  3. Hand the recordings to the worker and wait for its acknowledgement.
  4. Create `<iframe sandbox="allow-same-origin" src="/__replay/frame.html">` and wait for
     its `load` event. Building earlier writes into the initial `about:blank`, whose
     requests escape and whose DOM is replaced.
  5. Check `iframe.contentWindow.navigator.serviceWorker.controller`; if it is `null`, use the
     fallback below.
  6. Insert `<base href>` (the recorded document URL) first, in the same task as the rest of
     the tree. Inserted in a later task, relative URLs resolve against `frame.html` and
     silently reach the GUI server.
- [ ] **Nested frames** (verified with a Stripe-like cross-origin frame): a recorded iframe
  becomes another replay frame, `sandbox="allow-same-origin"` with
  `src="<GUI origin>/__replay/frame.html?frame=<id>"`. Wait until it loaded, then build the frame's
  own keyframe into it with its own `<base>`. It is controlled by the same service worker, so
  its stylesheets and fonts come from the recordings.
  - **Who rewrites:** the GUI's replay builder, never the recorder or Puth. The recording keeps
    the real `src`. The builder sets the replay URL while the element is still detached (a
    detached iframe doesn't navigate), and does the same for later changes to an iframe's `src`
    or `srcdoc`: the real URL is never applied to an inserted iframe.
  - **Which iframe shows which document:** Puth links them, because the app's recorder can't see
    into a cross-origin frame. It maps the frame's owner (`DOM.getFrameOwner`) to the recorder's
    node id and stores a `dom-frame` packet (`parent document, node id → child document`). No
    marker attribute goes into the recorded DOM.
  - When the frame navigates (for example to a 3-D Secure page), it gets a new child document;
    the replay rebuilds the content of the same replay frame instead of navigating it.
  Two traps:
  - Keeping the original `src` navigates the nested frame to the real site: a cross-origin
    navigation is never seen by the replay's service worker.
  - URLs the replay inserts itself must be absolute GUI URLs. A relative
    `/__replay/frame.html` resolves against the recorded `<base>` and goes to the app's origin.
- [ ] Keep replay frames in place: the sandbox blocks scripts and form submission, but links
  can still navigate the frame. Cancel link clicks from the GUI (same origin, so it can listen
  inside the frame), and strip `<meta http-equiv="refresh">` and `<base target>` when building.
- [ ] Setups that don't work: a `blob:` URL frame, which is how the old preview loaded snapshots
  (never controlled in Chrome 157, not even with the GUI page in scope; verified), `srcdoc` with
  the GUI page outside the scope (it inherits the parent's controller, which is none),
  `about:blank` (never controlled in Chrome 157), and
  `sandbox=""` (opaque origin: not controlled, and the parent can't read it). Without a
  sandbox, scripts and inline handlers run.
- [ ] The worker passes only `/__replay/frame.html` to the network, not the GUI's whole
  origin, so wrongly resolved relative URLs get `404` instead of reaching the GUI server.
  Recordings whose origin is the GUI's own origin need a decision (they collide).
- [ ] Look up recordings by the full absolute URL, including the query string (versioned
  assets like `app.css?id=…`). When the same URL was recorded several times with different
  bodies, answer with the last response recorded before the point being shown. For fonts,
  images and stylesheets with no recording before that point, use a later one: browsers fetch
  font subsets (`unicode-range`, as Google Fonts splits them) only when text needs them, so a
  replay can ask for a subset the test fetched later or never.
- [ ] Third-party origins (Google Fonts, CDNs) work like the app's own: the service worker
  answers by URL whatever the origin (verified with `fonts.googleapis.com` CSS and
  `fonts.gstatic.com` subsets). Offer an option to leave third-party bodies out of snapshot
  files, for size and for commercial fonts that shouldn't end up in CI artifacts.
- [ ] Limitation: fonts added from JS with the `FontFace` API (`document.fonts.add`) appear in
  no stylesheet and expose no URL, so the replay can't load them. Measure how common this is
  before handling it (for example by matching font requests to `FontFace` families).
- [ ] Responses Chrome served from its cache still need a recorded body; reuse the earlier
  recording of the same URL in the context.
- [ ] Mixed content: when the GUI runs over `https` and the recording has `http` URLs, Chrome
  blocks scripts and styles and upgrades images to `https` before the service worker sees
  them. Look up an upgraded URL under its `http` form too, or serve the GUI over `http` on
  loopback (the default).
- [ ] Keep recordings in Cache Storage (written by the page, read by the worker), not only in
  the worker's memory: an idle worker can be stopped and loses them.
- [ ] Fallback when the frame isn't controlled (no secure context, for example a LAN IP, or
  `controller` is `null`): show the frame view. A blob URL rewrite (`src`, `srcset`, `href`, CSS
  `url()`) is optional and must carry `<meta http-equiv="Content-Security-Policy"
  content="default-src blob: data:; style-src blob: data: 'unsafe-inline'">`, so a URL it misses
  is blocked instead of loaded. Say in the GUI that the replay may be incomplete.

### Offline, without Puth running

Verified in the prototype (`offline-check.mjs`): with the server stopped, an open GUI replays a
new snapshot, and with an app-shell worker the GUI also reloads and replays, with no network use.

- [ ] The worker produces `frame.html` itself; replays never need the server. The server's copy is
  only the fail-closed page an uncontrolled frame gets.
- [ ] One worker with scope `/` handles the GUI's own files and the replay, telling them apart by the
  requesting client. Precache the Vite build (generated file list, for example with
  `vite-plugin-pwa`); `index.html` network first so new Puth versions update the GUI, hashed assets
  from the cache.
- [ ] Re-registering when the server is gone must not break the GUI: fall back to the existing
  registration.
- [ ] Keep dropped and received recordings in Cache Storage, which also gives an offline list of
  recent snapshots. Request `navigator.storage.persist()`; without it the browser may evict them.
- [ ] Limits to document: offline only works on an origin (host and port) where the GUI ran before;
  `file://` never works. For machines that never ran Puth (a downloaded CI artifact), decide
  between a static command (`npx @puth/gui`) and a hosted GUI. Snapshots stay local either way,
  because dropped files are read in the browser.
- [ ] The GUI must open without a reachable Puth API and websocket (snapshot-only mode).

### No request leaves the replay

A controlled replay document can't reach the network, because the service worker answers every
request. The leaks come from documents that aren't controlled, and from connections a service
worker never sees. Verified with a trap that every host except `localhost` resolves to, counting
raw TCP connections (`leak-check.mjs` in the prototype):

| Case | Without the measures below | With them |
| --- | --- | --- |
| Normal replay | nothing | nothing |
| Frame not controlled (created before the worker is active) | app, Google Fonts and Stripe contacted | nothing; every load blocked by the policy |
| Hard reload (Shift+F5) | nothing; the frame stays controlled | nothing |
| Nested frame with its real `src` | Stripe contacted | navigation blocked, but a TLS connection to Stripe still opened |

- [ ] **Fail closed:** the server sends `frame.html` with `Content-Security-Policy: default-src
  'none'; frame-src 'none'; form-action 'none'; base-uri 'none'`. The service worker answers the
  `frame.html` navigation itself and replaces it with the replay policy. A frame the worker didn't
  answer therefore can't load anything.
- [ ] **Replay policy** (set by the worker): `default-src * data: blob:; style-src * data: blob:
  'unsafe-inline'; script-src 'none'; object-src 'none'; frame-src 'self'; form-action 'none';
  connect-src 'none'; worker-src 'none'; manifest-src 'none'`. Everything it allows is still
  answered by the worker. Inline styles are safe because no script runs.
- [ ] **Decide by client, not by URL:** the GUI page's own requests pass through the worker to the
  network; any request from a replay document to the GUI's origin gets `404`.
- [ ] **What no policy covers:** an iframe that starts navigating to a real URL opens a TLS
  connection before the policy blocks it, which leaks the host name. The builder's `src` rewrite
  is the only protection here (a `src` set on a detached iframe opened no connection). Also strip
  `<link rel=preconnect|dns-prefetch|prerender>` and speculation rules, and set
  `<meta http-equiv="x-dns-prefetch-control" content="off">` in `frame.html`.
- [ ] **GUI test (CI):** run the replay with every host mapped to a trap
  (`--host-resolver-rules="MAP * 127.0.0.1:<trap>, EXCLUDE localhost"`) and fail on any connection,
  with Chrome's background services switched off. Fixture: every URL-bearing feature (`src`,
  `srcset`, `poster`, `data`, `background`, `ping`, `xlink:href`, `<source>`, `<track>`,
  `<input type=image>`, `<object>`, `<embed>`, all `<link rel>` types, `<meta refresh>`, style
  attributes, CSS `@import`/`url()`/`image-set()`/`@font-face`, SVG `<image>`/`<use>`/`<feImage>`,
  `<script src>`).
- [ ] **In the GUI:** after building, check the replay document's resource timing for entries of
  another origin without `workerStart`, and warn when one appears.
- [ ] Build the DOM from the nearest keyframe and apply changes up to the selected point.
  Moving forward step by step applies only the new changes; jumping back starts from a
  keyframe.
- [ ] **Builder performance:**
  - Build a keyframe into a detached tree with the replay document's `createElement`, then insert
    it once (after `<base>`). Benchmark against an HTML string through the native parser with
    ids mapped by a `TreeWalker` afterwards.
  - Rewrite attributes (iframe `src`/`srcdoc`, `meta[http-equiv=refresh]`, `base[target]`) while
    copying them, through one `Set` lookup per attribute, not in a second pass.
  - Node ids are consecutive integers: keep `nodes[id]` in an array.
  - Apply all writes of the batches up to the target first, then everything that needs layout
    (scroll positions) once.
  - Child lists: compare the new list with the current children and move only what changed. Move
    iframes with `moveBefore()` where available, so the nested replay frame survives; otherwise
    rebuild that frame.
  - Keep an undo log (old values and child lists) while applying, so stepping back is cheap.
    Jumps rebuild from the nearest keyframe.
  - Coalesce fast step changes (hovering, scrolling through steps) to one per animation frame.
  - Load `frame.html` once per replay frame and rebuild inside it when the recorded document
    changes. Keep nested frames while their iframe node exists.
  - Decode packets, resolve the string table and index batches by step in a Web Worker. The main
    thread only runs DOM operations.
  - Optionally use two replay frames for the Before/After of one step.
- [ ] Restore form values, scroll positions and the top layer after applying changes.
- [ ] Size the iframe to the recorded viewport and scale it to fit the preview.
- [ ] Highlight the command's target element and click point.
- [ ] Before/After/Latest switch between DOM and frame views (the `SnapshotMode` enum in
  `workspaces/core/src/Types.ts` already has `FRAME` and `DOM`). Default to DOM when a
  recording exists, frames otherwise (v1 files, pages with canvas content).
- [ ] Known difference to document: the replay evaluates media queries with the GUI
  browser's settings (`prefers-color-scheme`, reduced motion), not the test browser's emulation.

## File format

- [ ] New packet types: `dom-keyframe`, `dom-changes`, `dom-document` (start and end of a
  document, with url, viewport and how it ended), `dom-frame` (which iframe element shows which
  child document, written by Puth).
- [ ] Bump `SNAPSHOT_VERSION` to 2. The GUI keeps reading version 1 files and shows frames for them.
- [ ] Encoding: msgpack like the other packets; repeated strings (tag names, attribute
  names, class names) go through a per-document string table.
- [ ] Update the import validation in the GUI and `SnapshotRetention` limits.

## Benchmarks (gate for every phase)

Extend `dev/benchmarks/recording.ts` (it already compares against another checkout with `--src`):

- [ ] Fixtures in `dev/fixtures`:
  - small static page
  - large DOM (about 10,000 nodes)
  - churn: a list re-rendering and a clock updating on every frame
  - CSS-in-JS with many `insertRule` calls
  - form-heavy page with many inputs
  - multi-step flow with form submits and navigations
- [ ] Run each fixture with `snapshot.dom` off, on, and with the flush at command start.
- [ ] Metrics:
  - command latency p50/p95 (already measured)
  - recorder main-thread time per command in the page: sum and maximum, from
    `performance.now()` around the observer callback, flush and keyframe
  - long tasks caused by the recorder (`PerformanceObserver` for `longtask`)
  - recording bytes per command and per context; keyframe count
  - Puth server CPU time and memory (memory is already measured)
  - GUI: time to show a step, both forward one step and jumping from far away
- [ ] Budgets to confirm in phase 0, then enforce:
  - p95 command latency at most 5 % (or 2 ms) above `snapshot.dom` off
  - no recorder task over 50 ms on the large DOM fixture, except the keyframe
  - recording size per command at most that of the screencast frames for the same run
  - GUI step switch under 50 ms on the large DOM fixture
- [ ] Results go into the PR description of each phase.

## Phases

- [ ] **Phase 0: prototype and decision.** A minimal recorder (keyframe and `childList` /
  `attributes` / `characterData`) behind a flag, plus the benchmark fixtures and metrics.
  Benchmark it against [rrweb](https://github.com/rrweb-io/rrweb)'s recorder (MIT; handles
  CSSOM, inputs, shadow DOM, but runs in the main world and has been in a 2.0 alpha for a
  long time). Decide build vs rrweb and fix the budgets.
- [ ] **Phase 1: recorder.** Everything under "Recording in the page", "Batching, flushing
  and attribution" and "Limits and recovery". Packets are stored but not yet shown.
- [ ] **Phase 2: replay.** Service worker, iframe, keyframe and change application, DOM/frame
  switch, target highlight. Resource recording.
- [ ] **Phase 3: format and rollout.** File format v2, GUI import, retention limits,
  documentation (`workspaces/docs/guide/screenshots-and-debugging.md`), Changesets for `puth`
  and `@puth/gui`. Decide whether `snapshot.dom` defaults to on, based on the benchmarks.

## Tests

- [ ] Recorder unit tests in the browser: each change type, form values without events,
  `insertRule`, shadow roots, top layer, buffer overflow leading to a keyframe.
- [ ] Attribution: an action's synchronous changes land in its "after"; a change from a
  timer lands between steps.
- [ ] Navigation: changes before a form submit are kept; the new document starts with a keyframe.
- [ ] Replay in the GUI tests (`workspaces/puth/test/gui`): stylesheet and font loaded from
  recorded responses, unknown URL gives `404`, no script runs, scroll and values restored.
- [ ] Version 1 snapshot files still open.
