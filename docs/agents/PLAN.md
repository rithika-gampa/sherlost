# Multi-agent plan: accounts, admin spaces, peer verification, simple attendee UI, performance

The coordinator (main agent) wrote this. **Read all of it before you start.** Each agent works in its own git worktree,
on its own branch, and edits **only the files it owns** (section 2). If you need a change in someone else's file,
don't make it: describe it under "Requests for other owners" in your final report.

## 1. Product decisions (already made, don't re-decide)

**Production URL:** `https://sharelost.vercel.app`. QR codes point to `<origin>/join/<CODE>`.

**Accounts**
- **Attendee:** scans a space's QR → `/join/<CODE>` → types **name + password** → has an account **in that space**.
  The name is unique *within the space* (enforce it in code too, because the local JSON DB has no unique indexes).
  One form handles both cases: a new name creates the account, while an existing name plus the right password signs in (a new phone).
  An existing name with the wrong password gives the error "That name is taken here. Wrong password?".
- **Device recognition:** a random 32-byte token in an httpOnly, SameSite=Lax, 1-year cookie `lf_device`. Only `sha256(token)` is stored,
  in `device_sessions(token_hash, profile_id)`. Scanning the QR again on a known device signs straight in with no form.
  One device can hold several accounts (one per space, plus an admin). **No MAC addresses or fingerprinting**, because browsers can't read them.
- **Admin:** `/auth/admin` → sign up or sign in with **email + password** (plus a display name on sign-up). Admins have no space (`space_id` null).
- **Passwords:** Node `crypto.scrypt` with a random salt, stored as `scrypt$<saltHex>$<hashHex>`. No new dependencies.
- **Current space:** cookie `lf_space`. An attendee's current account is the device's account whose `space_id` = `lf_space`.
  With no `lf_space`, use the device's most recently used attendee account and treat its space as current.
- **The demo user switcher goes away.** Seed users get passwords (the coordinator updates `scripts/seed.ts`).

**Admin:** sees only their own spaces (`spaces.created_by` = admin id). They can create (campus or event, each with **its own QR**),
edit, and delete (with confirmation; cascades). The dashboard shows **counts only**: members, lost reports, found reports, returned.
**No names, item titles, photos or any other personal data.** The old admin pages (review, items, matches, claims, activity, overview charts) and `/events/**` are removed.
An event can optionally sit inside one of the admin's campus spaces (`parent_id`); matching scope stays as in `src/lib/spaces.ts`.

**Attendee home after scanning:** two big buttons, "I lost something" and "I found something", and nothing else,
apart from a small link to "My reports" once they have any. The browse listing and claiming from it are removed:
claims now start only from an AI match.

**Matches and verification (peer-to-peer; no admin in the loop)**
1. A match (strong or possible) notifies the owner: **"We found something that matches your description."**
   The owner's views of a match show **no location, no photo, no finder identity, no walk time**. They show only
   title/category/colour, the match strength, and a **"Is this yours? Verify"** button.
2. **Step 1, location:** "Where did you lose it?" Pick up to 3 campus locations, or **"I'm not sure"**.
   Pass if any picked place is within 300 m of the finder's recorded place (`distance()` in `src/lib/campus.ts`).
3. **Step 2, hidden-detail questions** (the existing Verification Agent, generated only from the finder's hidden details).
   - Location passed → 2 questions, both must not be "mismatch".
   - **"I'm not sure" fallback:** ask "When did you last have it?" (it must be before the found time and within 72 h), then **3** questions;
     at least 2 must be "match" and none "mismatch". The stricter bar makes up for the missing location.
   - Location failed → claim `rejected`, with one retry allowed (a second claim on the same match is refused after that).
4. **Step 3, finder review:** the finder sees the claimant's answers next to their own hidden details and **accepts or declines**.
   (People recognise their own things best; this replaces admin approval.)
5. **Step 4, connected:** both agreed → a private chat between the two accounts (names only), to agree where and when to meet.
6. **Step 5:** either side taps "Mark as returned" → claim `returned`, both items `recovered`.

**Speed:** report submission must return as soon as the item is saved. Matching runs afterwards via `after()` from `next/server`.
The item page shows "Checking for matches…" and refreshes itself until results arrive (max ~60 s).

## 2. File ownership (exclusive)

| Agent | Owns (create / edit / delete) |
|---|---|
| **A: Auth & devices** | `src/lib/session.ts`, `src/lib/users.ts`, `src/lib/auth/**` (new), `src/app/actions/auth.ts`, `src/app/auth/**` (new), `src/app/join/**`, `src/middleware.ts` (new, optional) |
| **B: Admin spaces** | `src/app/admin/**`, `src/app/events/**` (delete), `src/app/actions/spaces.ts`, `src/lib/spaces.ts`, `src/lib/space-rules.ts`, `src/lib/origin.ts`, `src/components/admin/**` (new) |
| **C: Verification & connect** | `src/lib/orchestrator.ts`, `src/lib/agents/verification.ts`, `src/lib/claims.ts` (new), `src/app/actions/claims.ts`, `src/app/actions/chat.ts` (new), `src/app/claims/**`, `src/app/matches/**` (new), `src/app/found/**` (delete), `src/components/claim-form.tsx`, `src/components/claim-review.tsx`, `src/components/admin-actions.tsx`, `src/components/chat/**` (new) |
| **D: Attendee UI** | `src/app/page.tsx`, `src/app/layout.tsx`, `src/app/globals.css`, `src/app/report/**`, `src/app/items/**`, `src/app/my/**`, `src/app/browse/**` (delete), `src/app/actions/reports.ts`, `src/app/actions/notifications.ts`, `src/components/header.tsx`, `src/components/header-client.tsx`, `src/components/item-card.tsx`, `src/components/report-form.tsx`, `src/components/tracker.tsx`, `src/components/ui.tsx`, `src/components/activity.tsx`, `src/components/breakdown.tsx`, `src/components/compare.tsx`, `src/lib/format.ts` |
| **E: Performance** | `src/lib/supabase.ts`, `src/lib/ai.ts`, `src/lib/agents/intake.ts`, `src/lib/agents/matching.ts`, `src/lib/scoring.ts`, `src/lib/queries.ts`, `src/lib/localdb.ts`, `next.config.ts`, `package.json`, `package-lock.json`, `tsconfig.json`, `src/app/loading.tsx` (new), `src/components/skeletons.tsx` (new), `supabase/migrations/003_*.sql` (new), `docs/perf-audit.md` (new) |
| **Coordinator** | `src/lib/types.ts`, `src/lib/campus.ts`, `supabase/schema.sql`, `supabase/migrations/001_*`, `002_*`, `scripts/**`, `README.md`, `HANDOVER.md`, `docs/agents/**`, `.gitignore`, `.env.example` |

You may **import** anything. Put new shared types in **your own** files, not in `types.ts`.
If you delete a file, make sure nothing **you own** still imports it. If a file owned by someone else imports it, list that in your report.

## 3. Contracts: stable signatures you can rely on

**Session** (`src/lib/session.ts`, A implements; everyone calls):
```ts
currentUser():  Promise<Profile | null>  // attendee account in the current space
requireUser():  Promise<Profile>         // redirects to "/" when signed out
currentAdmin(): Promise<Profile | null>
requireAdmin(): Promise<Profile>         // redirects to /auth/admin
currentAccount(): Promise<Profile | null> // admin ?? attendee (header)
notify(userId, title, body, link?)  and  logEvent({...})   // unchanged
```
All of these are React `cache()`d. `Profile` is in `types.ts` (`space_id`, `email` optional).

**A also exports** from `src/app/actions/auth.ts`: `signOut(): Promise<void>` (clears the session for the current account and redirects to "/").

**Spaces** (`src/lib/spaces.ts`, B): keep these exports working with the same signatures:
`getSpace(id)`, `spaceByCode(code)`, `allSpaces()`, `isLive`, `hasEnded`, `liveEvents()`, `matchScope(spaceId)`, `makeJoinCode()`,
`CROSS_SPACE_WEIGHT`, `crossSpaceOk`, and `currentSpace(userId)`. Reimplement `currentSpace` as "the user's account space (profile.space_id), else campus" if you like.
`mySpaces` and `isOrganiser` may be removed once unused (C must not depend on them).

**Orchestrator** (`src/lib/orchestrator.ts`, C): keep `submitReport(input): Promise<string>` with the same input shape. It must insert the item, log it,
schedule matching with `after()` and return the id **without waiting for matching**. Keep `matchAndNotify(item)`.
New: `startClaimFromMatch(matchId, claimantId): Promise<string>` (claim id), `submitLocation(claimId, answer: LocationAnswer)`,
`submitAnswers(claimId, answers)`, `finderDecide(claimId, finderId, "accepted"|"declined")`, `markReturned(claimId, byUserId)`.

**Routes other agents link to:**
- `/join/<CODE>` (A): QR landing, sign in or create an account. `/auth/admin` (A): admin sign-in and sign-up.
- `/` (D): attendee home with two buttons. Signed out: a short landing ("Scan the QR code at your campus or event", a code box that goes to `/join/<CODE>`, and "Admin? Sign in" → `/auth/admin`). Admins visiting `/` → redirect `/admin`.
- `/report/lost`, `/report/found`, `/my`, `/items/<id>` (D).
- `/matches/<matchId>` (C): the owner's "Is this yours?" page → starts the claim → `/claims/<claimId>` (C), which serves **both** the claimant and the finder, including the chat.
- `/admin`, `/admin/spaces/new`, `/admin/spaces/<id>`, `/admin/spaces/<id>/qr` (B).

**Data D shows on `/items/<id>`:**
- Owner of a **lost** item: matches from `matches` where `lost_id = item.id` and `state in (strong, possible)` and `status != rejected`: title, category, colour, state, link to `/matches/<match.id>`. Nothing about location or the finder.
- Finder of a **found** item: claims where `found_id = item.id`: claimant **name** (from `profiles`), status, link `/claims/<id>`. Highlight `finder_review` ("Someone answered your questions: review").
- While `?new=1` and no `matching` agent event exists yet for the item: show "Checking for matches…" and refresh every 3 s (max 60 s).

## 4. Rules

- **Don't touch the shared Supabase database.** Your worktree has no `.env.local`, so the app uses the local JSON DB (`.data/db.json`), which is what you test against.
  (E may copy `.env.local` **only to measure read latency**, with read-only queries. No inserts, updates, deletes, migrations or seeding.)
- node_modules: from your worktree root run (PowerShell)
  `New-Item -ItemType Junction -Path node_modules -Target 'C:\Users\Sai Rithika Gampa\Desktop\Projects\Lost&Found\node_modules'`.
  **Don't run `npm install`** (E: if a dependency is essential, explain it in the report instead).
- The folder path contains `&`: use `npm run <script>`, never `npx`.
- Before finishing: `npm run typecheck` must pass for your files. If an error is caused by another owner's file still calling an
  old API you removed, keep a compatible export instead of breaking it, or list it clearly.
- Smoke test with `npm run dev -- -p <port>` (A 3101, B 3102, C 3103, D 3104, E 3105) and curl. Don't open a browser.
- UI: keep the current visual language (zinc + one accent, Geist). **A full visual redesign is coming later**, so don't restyle. Simple, minimal copy.
  No "AI-powered" badges, sparkles or detective theme.
- Commit on your worktree branch with clear messages, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. **Never push.**
- Final report (your last message): what you built, the files changed, how you tested it, anything not done, and "Requests for other owners".
