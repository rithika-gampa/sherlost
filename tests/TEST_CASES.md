# Sharelost test cases

Two kinds of test live here:

- **Automated unit tests** in `tests/unit/`, run with `npm test` (Node's built-in test runner, no extra packages). They cover the parts with no UI: match scoring, campus distances, event time windows, formatting and the local stand-in database.
- **Manual end-to-end cases** (below): the flows to click through before a demo or a deploy. Run them on a phone where it says so.

Status: ✅ = in the app today · 🛠 = being built now (accounts, admin spaces, peer verification, chat, speed). Expected results for 🛠 cases describe the agreed design.

---

## Automated (`npm test`)

| File | What it checks |
|---|---|
| `scoring.test.ts` | A real match with a shared unique mark is **strong**; a look-alike found **before** the item was lost is **ruled out**; a different category never matches; conflicting colour or brand blocks "strong"; looking alike without a unique mark isn't "strong"; a different mark of the same kind is a conflict; the visual signal raises the score; scores stay in 0–1. |
| `campus-and-spaces.test.ts` | Distances are symmetric with a fallback; an event counts as live from 2 h before it starts to its end; "ended" applies only to events; campus reports match an event only if they happened between 3 h before it and 24 h after it. |
| `format.test.ts` | Percentages and "time ago" text. |
| `localdb.test.ts` | The local JSON database: defaults on insert, filters, order and limit, update, upsert on a conflict key, single vs maybeSingle, joins, delete. |

Add a test whenever a rule changes: matching thresholds, verification rules, time windows.

---

## Manual end-to-end cases

### 1. Joining a space by QR 🛠

| # | Steps | Expected |
|---|---|---|
| 1.1 | Scan a space's QR with a phone camera | Opens `https://sharelost.vercel.app/join/<CODE>` showing the space's name and a form: name + password |
| 1.2 | Enter a new name and a password of 6+ characters | Account created; lands on the home screen with two buttons, "I lost something" and "I found something" |
| 1.3 | Close the browser, scan the same QR again on the same phone | Signs straight in; no form |
| 1.4 | On a second phone, scan the QR and enter the same name and password | Signed in to the same account |
| 1.5 | On a second phone, enter the same name with a wrong password | "That name is taken here. Wrong password?"; no account created |
| 1.6 | Enter the same name in a **different** space | A separate new account (names are unique only within a space) |
| 1.7 | 6 wrong passwords in a row | Further attempts are blocked for a few minutes |
| 1.8 | Open `/join/NOPE00` | Friendly "code not valid" page |
| 1.9 | Open the QR of an event that has ended | Existing accounts can sign in; new accounts are refused |
| 1.10 | Sign out, then scan again | Asks for name and password again |

### 2. Admin 🛠

| # | Steps | Expected |
|---|---|---|
| 2.1 | `/auth/admin` → sign up with name, email, password | Lands on `/admin` with an empty state |
| 2.2 | Create a **campus** space | It's listed with its own QR code and join code |
| 2.3 | Create an **event** with a start and end time inside that campus | A separate QR code; status Live, Upcoming or Ended is correct |
| 2.4 | Open the dashboard after some activity | Shows **counts only**: members, lost, found, returned. No names, titles or photos anywhere |
| 2.5 | Edit the space name or times | The change shows on the join page |
| 2.6 | Regenerate the code | The old QR stops working; the new one works |
| 2.7 | Delete a space (two-step confirmation) | The space, its accounts and its reports are gone |
| 2.8 | A second admin signs in | Sees only their own spaces; can't open the first admin's space by URL |
| 2.9 | An attendee opens `/admin` | Redirected to admin sign-in |
| 2.10 | Download the PNG and open the full-screen QR | Both scan correctly from a phone across a room |

### 3. Reporting ✅ / 🛠

| # | Steps | Expected |
|---|---|---|
| 3.1 | "I lost something" → description only → Continue | The details are filled in; identifying details are listed as hidden |
| 3.2 | "I found something" → photo → Continue | The photo is read; marks like stickers go to the hidden details |
| 3.3 | Submit 🛠 | The item page opens in **under 2 s** with "Checking for matches…", which updates by itself |
| 3.4 | The AI provider is down (set `AI_PROVIDER=rules`) | Reporting still works with the rule-based fallback |
| 3.5 | A found item at an event | Location and help desk are prefilled from the space |

### 4. Matching ✅

| # | Steps | Expected |
|---|---|---|
| 4.1 | Lost black bottle with a green leaf sticker; a found bottle with the same sticker | Strong match; the owner is notified |
| 4.2 | A look-alike bottle found **before** it was lost | Ruled out, with the reason shown |
| 4.3 | Items in two different events | Never matched to each other |
| 4.4 | A campus report from around an event's time vs an event item | Compared, at a slightly lower score |

### 5. Match privacy and verification 🛠

| # | Steps | Expected |
|---|---|---|
| 5.1 | The owner opens the match notification | "We found something that matches your description": title, category, colour, strength. **No location, photo, finder name or walking time** |
| 5.2 | "Is this yours? Verify" → step 1: pick the right place | Continues to 2 hidden-detail questions |
| 5.3 | Pick a wrong place | The claim is rejected, with one retry allowed; after that, no more claims on this match |
| 5.4 | "I'm not sure" → enter when they last had it (before the found time) | Asked **3** questions; needs ≥2 right and none wrong |
| 5.5 | "I'm not sure" with a last-seen time after the found time | Rejected |
| 5.6 | Correct answers | The finder is notified: "Someone answered your questions: review" |
| 5.7 | Wrong answers to the hidden details (the impostor case) | Rejected; the finder isn't bothered |
| 5.8 | A user who isn't the owner opens `/matches/<id>` | Redirected away |

### 6. Finder review, chat and return 🛠

| # | Steps | Expected |
|---|---|---|
| 6.1 | The finder opens the claim | Sees the claimant's name, the location verdict, and each answer next to their own hidden detail; Accept / Decline |
| 6.2 | Accept | Both are connected; the chat opens for both |
| 6.3 | Send messages both ways | They appear on the other phone within ~4 s; 1–1000 characters; names only |
| 6.4 | A third user opens `/claims/<id>` | Redirected away |
| 6.5 | Decline | The claimant sees a kind "not approved" message; no chat |
| 6.6 | "Mark as returned" | The claim shows Returned; both items show recovered; the admin's "returned" count goes up |

### 7. Speed 🛠

Measure on the deployed site (`next build` + `next start` locally is close). Dev mode is much slower and doesn't count.

| # | Page | Target |
|---|---|---|
| 7.1 | Home after scanning | First content in < 1 s on 4G |
| 7.2 | Item page, my reports | < 1 s server time |
| 7.3 | Submit a report | < 2 s until the item page appears |
| 7.4 | First AI step (reading the photo) | Typically < 8 s; never hangs past ~20 s, and falls back to rules |

### 8. Privacy and security checks 🛠

| # | Check | Expected |
|---|---|---|
| 8.1 | View the page source or network data of any attendee page | No `private_features` of someone else's item, and no password hashes |
| 8.2 | Cookies | `lf_device` is httpOnly, SameSite=Lax, and Secure in production; the database stores only its hash |
| 8.3 | The Supabase anon key | Can read nothing (RLS on, no policies) |
| 8.4 | Admin pages | No personal data at all |
