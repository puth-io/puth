//! Every method of the browser is called by a test of this directory.

use std::collections::BTreeSet;
use std::fs;
use std::path::Path;

/// The names of the public methods in a source file of the client.
fn methods(source: &str) -> BTreeSet<&str> {
    source.lines().filter_map(|line| line.trim().strip_prefix("pub fn ")?.split('(').next()).collect()
}

#[test]
fn every_browser_method_is_called() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let client = root.join("../../client/src");
    let generated = fs::read_to_string(client.join("generated/browser.rs")).unwrap();
    // The methods that are written by hand follow this comment.
    let written = fs::read_to_string(client.join("browser.rs")).unwrap();
    let written = written.split_once("// Most methods are generated").expect("the comment above the methods").1;

    let tests: String = fs::read_dir(root.join("tests"))
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .filter(|path| path.extension().is_some_and(|extension| extension == "rs"))
        .map(|path| fs::read_to_string(path).unwrap())
        .collect();

    let uncalled: Vec<&str> = methods(&generated)
        .union(&methods(written))
        .copied()
        .filter(|method| !tests.contains(&format!(".{method}(")))
        .collect();

    assert!(uncalled.is_empty(), "no test calls {uncalled:?}");
}
