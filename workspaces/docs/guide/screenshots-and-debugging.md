---
title: Screenshots and debugging
description: Save screenshots and inspect recorded test failures.
sdks: [java, js, rust, go]
---

# Screenshots and debugging

Use a screenshot to capture a single view of the page. Use a Puth snapshot when you need the recorded commands, console output and errors as well.

## Save a screenshot

<SdkContent sdk="laravel">

Use Laravel's named screenshot wrapper:

```php
$browser->screenshot('checkout', ['fullPage' => true]);
```

This writes `tests/Browser/screenshots/checkout.png` on the PHP test runner. For automatic failure screenshots and console logs, see [Laravel test artifacts](./laravel-debugging).

</SdkContent>

<SdkContent sdk="php">

Use the low-level PHP screenshot call and save its response stream:

```php
$image = $browser->_screenshot(['fullPage' => true]);
file_put_contents('checkout.png', (string) $image);
```

The standalone client does not assign a filename or save screenshots automatically.

</SdkContent>

<SdkContent sdk="java">

`browser.screenshot()` returns the image as a `byte[]`, declared as `Object`. Save it yourself:

```java
byte[] image = browser.screenshot(Map.of("fullPage", true));
Files.write(Path.of("checkout.png"), image);
```

The client does not assign a filename or save screenshots automatically.

</SdkContent>

<SdkContent sdk="js">

`browser.screenshot()` returns the image as bytes. Save it yourself:

```ts
import { writeFile } from 'node:fs/promises';

await writeFile('checkout.png', await browser.screenshot({ fullPage: true }));
```

The client does not assign a filename or save screenshots automatically.

</SdkContent>

<SdkContent sdk="rust">

`browser.screenshot()` returns the image as bytes. Save it yourself:

```rust
let image = browser.screenshot_with(json!({ "fullPage": true })).await;
std::fs::write("checkout.png", image).expect("the screenshot could not be saved");
```

The client does not assign a filename or save screenshots automatically.

</SdkContent>

<SdkContent sdk="go">

`browser.Screenshot()` returns the image as bytes. Save it yourself:

```go
image := browser.ScreenshotWith(map[string]any{"fullPage": true})
if err := os.WriteFile("checkout.png", image, 0o644); err != nil {
	t.Fatal(err)
}
```

The client does not assign a filename or save screenshots automatically.

</SdkContent>

`fullPage` captures the whole scrollable page; omit it to capture the viewport. Screenshots are not supported on iframe-scoped browsers. `$browser->fitContent()` changes the viewport to fit the document, which can also change a responsive layout.

## Replay a captured test

Open the local GUI at `http://localhost:7345` and drop a `.puth` file into it to inspect the captured run. Step through commands and compare the viewport with the console output and errors.

![A snapshot of a failed test opened in the GUI, with the failing step selected](/assets/image/puth-replay.png)

Imported snapshots are listed under **Local snapshots** in the side rail, apart from the tests of a connected instance. The GUI needs no connection to open them.

### The recorded DOM

With snapshots enabled, Puth records the DOM of each page and of every frame in it, also frames of other sites and frames in frames: a full copy when a document loads, then the changes, sent by the page at the start of every command. Selecting a step shows its page rebuilt from that recording, **Before** as it was when the step started and **After** as it was when the next step on the same page started. Unlike a screenshot this is exact, because it does not depend on when the browser painted. A step that acted on an element, like a click or typing, marks that element in both, and mouse actions also mark where they pressed.

The rebuilt page runs no scripts and loads nothing from the network: stylesheets, fonts and images are served from the recording, also when the application is gone, so an imported snapshot looks the same on any machine. Values in password fields and card number fields (`autocomplete="cc-…"`) are masked before they leave the page, and so is every typed value in a frame whose origin differs from a page above it, like a payment form.

Web components are recorded with their open shadow roots and the stylesheets they adopt, and modal dialogs and open popovers show in the top layer as they did on the page.

Some content is not part of the recording and shows up empty or unstyled: `<canvas>` drawings, video frames, and closed shadow roots. A shadow root that an element other than a custom element attaches after it was recorded is only seen once something else about that element changes. Media queries follow the browser the GUI runs in. Record frames for such pages.

### Recorded frames

Frames are the pictures Chrome paints. They are off by default; turn them on with the context option `frames`, or for a part of a test with `enableFrames()` and `disableFrames()`. A step then offers **Frame** next to **DOM**. In Laravel tests, use the [`PuthEnableFrames` trait](./laravel#recorded-frames).

```php
$context = \Puth\Context::create('http://127.0.0.1:7345', ['snapshot' => true, 'frames' => true]);
$context->disableFrames();
```
```java
@RegisterExtension
PuthExtension puth = PuthExtension.create().context("frames", true);

@Test
void records_frames(Browser browser, Context context) {
    context.disableFrames();
}
```
```ts
test.override({puthOptions: {context: {frames: true}}});

test('records frames', async ({browser, puth}) => {
    const session = await puth.session();
    await session.context.disableFrames();
});
```

Set `dom` to `false` to record no DOM.

<SdkContent sdk="rust">

In Rust, recording is on for every context, and these are options of a [context of your own](./rust#without-the-attribute): `Context::create(url).option("frames", true)`.

</SdkContent>

<SdkContent sdk="go">

In Go, recording is on for every test, and `puth.Snapshot(false)` turns it off. The client cannot set the `frames` and `dom` options of a context yet.

</SdkContent>

See [CI/CD and snapshots](./ci-cd) to save failed test snapshots and collect them as artifacts. In the examples above, screenshot files are saved by the test process; `.puth` snapshots are saved by the Puth server, which may run on a different machine.
