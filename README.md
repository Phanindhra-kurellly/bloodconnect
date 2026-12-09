# BloodConnect (HTML + CSS + JavaScript + Firebase, for GitHub Pages)

A free, privacy-first site that connects people who need blood with willing donors.
Static site: HTML5, CSS3, vanilla JavaScript (ES modules), Firebase Authentication, Cloud Firestore, OpenStreetMap + Leaflet.
No React, Vite, Tailwind, Node, npm, build step, Firebase Hosting or Cloud Functions.

**Status: not yet run against a live Firebase project.** See `docs/REPORT.md` for exactly what was and was not tested. Do the checklist in section 6 after setup.

## 1. Firebase setup (Spark plan, no billing)
1. https://console.firebase.google.com > Add project. Stay on the **Spark** plan; never click Upgrade.
2. **Authentication** > Sign-in method > enable **Email/Password**.
3. **Firestore Database** > Create database (production mode). Pick a region near your users (e.g. `asia-south1`).
4. Project settings > Your apps > add a **Web app**. Copy the config into `js/firebase-config.js`. These values are public identifiers, not secrets.
5. **Firestore > Rules**: paste the contents of `firestore.rules` and Publish. If the console shows an error, fix it before going live (see `docs/REPORT.md`, "Rules not machine-checked").
6. **Firestore > Indexes**: create the composite indexes listed in `firestore.indexes.json`. Easiest: use the Firebase CLI once (`firebase deploy --only firestore`, needs Node only for that command), or open the site, run each search once, and click the "create index" link Firestore prints in the browser console. Indexes take a few minutes to build.
7. **Authentication > Settings > Authorized domains**: add `USERNAME.github.io`.
8. Optional: **App Check** with reCAPTCHA v3 (free); put the site key in `js/firebase-config.js` and enforce it for Firestore and Authentication after testing.

## 2. Make yourself an admin (no server needed)
1. Sign up on the site and note your user id (Firebase console > Authentication > Users > User UID).
2. Firestore console > Start collection `admins` > Document ID = your UID > add any field (e.g. `since` = text `now`).
3. Log out and in. An **Admin** link appears. Only the console can create these documents; the rules forbid it for every client.

## 3. Deploy on GitHub Pages
1. github.com > New repository named `BloodConnect` (public, free GitHub plan needs a public repo for Pages).
2. Upload everything from this folder (including the hidden `.nojekyll` file) so that `index.html` is at the repository root. On a phone or desktop: *Add file > Upload files*, drag the contents, Commit.
3. Repository **Settings > Pages**: Source = *Deploy from a branch*, Branch = `main`, Folder = `/ (root)`, Save.
4. After about a minute the site is at `https://USERNAME.github.io/BloodConnect/`.
5. All links are relative, so it works under the `/BloodConnect/` sub-path. Renaming the repository needs no code change.

## 4. Spark plan notes
* Firestore free quota per day: 50,000 reads, 20,000 writes, 20,000 deletes, 1 GiB stored. Searches are limited to 10-50 documents per request.
* Authentication on Spark: password-reset emails 150/day, verification emails 1,000/day (verify at https://firebase.google.com/docs/auth/limits; limits change).
* Phone/SMS sign-in is **not** used (it would need Blaze).
* Map tiles come from OpenStreetMap's free tile server: fine for a small community site, not for heavy traffic. Change `TILE_URL` in `js/map-config.js` to switch provider.

## 5. How it works without Cloud Functions
Everything the old functions did is now either a client workflow checked by `firestore.rules`, or documented as a limitation. Short version:

| Old Cloud Function | Now |
|---|---|
| saveProfile / getMyContact | Client writes `users/{uid}` and `users/{uid}/private/contact`; rules validate shape and phone format |
| createContactRequest | One document per pair (`requesterId_donorId`) so duplicates are impossible; rules enforce verified email, donor availability, 7-day pause and a 3/hour, 10/day counter |
| respondContactRequest | Donor updates status; rules allow only the donor, once |
| revealContact | The phone document is readable only by its owner or the other side of an **accepted** request, for 14 days, enforced by rules |
| createBloodRequest / updateBloodRequest | Rules validate every field, date window, owner and a 5/day counter |
| notifications | Created in the same batch as the event; rules accept only fixed wording for real events |
| reportUser | Deterministic id = one report per pair; 5/day counter |
| deleteAccount | Client deletes its own documents, then its login |
| admin* functions | Rules check the admin marker on every read/write |
| expireRequests (nightly) | Not possible. Past-dated requests are hidden from searches, and are marked expired when their owner or an admin next opens them |
| Push notifications (FCM) | Not possible without a server. Replaced by in-app alerts plus optional device alerts while a tab is open |

## 6. Test checklist after setup (none run yet against live Firebase)
- Sign up, log in, log out, forgot-password email arrives, verification email arrives.
- Profile saves; a second account cannot read `users/{uid}/private/contact` (try in the Firestore Rules Playground).
- Register as donor (with and without map point); the document has no phone field.
- Second (verified) account searches and sees the donor; contact request; accept; both see numbers; after "Decline" no number.
- Post a blood request; matching donor gets an alert; edit, fulfil, cancel.
- Admin: overview counts, users, requests, reports.
- **Rules to try first** because they could not be machine-checked: saving a donor with a map point, admin Overview, deleting an account with more than 20 requests.
- Map: markers, filters, "Use my location" allow and deny.

## Project layout
```
index.html, login.html, register.html, forgot-password.html, profile.html,
donor-registration.html, find-donors.html, map.html, contact-requests.html,
request-blood.html, blood-requests.html, notifications.html, admin.html,
about.html, privacy.html, terms.html, 404.html
css/    style.css, responsive.css, map.css
js/     firebase-config.js (EDIT), map-config.js, firebase.js, auth.js, database.js, donors.js,
        blood-requests.js, notifications.js, admin.js, map.js, main.js, ui.js, utils.js, ...
js/pages/  one small script per page
assets/ icons, vendor/leaflet (bundled, v1.9.4, BSD-2)
firestore.rules, firestore.indexes.json, firebase.json, sw.js
docs/   FEATURES.md, REPORT.md
```
Run locally by serving the folder with any static server (modules do not work from `file://`), e.g. `python3 -m http.server`.
