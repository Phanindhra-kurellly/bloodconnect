# Security and testing report

## What was actually tested (and how)
Run in this build environment with Playwright + Chromium against the real site served under a `/BloodConnect/` sub-path, with the **real Firebase Auth SDK against the Firebase Auth emulator**. Firestore was replaced by a small in-memory stand-in **that does not apply security rules**, because the Firestore emulator could not be downloaded here (network blocked). So:

| Verified | Not verified |
|---|---|
| 27 browser flows passed: sign up, profile, donor registration, search, contact request + duplicate block, report, accept/decline, number reveal, notifications, blood request create/edit/fulfil, open requests, map markers/popups/filters, location denied + allowed (nearby radius), admin tabs, forgot-password end to end, wrong password, open-redirect guard, account deletion, shipped-placeholder banner | `firestore.rules` behaviour. It was **never executed**. Written and then read adversarially by an independent reviewer, but unproven |
| No JavaScript errors or console warnings in those flows | Real Firestore queries and composite indexes |
| No horizontal overflow on 16 pages at 320, 390, 667(landscape), 768, 1024, 1280, 1440, 2560 px | Real email delivery, real OpenStreetMap tiles (stubbed), App Check |
| All internal links/imports resolve; no root-relative paths; JS syntax | Physical Android devices |

## Rules not machine-checked
Please check these first after publishing the rules: (1) the console accepts the file; (2) saving a donor with a map point (uses `math.round`); (3) admin Overview counts; (4) deleting an account with many requests (batches of 10, access-call limits); (5) first-time donors and requests with the `getAfter` rate-limit counter. If any fails, the rule is the cause, not the data.

## Security design
* Phone numbers: readable only by owner, or by the counterpart of an accepted request, 14 days. Never in donor/request documents.
* Contact/alert/report writes need the matching rate-limit counter in the same batch.
* Notifications: fixed wording, bound to a real event; blood alerts only to a ≤20 list fixed in the request.
* Roles: admin only via `admins/{uid}` (console-only) or an optional custom claim. Nothing admin-related is trusted from the page; hiding the Admin link is cosmetic.
* Map: coordinates only with `mapVisible`, must be pre-rounded to 2 decimals (~1 km) by the rules; viewer position is never stored.
* All user text is rendered with `textContent`; open redirect after login blocked; framing refused.

## Known limitations (be honest with users)
1. Rate limits are counters the client maintains; they stop honest and casual abuse and are enforced by rules, but there is no per-IP limit, and a user can create a second account (100 per hour per IP at Firebase).
2. A disabled user keeps a working login and can delete the account and re-register with the same email; disable the login in the Firebase console too. Rules cannot prevent this.
3. A signed-in user can read all listed donors' display name, blood group, area and (if opted in) ~1 km point. Anyone can sign up, so this is public to the extent signing up is.
4. Both sides see each other's number once a donor accepts (same as original).
5. District data only for Telangana and Andhra Pradesh; other states use free text.
6. Verified-email status comes from the token; a user who just verified may need to press "I verified my email".
7. Blood-group matching is exact only; doctors decide compatibility.
8. Privacy/Terms pages are templates needing legal review.
9. OSM tile server is a donated service with no uptime guarantee and a usage policy.
10. Free-tier quotas can be exhausted by traffic spikes or abuse; the site then shows a "try tomorrow" message.
