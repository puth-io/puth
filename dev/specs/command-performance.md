# Command performance

Make Puth's commands faster, and compare them with Playwright and Cypress doing the same work. Agreed on 2026-11-23,
for the next session. Nothing is built yet.

Order: a repeatable benchmark first, then the improvements against it, then the comparison.

## What we measured (2026-11-23, at `430e3c8`)

The question was whether a click of 69 ms and an `assertSee` of 39 ms are reasonable. The demo shop's recorded run
had clicks of 60 to 119 ms, `assertSee` of 39 and 105 ms, `type` of 116 to 151 ms.

Setup: `puth-dev-node` container, 8 cores, headless Chrome, `LocalPuthClient` in the same process (no HTTP between
client and Puth), the demo shop, the same command 60 times after 20 warm-up runs, every CDP `send` wrapped. CDP calls
run mostly one after another, so a call's time is the time until the next one starts. Parallel ones blur a little.

| Median total | Click, no pause | Click, 200 ms pause | `assertSee`, no pause | `assertSee`, 200 ms pause |
| --- | --- | --- | --- | --- |
| Snapshot off | 54.8 ms, 33 calls | 53.7 ms | 2.4 ms, 24 calls | 18.4 ms |
| Default (snapshot + DOM) | 63.3 ms, 37 calls | 54.1 ms | 2.9 ms, 25 calls | 22.9 ms |

| Mean per command, default, 200 ms pause | Click | `assertSee` |
| --- | --- | --- |
| Recorder flush | 4.9 ms | 4.0 ms |
| Actionability check, with its 20 ms sample | 22.1 ms | |
| Other CDP calls | 23.4 ms (30 calls) | 21.7 ms (24 calls) |
| Target lookup, only its `callFunctionOn` | 1.1 ms | |
| Puppeteer's `IntersectionObserver` check | 2.3 ms | |
| Mouse events | 2.5 ms | |

Finding an element alone, 200 ms pause:

| | Median | CDP calls |
| --- | --- | --- |
| Now: `waitForSelector`, then `$$` | 16 to 19 ms | 21 |
| `waitForSelector` only | 8.5 to 10 ms | 8 |
| `$` only | 5.6 to 7.4 ms | 4 |
| Puppeteer's `element.click()` on a handle | 11.4 ms | 8 |
| One `Runtime.evaluate` | 2.6 ms | 1 |

What follows from it:

- A CDP call costs far more after the browser was idle than in a tight loop: the same `assertSee` takes 2.4 ms without
  pauses and 18.4 ms with them. A benchmark without pauses flatters every version and hides the number of calls.
- The number of sequential calls matters most. `firstOrFail` waits for the selector, then fetches all matches again
  and uses the first (`findAll` and `findOrFail` in `shims/Browser.ts`).
- The 20 ms sample in `actionabilityProblem` is fixed, for every action.
- DOM recording is not the main cost, but the numbers don't agree on how much it is: +0.4 ms with pauses, +8.5 ms
  without. The earlier claim that the target lookup costs 0.2 to 0.6 ms at p50 (message of `c3a1ab9`) came from clicks
  without pauses in another setup. In one trace, the lookup's calls (`describeNode`, `resolveNode`,
  `callFunctionOn`) took about 4 ms.

Not measured: first-time costs (each command of a real test runs once), HTTP between a remote client and Puth, the PHP
and Java clients, frames on, large pages, `type`, navigation.

## 1. Benchmark

- [ ] `dev/benchmarks/commands.ts`, next to `recording.ts`, with `--src` to compare checkouts (see `dev/TESTING.md`)
- [ ] Commands: `click`, `type`, `select`, `check`, `assertSee`, `assertVisible`, `waitForText`, `visit`
- [ ] With and without a pause between commands, and a scenario that runs each command once on a fresh page
- [ ] Snapshot off, DOM off, default, frames; local and remote client
- [ ] Report p50, p95 and the number of CDP calls per command. The call count doesn't depend on the machine, so it
  is the number to assert on if this ever becomes a test.
- [ ] Alternate the variants within one run instead of measuring one after the other; the noise between runs was as
  large as the differences

## 2. Improvements

- [ ] **Look up directly first.** Try `$` (or `$$` where all matches are needed) and fall back to `waitForSelector`
  only when nothing is found. Saves up to 17 calls, about 10 ms, per lookup. Check: selector lists, `>>>`, XPath and
  text selectors, `visible` and `hidden` states, frames (`this.site`), the messages of failing lookups, and that the
  waiting path keeps the same timeout.
- [ ] **Run the target lookup during the 20 ms sample**, not after it. Expected to hide about 4 ms per action. The
  element can still be replaced until the sample ends, then the lookup has to run again for the new element.
- [ ] Fetch only the first match in `firstOrFail`, also on the waiting path
- [ ] Read `innerText` and similar in the call that finds the element, where a retry stays correct
- [ ] Then look at what remains: handle transfers between worlds (`describeNode`, `resolveNode`, `releaseObject`)
  and Puppeteer's own checks in `element.click()`, some of which repeat `actionabilityProblem`

Keep:

- The 20 ms sample protects against clicking moving elements. Two animation frames would take about as long.
- Actions never run again once they reached the page; `test/flake-resistance.test.ts` has to stay green.
- The recorder's flush at the start of each command. It is also page stability's round trip.

Guess, to be replaced by numbers: clicks around 40 ms, `assertSee` around 12 ms, with pauses.

## 3. Comparison with Playwright and Cypress

Only fair if each tool does the same work, so say for every row what the tool did.

- [ ] Same page (a fixture without timers or network), same Chrome binary and flags where the tool allows it, same
  machine, headless, alternating runs, no retries needed
- [ ] The same steps: visit, click, type, select, check, assert text, assert visible, click that navigates
- [ ] Two modes, reported separately:
  - without recording: Puth with snapshots off, Playwright without trace, Cypress without video and with
    `numTestsKeptInMemory: 0`
  - with recording: Puth's default, Playwright with trace (`snapshots: true`, `screenshots: false`), Cypress's
    command log with DOM snapshots
- [ ] Per command (p50, p95) and per whole test, because the tools start and wait differently. Also the cold start
  until the first command, and the size of what was recorded.
- [ ] Puth through a real client: the TypeScript client, and PHP, because that is what users run. Playwright and
  Cypress in their own runners.
- [ ] Verify against each tool's current documentation before relying on it, and write the differences next to the
  results:
  - how each one decides that an element is stable, and what else it checks before acting
  - whether events are native input (Puth and Playwright over CDP) or dispatched from JavaScript in the page (Cypress)
  - where the test runs: next to the browser process (Puth, Playwright) or inside the browser (Cypress)
  - what a retry costs, and what timing each tool reports itself
- [ ] Setup in a container of its own, not in the Puth packages: `dev/benchmarks/compare/`, dependencies not in the
  root workspaces. Pin the versions and report them.
- [ ] Network: browser and binary downloads of Playwright and Cypress probably need hosts the sandbox blocks. Use
  the existing Chrome where possible, otherwise ask the user to allow the hosts. `.npmrc` has `ignore-scripts` and
  `min-release-age`, so Cypress's binary needs an explicit install step.
- [ ] Publish numbers only with the method, and only after someone else could rerun them

## Open questions

- Is the comparison for us, or for the docs or a blog post? The second needs stricter wording and a rerunnable setup.
- Which clients count as "Puth" in the comparison?
