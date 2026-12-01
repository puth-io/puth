# Navigation timing

Make `PageStability` follow each navigation by its CDP identity instead of timing
heuristics, so calls pause exactly as long as a navigation needs and the GUI can show
navigations as events.

## Current state

`workspaces/puth/src/utils/PageStability.ts` tracks the main frame with:

- `Page.frameRequestedNavigation`: a navigation was requested. Because it might never
  load (a download, a `204`), it counts for a fixed `REQUESTED_NAVIGATION_DELAY` of 1000 ms.
- `Page.frameStartedLoading` / `Page.frameStoppedLoading`: the main frame is loading.
  Calls wait for `frameStoppedLoading`, which is roughly `load`, including all images.
- `Page.frameNavigated`: updates the main frame id.
- After an action, one `Runtime.evaluate` round trip receives a navigation the action
  announced late. Later navigations need a wait, an assertion or `timeouts.actionSettle`.

Problems:

- The 1000 ms delay is a guess. A requested navigation that never loads blocks the next
  call for a second, and a slow server can respond after the delay ran out.
- Waiting for `load` is slow on pages with many images or slow third-party scripts.
- Same-document navigations (`pushState`, which Inertia, Livewire `wire:navigate` and SPA
  routers use) are not tracked.
- Times come from `Date.now()`, not from the CDP timestamps of the events.
- Navigations are not recorded, so the GUI can't show which command caused which navigation.

## Goals

- Track each main-frame navigation by its `loaderId` from start to a defined end.
- Remove the fixed delay for navigations that never load.
- Make the "ready" point configurable.
- Record navigations as events for the GUI and the MCP tools.
- Leave the waits and assertions API unchanged. Navigations that start later (timers,
  after a fetch) still need a wait or an assertion.

## Navigation lifecycle

A navigation in the main frame goes through these states:

1. **Requested**: `Page.frameRequestedNavigation` (renderer side, e.g. form submit,
   `location.href`). It has no `loaderId` yet.
2. **Started**: `Page.frameStartedNavigating` (browser side, has `loaderId` and
   `navigationType`). This replaces the requested state.
3. **Committed**: `Page.frameNavigated` with the same `loaderId`. The new document exists.
4. **Ready**: `Page.lifecycleEvent` for that `loaderId` with the configured name
   (`DOMContentLoaded` or `load`). `frameStoppedLoading` stays as a fallback.
5. **Ended without a document**: the navigation is over and the old document stays:
   - `Page.downloadWillBegin` / `Browser.downloadWillBegin` for the frame
   - The main-resource response (`Network.responseReceived` with `requestId == loaderId`)
     has status `204` or `205`
   - `Network.loadingFailed` for the main resource, including when it is aborted
     (`net::ERR_ABORTED`) because another navigation replaced it
   - A newer navigation started (newest `loaderId` wins)

Same-document navigations (`Page.navigatedWithinDocument`) are recorded but don't
pause calls, because there is no new document to wait for.

## Tasks

- [ ] Check that the bundled Chrome emits `Page.frameStartedNavigating` (experimental) with
  `loaderId` and `navigationType`. If not, fall back to the current requested-plus-delay behavior.
- [ ] Enable `Page.setLifecycleEventsEnabled` in `PageStability.track`.
- [ ] Track the pending navigation by `loaderId` with the states above, replacing the
  `loading` / `requestedAt` flags.
- [ ] End navigations on download, `204`/`205`, main-resource failure and replacement
  instead of waiting `REQUESTED_NAVIGATION_DELAY`. Keep the delay only between
  *requested* and *started*, where no `loaderId` exists yet. Measure how long that gap is
  in practice and lower the delay.
- [ ] Add a per-context option for the ready point:
  `navigation.waitUntil: 'commit' | 'domcontentloaded' | 'load'`. The default stays `load`.
  Expose it through `@codegen` and regenerate the clients.
- [ ] Keep the post-action round trip; it is still what catches late-announced navigations.
- [ ] Handle a `beforeunload` dialog that holds a navigation: the call must not wait for the
  page load timeout while the dialog is open.
- [ ] Back/forward with the back-forward cache: make sure restored pages end the navigation
  (no new `load`), or disable the cache for test contexts on purpose and document it.
- [ ] Use CDP timestamps (`MonotonicTime`) for navigation events and record the wall time
  once per context to convert them.
- [ ] Record navigation events in the snapshot: `loaderId`, url, type (new document,
  same document, reload, back/forward), the command that caused it, start, commit, ready
  and end times, and how it ended (`loaded`, `download`, `no-content`, `failed`, `replaced`).
- [ ] Show navigations in the GUI step list, next to console and network events.
- [ ] Mention navigations in MCP tool results only when they happened, as a short line.

## Tests

Extend `workspaces/puth/test/utils/page-stability.test.ts` (unit, with fake CDP events)
and `workspaces/puth/test/action-settle.test.ts` / `flake-resistance.test.ts` (browser):

- [ ] Form submit that navigates: the next call runs on the new page
- [ ] Link to a download: the next call runs right away, without a 1 s pause
- [ ] Form that responds `204`: the next call runs right away
- [ ] Navigation replaced by a second navigation: waits for the second one only
- [ ] Main-resource failure (connection refused): the call continues and fails on its own
- [ ] `waitUntil: 'domcontentloaded'` with a slow image: does not wait for the image
- [ ] `pushState` navigation: recorded, does not pause
- [ ] `beforeunload` dialog during a navigation
- [ ] `back()` / `forward()` with and without the back-forward cache

## Documentation

- [ ] `workspaces/docs/guide/waiting-and-sync.md`: navigation lifecycle, `waitUntil`, and
  which navigations still need an explicit wait
- [ ] Update the "Browser call behavior" section in `AGENTS.md`
- [ ] Changeset for `puth` and the clients that get the new option
