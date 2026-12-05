---
"puth": minor
---

A portal request names the browser that sent it. Its `browser` field is the id of the object that `createBrowserShim` returned, also for the tabs, popups and frames of that browser, so a client with several browsers in one context can answer each of them differently. Instances that do this have the `portal-browser-id` capability.
