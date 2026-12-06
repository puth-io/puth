import {fails, test} from './support';

// Alerts, confirmations and prompts.

test('dialogs are answered', async ({browser}) => {
    await browser
        .visit('/shim/dialogs')
        .press('Alert')
        .waitForDialog()
        .assertDialogOpened('Saved!')
        .acceptDialog()
        .assertSeeIn('#result', 'Alert closed')
        .press('Confirm')
        .assertDialogOpened('Are you sure?')
        .acceptDialog()
        .assertSeeIn('#result', 'Confirmed: true')
        .press('Confirm')
        .dismissDialog()
        .assertSeeIn('#result', 'Confirmed: false')
        .press('Prompt')
        .typeInDialog('A')
        .typeInDialog('da')
        .acceptDialog()
        .assertSeeIn('#result', 'Prompted: Ada')
        .press('Prompt')
        .acceptDialog('Grace')
        .assertSeeIn('#result', 'Prompted: Grace')
        .press('Prompt')
        .dismissDialog()
        .assertSeeIn('#result', 'Prompted: null');

    await fails(browser.press('Alert').assertDialogOpened('Deleted!'), 'Expected dialog message [Deleted!] does not equal actual message [Saved!]');
    await browser.acceptDialog(null).assertSeeIn('#result', 'Alert closed');
});
