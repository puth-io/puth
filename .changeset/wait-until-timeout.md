---
"puth": patch
---

`waitUntil` and `waitUntilAttribute` take their timeout like every other wait: multiplied by the timeout multiplier of the browser, and the timeout of the browser when none is given. The PHP client's `waitUntil($script, 3)` waited 3 milliseconds per attempt instead of 3 seconds.
