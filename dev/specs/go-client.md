# Go client: what is left

The Go client (`workspaces/clients/go`, module `go.puth.io`), its Laravel Go integration
(`workspaces/clients/go/laravel`, module `go.puth.io/laravel`, package `puthlaravel`) and
the example (`workspaces/clients/go/workspaces/laravel`) are built, tested in Compose
and CI, and documented. The rules of each part are in the header comments of `puth.go`,
`portal.go` and `laravel/laravel.go`. This file lists what was left open.

## Publishing

Nobody can `go get` the modules yet. What is there:

- The repository `puth-io/go.puth.io` holds the site of `go.puth.io`, served by GitHub
  Pages: a page for each module with a `go-import` meta tag that names the repository and the directory of the module. Each
  module needs a tag of its own, the integration cannot go through the tag of the client:
  Go then looks for the tag `laravel/workspaces/clients/go/v0.1.0`. The directory form
  needs Go 1.25 on the side of the user.
- `release-client-go` in `tag.yml` pushes the tags `workspaces/clients/go/v0.1.0` and
  `workspaces/clients/go/laravel/v0.1.0` for the tag `@puth/client-go@0.1.0` of
  Changesets, after it checked that `laravel/go.mod` requires `go.puth.io` at that
  version (`bin/sync-go-versions.mjs` writes it), and then resolves both modules.
- It is a repository of its own because a repository has one custom domain, and
  `puth-io/puth` uses `puth.io`. Both modules resolve against the live site to a
  pseudo-version of master (`GOPROXY=direct GOPRIVATE=go.puth.io go list -m
  go.puth.io@latest`).
- Tested with Go 1.26, a copy of the repository with both tags and a local server in
  place of the site: both modules resolve at v0.1.0, and the tags `v0.1.0` to
  `v1.0.0-alpha.1` of the repository itself are not taken for versions of the client.

To do:

- The first release is the first run of `release-client-go` past its version check.
  `proxy.golang.org` keeps every version it has seen, so don't try it with a tag that is
  not meant to stay.
- The packages are at 0.0.0 with a minor Changeset, so the first release is 0.1.0.
- The documentation already names `go get go.puth.io`, and the README says "not
  released yet". Remove that with the first release.

## Laravel Go: the cookie jar

`laraveltest.Client.Do` adds every cookie of the client's jar that a request lacks and
keeps the cookies of every response. A browser of `puthlaravel.NewBrowser`, also with
`ActingAs`, avoids the jar by answering every request with a new `client.NewBrowser()`.
`browser.As(client)` cannot: `NewBrowser()` drops the headers and context of the client
it was given, and nothing public sends a request with the settings of a client and
without its jar. So a browser of `As` shares the jar of its client, which the
documentation says. For the same reason the headers and the user of the client that
`puthlaravel.NewBrowser` is given don't count.

To do: ask Laravel for a way to send without the jar, or for the handler of a client.
`As` then needs no rule about `NewBrowser()`, and `puthlaravel.NewBrowser` can take the
settings of its client.

## Not in the Go client yet

- Context options. `Instance` and `Snapshot` are the only ones; `timeouts.actionSettle`,
  `frames` and `dom` cannot be set, and the documentation says so
  (`guide/waiting-and-sync.md`, `guide/screenshots-and-debugging.md`).
- The calls of `api/context.md`, like saving a snapshot file. A test has its context
  without a `Context` type.
- The 14 methods that the generator leaves out, the same as for Rust. It prints them.

## Tests that were not written

- Server: the `browser` of a portal request is tested for the socket
  (`test/portal-socket.test.ts`: two browsers, a clone, a popup). No test asserts it for
  the `ServerRequest` of a call or for the detour header, which share the code.
