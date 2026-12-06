# Go client: what is left

The Go client (`workspaces/clients/go`, module `go.puth.io`), its Laravel Go integration
(`workspaces/clients/go/laravel`, module `go.puth.io/laravel`, package `puthlaravel`) and
the example (`workspaces/clients/go/examples/laravel`) are built, tested in Compose
and CI, documented and released; `AGENTS.md` describes the release. The rules of each
part are in the header comments of `puth.go`, `portal.go` and `laravel/laravel.go`. This
file lists what was left open.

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
