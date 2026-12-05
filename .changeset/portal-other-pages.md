---
"puth": patch
---

A client without a portal socket now answers the portal requests of every page through its open call, whichever page that call is on. A request from a page without a call waited until the test called that page, so a call on another page that depended on it hung until it timed out, for example when a tab waited for a message that a request from another tab saved.
