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
