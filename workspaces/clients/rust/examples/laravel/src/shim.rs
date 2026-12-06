//! The pages that the tests of the browser methods run against. Their components are in `resources/js/pages/Shim`.

use laravel::prelude::*;
use laravel::view::Html;

pub fn routes(route: &mut Router) {
    route.inertia("/shim/elements", "Shim/Elements");
    route.inertia("/shim/forms", "Shim/Forms");
    route.inertia("/shim/mouse", "Shim/Mouse");
    route.inertia("/shim/waiting", "Shim/Waiting");
    route.inertia("/shim/dialogs", "Shim/Dialogs");
    route.get("/shim/frame", frame);
}

/// What the iframe of the elements page shows, and its link that opens a second page.
async fn frame() -> Html {
    Html::raw(
        r#"<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Frame</title></head>
<body><h1>Inside the frame</h1><input name="inner" value="Framed"></body>
</html>"#,
    )
}
