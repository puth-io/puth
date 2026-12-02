use puth::{Browser, Context, ErrorKind};

fn env(name: &str, default: &str) -> String {
    std::env::var(name).unwrap_or_else(|_| default.to_owned())
}

fn instance() -> String {
    env("PUTH_INSTANCE_URL", "http://127.0.0.1:7345")
}

/// The primary fixture origin, which serves a small page titled "Puth fixture" for any path.
fn fixture() -> String {
    format!("{}/", env("PUTH_FIXTURE_URL", "http://127.0.0.1:8081").trim_end_matches('/'))
}

async fn browser(test: &str) -> (Context, Browser) {
    let context = Context::create(instance()).test(test, "browser").snapshot(false).await;
    let browser = context.create_browser().await;

    (context, browser)
}

#[tokio::test]
async fn a_chain_runs_its_steps_in_order() {
    let (context, browser) = browser("a_chain_runs_its_steps_in_order").await;

    browser.visit(fixture()).assert_title("Puth fixture").assert_see("Primary fixture origin").await;
    browser.set_content("<a href='/next'>Next</a>").click("a").assert_see("Puth fixture").await;

    assert_eq!(browser.url().await, format!("{}next", fixture()));
    assert_eq!(context.assertion_count(), 3);

    context.destroy().await;
}

#[tokio::test]
async fn a_value_ends_the_chain() {
    let (context, browser) = browser("a_value_ends_the_chain").await;

    assert_eq!(browser.visit(fixture()).text("h1").await, "Puth fixture");
    assert_eq!(browser.title().await, "Puth fixture");

    context.destroy().await;
}

const FORM: &str = "<input id='name' value='Taylor'><input type='checkbox' name='terms' value='yes'>\
    <select name='size'><option value='s'>Small</option><option value='l'>Large</option></select>\
    <p id='greeting'>Hello World</p>";

#[tokio::test]
async fn generated_methods_take_and_return_the_types_of_the_server() {
    let (context, browser) = browser("generated_methods_take_and_return_the_types_of_the_server").await;

    browser
        .set_content(FORM)
        .check_with("terms", Some("yes"))
        .assert_checked("terms")
        .select_with("size", "l")
        .assert_selected("size", "l")
        .assert_select_has_options("size", ["s", "l"])
        .assert_see_with("hello world", true)
        .wait_for_text_with("hello world", Some(1000), true)
        .await;

    assert_eq!(browser.evaluate("1 + 2").await, 3);
    assert_eq!(browser.evaluate_with("(a, b) => a + b", [1, 2]).await, 3);
    assert_eq!(browser.resolve_select_options("size").await, ["s", "l"]);
    assert!(browser.is_page().await);
    assert_eq!(browser.attribute("#name", "value").await, "Taylor");
    assert_eq!(browser.attribute("[name=terms]", "checked").await, true);
    assert!(browser.attribute("#name", "missing").await.is_null());

    context.destroy().await;
}

#[tokio::test]
async fn an_optional_parameter_that_is_left_out_gets_the_default_of_the_server() {
    let (context, browser) = browser("an_optional_parameter_that_is_left_out_gets_the_default_of_the_server").await;

    let error = browser.set_content(FORM).assert_see("hello world").result().await.unwrap_err();
    assert!(matches!(error.kind(), ErrorKind::Expectation { .. }), "{error:?}");

    let error = browser.assert_see_with("hello world", false).result().await.unwrap_err();
    assert_eq!(error.step(), Some(r#"assert_see_with("hello world", false)"#));

    context.destroy().await;
}

#[tokio::test]
async fn value_reads_and_set_value_writes() {
    let (context, browser) = browser("value_reads_and_set_value_writes").await;

    assert_eq!(browser.set_content(FORM).value("#name").await, "Taylor");
    assert_eq!(browser.set_value("#name", "Abigail").value("#name").await, "Abigail");

    context.destroy().await;
}

#[tokio::test]
async fn a_screenshot_is_returned_as_bytes() {
    let (context, browser) = browser("a_screenshot_is_returned_as_bytes").await;

    let screenshot = browser.set_content(FORM).screenshot().await;
    assert!(screenshot.starts_with(b"\x89PNG"), "{:?}", &screenshot[..8.min(screenshot.len())]);

    context.destroy().await;
}

#[tokio::test]
async fn a_method_that_returns_a_browser_ends_the_chain_with_it() {
    let (context, browser) = browser("a_method_that_returns_a_browser_ends_the_chain_with_it").await;

    let frame = browser.set_content("<h1>Outside</h1><iframe srcdoc='<h1>Inside</h1>'></iframe>").within_iframe("iframe").await;
    assert_eq!(frame.text("h1").await, "Inside");
    assert_eq!(browser.text("h1").await, "Outside");

    let page = browser.on_page(0).await;
    assert_eq!(page.text("h1").await, "Outside");

    context.destroy().await;
}

#[tokio::test]
async fn a_failed_step_stops_the_chain_and_names_its_line() {
    let (context, browser) = browser("a_failed_step_stops_the_chain_and_names_its_line").await;

    let line = line!() + 3;
    let error = browser
        .set_content("<h1>Before</h1><a href='/next'>Next</a>")
        .assert_see("not on the page")
        .click("a")
        .result()
        .await
        .unwrap_err();

    assert!(matches!(error.kind(), ErrorKind::Expectation { .. }), "{error:?}");
    assert_eq!(error.step(), Some(r#"assert_see("not on the page")"#));
    let location = error.location().unwrap();
    assert_eq!((location.file(), location.line()), (file!(), line));
    assert!(error.to_string().ends_with(&format!("\n\nat {}:{line}:10", file!())), "{error}");

    // The click after the failed assertion did not run.
    assert_eq!(browser.text("h1").await, "Before");

    context.destroy().await;
}

#[tokio::test]
async fn awaiting_a_failed_chain_panics_with_the_step() {
    let (context, browser) = browser("awaiting_a_failed_chain_panics_with_the_step").await;

    let chain = browser.set_content("<h1>Before</h1>").assert_title("Wrong");
    let panic = tokio::spawn(async move { chain.await }).await.unwrap_err().into_panic();
    let message = panic.downcast_ref::<String>().unwrap();

    assert!(message.starts_with(r#"assert_title("Wrong") failed: "#), "{message}");
    assert!(message.contains(file!()), "{message}");

    context.destroy().await;
}

#[tokio::test]
async fn an_unreachable_instance_is_an_error() {
    let error = Context::create("http://127.0.0.1:9").result().await.err().unwrap();

    assert!(matches!(error.kind(), ErrorKind::Transport(_)), "{error:?}");
    assert_eq!(error.step(), Some(r#"Context::create("http://127.0.0.1:9")"#));
}

#[puth::test]
async fn a_test_takes_its_browsers_as_arguments(first: Browser, second: Browser) {
    first.visit(fixture()).assert_title("Puth fixture").await;
    second.set_content("<title>Second</title>").assert_title("Second").await;

    assert_eq!(first.title().await, "Puth fixture");
}

#[puth::test]
async fn a_browser_is_created_with_its_options(first: Browser) {
    let second = puth::test::browser().headless(true).viewport(1024, 600).await;

    assert_eq!(second.viewport().await, serde_json::json!({ "width": 1024, "height": 600 }));
    assert_eq!(first.viewport().await, serde_json::json!({ "width": 1280, "height": 720 }));
}

#[puth::test]
async fn a_browser_is_created_with_the_options_of_its_calls() {
    let browser = puth::test::browser().timeout(200).timeout_multiplier(10).resolver_prefix("main").await;
    browser.set_content("<p>Outside</p><main><p>Inside</p></main>").await;

    assert_eq!(browser.text("p").await, "Inside");

    let started = std::time::Instant::now();
    browser.wait_for("#missing").result().await.unwrap_err();
    assert!(started.elapsed() < std::time::Duration::from_secs(2), "the timeout of 200ms was not used");

    let error = browser.wait_for_with("#missing", Some(30)).result().await.unwrap_err();
    assert!(error.to_string().contains("300"), "{error}");
}
