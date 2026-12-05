---
"@puth/client-rust": minor
"@puth/client-rust-macros": minor
---

`acting_as` no longer sets a `puth_login` cookie in the browser. The instance names the browser of every portal request, and the test keeps the login by that id, so it needs an instance with the `portal-browser-id` capability. A portal handler of another application finds the id as the `portal::BrowserId` extension of the request, and `Browser::id` returns it.

`login_as` and `logout` of a browser are renamed to `acting_as` and `guest`, the names of Laravel Rust, and the trait `LoginAs` to `ActingAs`.
