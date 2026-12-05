---
"@puth/client-rust": patch
"@puth/client-rust-macros": patch
---

Every context asks to be recorded, so the tests of `#[puth::test]` show up in the GUI also when the server does not run in debug mode. `.snapshot(false)` turns it off for a context.
