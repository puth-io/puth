# puth-macros

The `#[puth::test]` attribute of the [Puth Rust client](https://crates.io/crates/puth).

Do not depend on this crate. Use the `puth` crate, which exports the attribute and has what the attribute expands to.

```rust
use puth::Browser;

#[puth::test]
async fn the_page_loads(browser: Browser) {
    browser.visit("https://example.com").assert_see("Example Domain").await;
}
```

## License

MIT
