---
"puth": minor
---

A client can connect a portal socket for its context at `/portal/socket?context=<id>`. Portal requests then reach it as they happen and are answered in any order, also while none of its calls is open. Instances list this as the `portal-socket` capability. Without a socket the portal works through calls as before.
