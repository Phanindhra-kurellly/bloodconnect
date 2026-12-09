# Feature migration list

## Preserved (all original pages and behaviour)
Home, Login, Register (name, phone, email, password, terms), Forgot password, Profile (name/phone, email verification, delete account), Become a donor / edit donor profile (consent, availability, accepting requests, withdraw), Find blood (donor search with pagination + open requests tab), Contact requests (accept, decline, reveal number), Request blood, My requests (edit, fulfil, cancel), Notifications (+ mark read, device alerts), Admin (overview, users, requests, reports, suspicious activity), About, Privacy, Terms, footer disclaimer. Same colours, Figtree font, layout, wording, 44px touch targets, mobile menu below 1280px. Same collections and field names, same state/district data, same 8 blood groups. Added: Map page, optional approximate map point on donor profile and blood request, 404 page.

## Could not be migrated as before
| Feature | Why | What replaces it |
|---|---|---|
| Nightly expiry job | Needs a scheduler (server) | Past dates are excluded from searches; status flips to "expired" when the owner/admin opens the request |
| Push notifications while the app is closed (FCM) | Sending needs a server key | In-app alerts; optional device alerts while a BloodConnect tab is open |
| Disabling a user's login | Needs the Admin SDK | "Disable" blocks all reading/writing of shared data via rules; admin must also disable the login in Firebase console |
| Custom admin claim script (`make-admin.js`) | Admin SDK | `admins/{uid}` document created in the console |
| Server-side rate limiting + security-event log | No server | Counter documents enforced by rules; admin sees users at their limit. No per-IP limits |
| Rate-limit "security events" with details | No server | Admin "Suspicious activity" shows who hit a limit |
| Server-side alert fan-out to donors | No server | Requester's browser creates up to 20 alerts, restricted by rules to a list fixed in the request |
| Deleting reports / rate counters on account deletion | Reports are kept deliberately; counters cannot be deleted by rules | They hold only account ids |
| App Check enforcement on functions | Functions removed | Optional App Check for Firestore/Auth |
