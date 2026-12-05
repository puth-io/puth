# Portal exclude list

Let a context name URLs that portal leaves alone although they start with one of its
prefixes, so an endpoint that portal can't serve loads from the network.

## Current state

Portal matches a request by the start of its URL only (`supports.portal.urlPrefixes`):

- `Context.portalPatterns()` turns each prefix into a pattern for `Fetch.enable`, so
  Chrome pauses only those requests.
- `Context.portalShouldHandleRequest()` checks the prefixes again for a paused request
  and returns its path. A request that matches none is continued with
  `Fetch.continueRequest` in `handleRequestPaused()`.

Problems:

- A response is delivered once and whole, so server-sent events, other streamed
  responses and long polling fail through portal (see "Limits" in
  `workspaces/docs/guide/portal.md`).
- The only way out is to keep such an endpoint outside every prefix: another origin, or
  several narrow prefixes that together leave its path out. The Rust client and the
  Laravel test case use the application URL as their only prefix, so for them it means
  another origin, which the application under test usually does not have.

## Goals

- Name URLs of the application that portal does not answer.
- Excluded requests go to the network untouched, as requests outside the prefixes do.
- No change for contexts that set no exclude list.

Not a goal: making portal stream. WebSockets need nothing, they are not intercepted.

## Option

`supports.portal.exclude`: a list of URL prefixes, in the form of `urlPrefixes`.

```json
{ "supports": { "portal": {
    "urlPrefixes": ["https://app.test"],
    "exclude": ["https://app.test/events", "https://app.test/broadcasting/"]
} } }
```

A request is handled by portal when it starts with a prefix and with no exclude entry.
Like the prefixes, the list is set when the context is created and cannot change later.

Prefixes, not patterns: it is what `urlPrefixes` already is, and what an endpoint to
exclude looks like. The query string is part of the URL, so `…/events` also covers
`…/events?channel=1`. An entry that no prefix covers has no effect.

## Server

- `portalShouldHandleRequest()` returns `false` when the URL starts with an exclude
  entry. `handleRequestPaused()` then continues the request, which is the existing path.
- `portalPatterns()` stays as it is. `Fetch.enable` has no negative patterns, so an
  excluded request is still paused and continued. That costs one CDP round trip per
  request, which a long-lived request does not notice.
- An excluded request must not enter the queue of a call stack, the portal socket or a
  handoff, and gets no `psuri`. This holds when the check stays where it is, before
  `stack.onPortalRequest()`.
- Validate the option like `urlPrefixes`: anything that is not an array of strings is
  ignored.
- Update the header comment of the portal rules in `Context.ts`.

Tests in `workspaces/puth/test`, next to `portal-pages.test.ts`:

- An excluded URL is served by the network while its sibling paths go through portal.
- An excluded server-sent event stream delivers its events one by one to the page.
- An exclude entry also applies to pages that a page opened, and during a handoff.
- A context without the option behaves as before.

## Clients

The server option works from every client that passes context options. Each
integration that sets the prefixes for the user needs a way to add to the list:

| Client | Today | Proposed |
| --- | --- | --- |
| Laravel (PHP) | `requestInterceptionUrlPrefixes()` returns `[APP_URL]` | `portalExcludedPaths(): array`, paths of the application, joined to the base URL |
| Spring Boot | options map of `PuthPortalExtension` | nothing new, `exclude` goes into the map |
| Rust | `.portal(url, handler)` | `.portal_except(paths)` on `CreateContext`, paths joined to the portal URL |
| Laravel Rust | `#[puth::test]` with an `Application` | see open questions |
| PHP, Java, JS | options array or map | nothing new |

Paths in the integrations, URLs on the wire: the integration knows the application URL,
and a test should not repeat it.

## Documentation

- `guide/portal.md`: replace "Portal … has no list of exceptions" and the two
  workarounds in "Keep these requests out of portal" with the option, per client.
- `guide/laravel.md`, `guide/rust.md`, `guide/laravel-rust.md`, `guide/spring-boot.md`:
  one example each where the integration has its own way to set it.
- Changesets for `puth` and the PHP client. The Rust crate is released by hand, with
  `puth-macros` in the same version.

## Open questions

- **Laravel Rust syntax.** The attribute passes its arguments on to `#[laravel::test]`,
  so an argument of its own (`#[puth::test(portal_except = ["/events"])]`) has to be
  taken out before. The alternatives are a setting the application reads in its test
  configuration, or a call inside the test before its first browser, which is when the
  context is created.
- **Names.** `exclude` on the wire, `portalExcludedPaths()` in Laravel and
  `portal_except()` in Rust are proposals.
- **Who serves an excluded request.** With the application answering inside the test,
  nothing listens on its URL. The test has to start a server for the excluded paths, or
  the exclude list only helps applications that also run as a server. Decide whether the
  integrations should help with that, or the docs should just say so.
- **Patterns later?** If a prefix turns out to be too coarse (a path parameter in the
  middle of the URL), `*` could be allowed in an entry without breaking prefixes.
