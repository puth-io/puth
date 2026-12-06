import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clientCall, clientSidebar, codeLanguage, contentSdk, isHiddenFor, hasOwnExamples, pageSdk, pageSdks, sdkFromUrl, sdkHref, sdkParam } from '../.vitepress/lib/sdk.ts';

const base = 'https://puth.io/guide/cookies?sdk=php';

test('direct URLs choose the SDK; missing and unknown values default to Laravel', () => {
  assert.equal(sdkFromUrl(new URL(base)), 'php');
  assert.equal(sdkFromUrl(new URL('/guide/cookies', base)), 'laravel');
  assert.equal(sdkFromUrl(new URL('/guide/cookies?sdk=cobol', base)), 'laravel');
});

test('navigation preserves SDK, fragments and unrelated parameters', () => {
  assert.equal(sdkHref('/guide/browser-basics#work-inside-an-iframe', 'php', base), '/guide/browser-basics?sdk=php#work-inside-an-iframe');
  assert.equal(sdkHref('/api/browser?other=value#cookies', 'php', base), '/api/browser?other=value&sdk=php#cookies');
  assert.equal(sdkHref('#delete-a-cookie', 'php', base), '/guide/cookies?sdk=php#delete-a-cookie');
});

test('explicit SDK links take precedence over the current SDK', () => {
  assert.equal(sdkHref('/guide/cookies?sdk=laravel', 'php', base), '/guide/cookies?sdk=laravel');
  assert.equal(sdkHref('/guide/cookies?sdk=php', 'laravel', base), '/guide/cookies?sdk=php');
  assert.equal(sdkHref('/guide/cookies?sdk=unknown', 'php', base), '/guide/cookies?sdk=laravel');
});

test('Laravel integration links always open the applicable SDK', () => {
  assert.equal(sdkHref('/guide/laravel-cookies?sdk=php', 'php', base), '/guide/laravel-cookies?sdk=laravel');
  assert.equal(sdkFromUrl(new URL('/guide/laravel-debugging?sdk=php', base)), 'laravel');
  assert.equal(sdkHref('/guide/laravel.html', 'php', base), '/guide/laravel.html?sdk=laravel');
});

test('external links, assets, homepage and email are unchanged', () => {
  for (const href of ['https://example.com/guide/cookies', '/assets/image/puth-code.png', '/', '/.well-known/security.txt', 'mailto:security@example.com']) {
    assert.equal(sdkHref(href, 'php', base), href);
  }
});

test('navigation also supports a configured base path', () => {
  assert.equal(sdkHref('/docs/guide/cookies', 'php', base), '/docs/guide/cookies?sdk=php');
  assert.equal(sdkHref('/docs/guide/laravel', 'php', base), '/docs/guide/laravel?sdk=laravel');
});

test('Spring Boot, Java and Node.js are selectable and carried through links', () => {
  for (const sdk of ['spring', 'java', 'js'] as const) {
    assert.equal(sdkFromUrl(new URL(`/guide/cookies?sdk=${sdk}`, base)), sdk);
    assert.equal(sdkHref('/guide/browser-basics', sdk, base), `/guide/browser-basics?sdk=${sdk}`);
    assert.equal(sdkHref('/guide/laravel', sdk, base), '/guide/laravel?sdk=laravel');
  }
});

test('clients without their own examples show the PHP variant', () => {
  assert.equal(contentSdk('laravel'), 'laravel');
  for (const sdk of ['php', 'spring', 'java', 'js'] as const) assert.equal(contentSdk(sdk), 'php');
  assert.equal(hasOwnExamples('php'), true);
  assert.equal(hasOwnExamples('spring'), false);
});

test('pages can add variants through their frontmatter', () => {
  const available = pageSdks({ sdks: ['spring', 'unknown'] });
  assert.deepEqual(available, ['laravel', 'php', 'spring']);
  assert.equal(contentSdk('spring', available), 'spring');
  assert.equal(contentSdk('java', available), 'php');
  assert.equal(hasOwnExamples('spring', available), true);
});

test('the Spring Boot page always uses Spring Boot', () => {
  assert.equal(pageSdk('/guide/spring-boot'), 'spring');
  assert.equal(pageSdk('/guide/example-laravel'), undefined);
  assert.equal(sdkFromUrl(new URL('/guide/spring-boot?sdk=php', base)), 'spring');
  assert.equal(sdkHref('/guide/spring-boot', 'laravel', base), '/guide/spring-boot?sdk=spring');
});

test('Java and JS have their own pages, and Spring Boot keeps its own', () => {
  assert.equal(pageSdk('/guide/java'), 'java');
  assert.equal(pageSdk('/guide/js'), 'js');
  assert.equal(pageSdk('/guide/spring-boot'), 'spring');
  assert.equal(sdkHref('/guide/java', 'spring', base), '/guide/java?sdk=java');
  assert.equal(sdkHref('/guide/js', 'laravel', base), '/guide/js?sdk=js');
  assert.equal(sdkFromUrl(new URL('/guide/js?sdk=php', base)), 'js');
  assert.deepEqual(clientSidebar.spring?.map(item => item.link), ['/guide/spring-boot', '/guide/java']);
  assert.deepEqual(clientSidebar.java?.map(item => item.link), ['/guide/java']);
  assert.deepEqual(clientSidebar.js?.map(item => item.link), ['/guide/js']);
});

test('Rust and Laravel Rust are selectable and have their own pages', () => {
  for (const sdk of ['rust', 'laravel-rust'] as const) {
    assert.equal(sdkFromUrl(new URL(`/guide/cookies?sdk=${sdk}`, base)), sdk);
    assert.equal(sdkHref('/guide/browser-basics', sdk, base), `/guide/browser-basics?sdk=${sdk}`);
    assert.equal(codeLanguage(sdk), 'rust');
  }
  assert.equal(pageSdk('/guide/rust'), 'rust');
  assert.equal(pageSdk('/guide/laravel-rust'), 'laravel-rust');
  assert.equal(pageSdk('/guide/laravel'), 'laravel');
  assert.equal(sdkHref('/guide/laravel-rust', 'php', base), '/guide/laravel-rust?sdk=laravel-rust');
  assert.equal(sdkHref('/guide/rust', 'laravel-rust', base), '/guide/rust?sdk=rust');
});

test('Laravel Rust shows the Rust variant of a page that has no variant for it', () => {
  const available = pageSdks({ sdks: ['java', 'rust'] });
  assert.equal(contentSdk('rust', available), 'rust');
  assert.equal(contentSdk('laravel-rust', available), 'rust');
  assert.equal(contentSdk('laravel-rust', pageSdks({ sdks: ['rust', 'laravel-rust'] })), 'laravel-rust');
  assert.equal(contentSdk('laravel-rust'), 'php');
  assert.equal(hasOwnExamples('laravel-rust', available), true);
});

test('Go and Laravel Go are selectable and have their own pages', () => {
  for (const sdk of ['go', 'laravel-go'] as const) {
    assert.equal(sdkFromUrl(new URL(`/guide/cookies?sdk=${sdk}`, base)), sdk);
    assert.equal(codeLanguage(sdk), 'go');
  }
  assert.equal(pageSdk('/guide/go'), 'go');
  assert.equal(pageSdk('/guide/laravel-go'), 'laravel-go');
  assert.equal(sdkHref('/guide/go', 'laravel-go', base), '/guide/go?sdk=go');
  assert.equal(contentSdk('laravel-go', pageSdks({ sdks: ['java', 'go'] })), 'go');
  assert.equal(contentSdk('laravel-go'), 'php');
});

test('the Go client exports its methods and writes text in double quotes', () => {
  assert.equal(clientCall('$browser->assertSeeIn(selector, text, ignoreCase?)', 'go'), 'browser.AssertSeeIn(selector, text, ignoreCase?)');
  assert.equal(clientCall("$browser->assertPathIs('/orders/OpenOrders')", 'laravel-go'), 'browser.AssertPathIs("/orders/OpenOrders")');
  assert.equal(clientCall('$browser->_waitUntil(pageFunction, args?)', 'go'), 'browser.WaitUntil(pageFunction, args?)');
});

test('method references are written as each client calls them', () => {
  const keys = '$browser->_keys($selector, $keys = [])';
  assert.equal(clientCall(keys, 'laravel'), keys);
  assert.equal(clientCall(keys, 'java'), 'browser.keys(selector, keys = [])');
  assert.equal(clientCall('$browser->assertSeeIn(selector, text, ignoreCase?)', 'rust'), 'browser.assert_see_in(selector, text, ignore_case?)');
  assert.equal(clientCall('$browser->clickAtXPath(expression)', 'laravel-rust'), 'browser.click_at_xpath(expression)');
  assert.equal(clientCall("$browser->assertPathIs('/orders/OpenOrders')", 'rust'), 'browser.assert_path_is("/orders/OpenOrders")');
  assert.equal(clientCall('$browser->type(selector, value)', 'rust'), 'browser.type_(selector, value)');
  assert.equal(clientCall('$browser->typeSlowly(selector, value, pause?)', 'rust'), 'browser.type_slowly(selector, value, pause?)');
  assert.equal(clientCall('$browser->move(x, y)', 'rust'), 'browser.move_(x, y)');
  assert.equal(clientCall('$browser->_waitUntil(pageFunction, args?)', 'rust'), 'browser.wait_until(page_function, args?)');
});

test('links to remote objects are left out for the clients that have none', () => {
  for (const sdk of ['laravel', 'php'] as const) assert.equal(isHiddenFor('/api/remote-objects', sdk), false);
  for (const sdk of ['spring', 'java', 'js', 'rust', 'laravel-rust'] as const) {
    assert.equal(isHiddenFor('/api/remote-objects', sdk), true);
    assert.equal(isHiddenFor('/docs/api/remote-objects.html', sdk), true);
    assert.equal(isHiddenFor('/api/browser', sdk), false);
  }
});

test('URLs without an SDK leave the choice to the reader', () => {
  assert.equal(sdkParam(new URL('/guide/cookies', base)), undefined);
  assert.equal(sdkParam(new URL('/guide/cookies?sdk=cobol', base)), 'laravel');
  assert.equal(sdkParam(new URL('/guide/laravel-cookies', base)), 'laravel');
});
