---
"puth": patch
---

The websockets of a server with CORS enabled, which is the default, work again. The CORS headers made the server lose the handlers of its websocket routes: a connection was accepted but nothing was sent or received, so the GUI got no live updates and the portal socket of a client was never attached.
