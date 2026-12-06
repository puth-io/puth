import {assert} from 'vitest';
import {fails, test} from './support';

// Typing, choosing and pressing, and the assertions about fields. The Vue assertions read the same page.

test('text is typed', async ({browser}) => {
    await browser
        .visit('/shim/forms')
        .type('name', 'Grace')
        .assertInputValue('name', 'Grace')
        .assertSeeIn('#echo', 'Grace')
        .append('name', ' Hopper')
        .assertInputValue('name', 'Grace Hopper')
        .typeSlowly('bio', 'Slow')
        .typeSlowly('bio', 'Slower', 5)
        .assertInputValue('bio', 'Slower')
        .appendSlowly('bio', ' and')
        .appendSlowly('bio', ' on', 5)
        .assertInputValue('bio', 'Slower and on')
        .clear('bio')
        .assertInputValue('bio', '')
        .assertInputValueIsNot('name', 'Ada');

    assert.strictEqual(await browser.inputValue('name'), 'Grace Hopper');
    assert.strictEqual(await browser.value('#name'), 'Grace Hopper');
    // With a value, the value of the element is set, and the browser is returned.
    assert.strictEqual(await browser.value('#name', 'Set'), browser);
    assert.strictEqual(await browser.value('#name'), 'Set');
    await browser.value('#name', 'Chained').assertInputValue('name', 'Chained').value('#name', 'Set');

    await fails(browser.type('locked', 'Text'), 'Element [locked] is not actionable');
    await fails(browser.type('missing', 'Text'), 'for selector [');
    await fails(browser.typeSlowly('missing', 'Text'), 'for selector [');
    await fails(browser.typeSlowly('locked', 'Text', 5), 'is not actionable');
    await fails(browser.append('locked', 'Text'), 'is not actionable');
    await fails(browser.appendSlowly('missing', 'Text'), 'for selector [');
    await fails(browser.appendSlowly('locked', 'Text', 5), 'is not actionable');
    await fails(browser.clear('locked'), 'is not actionable');
    await fails(browser.assertInputValue('name', 'Ada'), 'Expected value [Ada] for the [name] input does not equal the actual value [Set]');
    await fails(browser.assertInputValueIsNot('name', 'Set'), 'for the [name] input');
    await fails(browser.inputValue('missing'), 'for selector [');
    await fails(browser.value('#missing'), 'for selector [body #missing]');
    await fails(browser.value('#missing', 'Text'), 'for selector [body #missing]');
});

test('keys are sent', async ({browser}) => {
    await browser.visit('/shim/forms').keys('#name', ['{end}', '!']).assertInputValue('name', 'Ada!');
    await browser.keys('#name', ['{enter}']).assertSeeIn('#key', 'Enter').assertSeeIn('#sent', 'Sent');

    await fails(browser.keys('#missing', ['a']), 'for selector [body #missing]');
});

test('boxes are checked', async ({browser}) => {
    await browser
        .visit('/shim/forms')
        .assertNotChecked('terms')
        .assertChecked('newsletter')
        .assertChecked('newsletter', 'weekly')
        .assertNotChecked('terms', 'yes')
        .assertIndeterminate('#partial')
        .check('terms')
        .assertChecked('terms')
        .check('terms')
        .assertChecked('terms')
        .uncheck('terms')
        .assertNotChecked('terms')
        .check('terms', 'yes')
        .assertChecked('terms')
        .uncheck('newsletter', 'weekly')
        .assertNotChecked('newsletter');

    await fails(browser.assertChecked('newsletter'), "Expected checkbox [newsletter] to be checked, but it wasn't");
    await fails(browser.assertChecked('newsletter', 'weekly'), 'Expected checkbox [newsletter] to be checked');
    await fails(browser.assertNotChecked('terms'), 'Checkbox [terms] was unexpectedly checked');
    await fails(browser.assertNotChecked('terms', 'yes'), 'Checkbox [terms] was unexpectedly checked');
    await fails(browser.assertIndeterminate('newsletter'), '');
    await fails(browser.assertIndeterminate('terms', 'yes'), 'Checkbox [terms] was unexpectedly checked');
    await fails(browser.check('missing'), 'for selector [');
    await fails(browser.check('terms', 'no'), 'for selector [');
    await fails(browser.uncheck('missing'), 'for selector [');
    await fails(browser.uncheck('terms', 'no'), 'for selector [');

    await browser.uncheck('#partial').assertIndeterminate('#partial', null);
});

test('radios are selected', async ({browser}) => {
    await browser
        .visit('/shim/forms')
        .assertRadioSelected('plan', 'pro')
        .assertRadioNotSelected('plan', 'free')
        .radio('plan', 'free')
        .assertRadioSelected('plan', 'free')
        .assertRadioNotSelected('plan', 'pro');

    await fails(browser.assertRadioSelected('plan', 'pro'), "Expected radio [plan] to be selected, but it wasn't");
    await fails(browser.assertRadioNotSelected('plan', 'free'), 'Radio [plan] was unexpectedly selected');
    await fails(browser.assertRadioNotSelected('plan'), 'Radio [plan] was unexpectedly selected');
    await fails(browser.radio('plan', 'enterprise'), 'for selector [');

    await browser.radio('plan', 'pro').assertRadioNotSelected('plan');
});

test('options are selected', async ({browser}) => {
    await browser
        .visit('/shim/forms')
        .assertSelected('size', 'm')
        .assertNotSelected('size', 'l')
        .select('size', 'l')
        .assertSelected('size', 'l')
        .assertNotSelected('size', 'm')
        .select('tags', ['a', 'c'])
        .assertSelected('tags', ['a', 'c'])
        .assertNotSelected('tags', 'b')
        .assertSelectHasOptions('size', ['s', 'm', 'l'])
        .assertSelectHasOption('size', 'xl')
        .assertSelectMissingOptions('size', ['xs', 'xxl'])
        .assertSelectMissingOption('size', 'xs');

    const sizes = ['s', 'm', 'l', 'xl'];
    assert.deepEqual(await browser.resolveSelectOptions('size'), sizes);
    // Without a value, one of the options is selected.
    assert.include(sizes, await browser.select('size').value('select[name=size]'));

    await browser.select('size', 'l');
    await fails(browser.assertSelected('size', 'm'), "Expected value [m] to be selected for [size], but it wasn't");
    await fails(browser.assertNotSelected('size', 'l'), 'Unexpected value [l] selected for [size]');
    await fails(browser.assertSelectHasOptions('size', ['s', 'xs']), 'Expected options [s,xs] for selection field [size] to be available');
    await fails(browser.assertSelectHasOption('size', 'xs'), 'Expected options [xs] for selection field [size]');
    await fails(browser.assertSelectMissingOptions('size', ['xs', 's']), 'Unexpected options [xs,s] for selection field [size]');
    await fails(browser.assertSelectMissingOption('size', 's'), 'Unexpected options [s] for selection field [size]');
    await fails(browser.select('missing'), 'for selector [');
    await fails(browser.select('missing', 's'), 'for selector [');
    await fails(browser.resolveSelectOptions('missing'), 'for selector [');
});

test('buttons are pressed', async ({browser}) => {
    await browser
        .visit('/shim/forms')
        .press('Save')
        .assertSeeIn('#saved', 'Saved Ada')
        .press('Reset')
        .assertInputValue('name', '')
        .press('send')
        .assertSeeIn('#sent', 'Sent')
        .assertButtonEnabled('Save')
        .assertButtonDisabled('Archive')
        .assertEnabled('name')
        .assertDisabled('locked');

    await fails(browser.press('Delete'), 'Unable to locate button [Delete]');
    await fails(browser.press('Archive'), 'Element [Archive] is not actionable');
    await fails(browser.assertButtonEnabled('Archive'), "Expected button [Archive] to be enabled, but it wasn't");
    await fails(browser.assertButtonDisabled('Save'), "Expected button [Save] to be disabled, but it wasn't");
    await fails(browser.assertButtonEnabled('Delete'), 'Unable to locate button [Delete]');
    await fails(browser.assertEnabled('locked'), "Expected element [locked] to be enabled, but it wasn't");
    await fails(browser.assertDisabled('name'), "Expected element [name] to be disabled, but it wasn't");

    await browser.visit('/shim/waiting').pressAndWaitFor('Work').assertButtonEnabled('Work');
    await fails(browser.pressAndWaitFor('Delete'), 'Unable to locate button [Delete]');
});

test('values, focus and presence of fields are asserted', async ({browser}) => {
    await browser
        .visit('/shim/forms')
        .assertValue('#name', 'Ada')
        .assertValueIsNot('#name', 'Grace')
        .click('#name')
        .assertFocused('name')
        .assertNotFocused('email')
        .assertInputPresent('bio')
        .assertInputPresent('size', 100)
        .assertInputMissing('phone')
        .assertInputMissing('phone', 100);

    await fails(browser.assertValue('#name', 'Grace'), 'Did not see expected value [Grace] within element [#name]');
    await fails(browser.assertValueIsNot('#name', 'Ada'), 'Saw unexpected value [Ada] within element [#name]');
    await fails(browser.assertFocused('email'), "Expected element [email] to be focused, but it wasn't");
    await fails(browser.assertNotFocused('name'), 'Expected element [name] not to be focused, but it was');
    await fails(browser.assertInputPresent('phone'), 'for selector');
    await fails(browser.assertInputPresent('phone', 100), 'Waited 100ms');
    await fails(browser.assertInputMissing('bio'), 'Saw unexpected element');
    await fails(browser.assertInputMissing('bio', 100), 'Saw unexpected element');
});

test('the state of a Vue component is asserted', async ({browser}) => {
    await browser
        .visit('/shim/forms')
        .assertVue('count', 3, '#profile')
        .assertVue('user.role', 'admin', '#profile')
        .assertVueIsNot('count', 4, '#profile')
        .assertVueContains('items', 'b', '#profile')
        .assertVueDoesntContain('items', 'c', '#profile')
        .assertVueDoesNotContain('items', 'c', '#profile')
        .press('Save')
        .assertVue('count', 4, '#profile')
        .assertVueContains('items', 'c', '#profile');
    assert.deepEqual(await browser.vueAttribute('#profile', 'items'), ['a', 'b', 'c']);

    await fails(browser.assertVue('count', 3, '#profile'), 'Vue attribute for key [count] mismatched');
    await fails(browser.assertVueIsNot('count', 4, '#profile'), 'Vue attribute for key [count] should not equal [4]');
    await fails(browser.assertVueContains('items', 'd', '#profile'), 'is not an array that contains [d]');
    await fails(browser.assertVueContains('count', 4, '#profile'), 'is not an array that contains [4]');
    await fails(browser.assertVueDoesntContain('items', 'c', '#profile'), 'should not contain [c]');
    await fails(browser.assertVueDoesNotContain('items', 'c', '#profile'), 'should not contain [c]');
    await fails(browser.vueAttribute('#missing', 'count'), '');

    // Without a selector the component is the one of the prefix of the resolver.
    await browser
        .setResolverPrefix('#profile')
        .assertVue('count', 4)
        .assertVueIsNot('count', 3)
        .assertVueContains('items', 'a')
        .assertVueDoesntContain('items', 'd')
        .assertVueDoesNotContain('items', 'd');
    assert.strictEqual(await browser.vueAttribute(null, 'count'), 4);

    await fails(browser.assertVue('count', 3), 'Vue attribute for key [count] mismatched');
    await fails(browser.assertVueIsNot('count', 4), 'should not equal [4]');
    await fails(browser.assertVueContains('items', 'd'), 'is not an array that contains [d]');
    await fails(browser.assertVueDoesntContain('items', 'a'), 'should not contain [a]');
    await fails(browser.assertVueDoesNotContain('items', 'a'), 'should not contain [a]');
});

test('the element of a field is resolved', async ({browser}) => {
    await browser.visit('/shim/forms');

    // These return the element that a call like type() or check() uses, as an element of Puppeteer on the instance.
    const name = (element: any): Promise<string> => element.evaluate('(element) => element.name');

    assert.strictEqual(await name(await browser.resolveForTyping('bio')), 'bio');
    assert.strictEqual(await name(await browser.resolveForChecking('newsletter', 'weekly')), 'newsletter');
    assert.strictEqual(await name(await browser.resolveForChecking('terms')), 'terms');
    assert.strictEqual(await name(await browser.resolveForRadioSelection('plan', 'free')), 'plan');
    assert.strictEqual(await name(await browser.resolveForRadioSelection('plan')), 'plan');
    assert.strictEqual(await name(await browser.resolveForSelection('size')), 'size');
    assert.strictEqual(await name(await browser.resolveForField('tags')), 'tags');
    assert.strictEqual(await name(await browser.resolveForButtonPress('Save')), 'save');

    await fails(browser.resolveForTyping('missing'), 'for selector [');
    await fails(browser.resolveForChecking('missing'), 'for selector [');
    await fails(browser.resolveForChecking('terms', 'no'), 'for selector [');
    await fails(browser.resolveForRadioSelection('missing'), 'for selector [');
    await fails(browser.resolveForRadioSelection('plan', 'enterprise'), 'for selector [');
    await fails(browser.resolveForSelection('missing'), 'for selector [');
    await fails(browser.resolveForField('missing'), 'for selector [');
    await fails(browser.resolveForButtonPress('Delete'), 'Unable to locate button [Delete]');
});

test('the steps behind typing and checking are called', async ({browser}) => {
    // type() and append() are _type() with and without clearing, check() and uncheck() are _check().
    await browser
        .visit('/shim/forms')
        ._type('name', ' Lovelace')
        .assertInputValue('name', 'Ada Lovelace')
        ._type('name', 'Grace', {clear: true})
        .assertInputValue('name', 'Grace')
        ._check(true, 'terms')
        .assertChecked('terms')
        ._check(false, 'newsletter', 'weekly')
        .assertNotChecked('newsletter');

    await fails(browser._type('locked', 'Text'), 'is not actionable');
    await fails(browser._type('missing', 'Text', {clear: true}), 'for selector [');
    await fails(browser._check(true, 'missing'), 'for selector [');
    await fails(browser._check(false, 'terms', 'no'), 'for selector [');
});
