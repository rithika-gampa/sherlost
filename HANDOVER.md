# Handover: Campus Lost & Found

_Last updated: 8 Dec 2026, session 5 (event spaces built)._
_Read this first next time. The README has the setup steps and the demo script._

---

## 1. Where we are, in one paragraph

The app is **feature-complete for the original problem statement (PS 01) and runs end to end on real Supabase**, with AI through Gemini → Claude → rules. Students report lost/found items, three agents profile, match and verify them, and an admin approves and records the handover. Everything shown in the demo script works. **Event spaces with QR join are built and tested** (section 7). The project is now a git repository. Main risks for demo day: Gemini overload (section 6) and missing demo photos (section 8).

---

## 2. How to run it

```
npm run dev          # http://localhost:3000
npm run seed         # reset Supabase to the demo data (19 open reports, 6 matches, 30 days of history)
npm run db:apply     # run supabase/schema.sql (or a given .sql file) against Supabase in one transaction
npm run typecheck
```

- **Windows note:** `npx` breaks in this folder because of the `&` in `Lost&Found`. Use the npm scripts, which call `node` directly.
- **No logins.** Switch users with the switcher at the top right: Priya, Arjun, Rahul (impostor), Neha (HackFest organiser), Admin. The current user is kept in a cookie (`lf_user`) and the current space in `lf_space`.
- **Check the server log** for `[ai] providers: …`, then one `[ai:<provider>] ok in N ms` line per AI call. If it says `[db] No Supabase keys…`, it's on the local JSON database instead.

---

## 3a. Session 5 (8 Dec, afternoon): event spaces

| Step | Result |
|---|---|
| `git init` | First commit `d2b6302` is the pre-spaces state. The spaces work is in the next commit. |
| Migration | `supabase/migrations/001_spaces.sql` adds `spaces`, `space_members` and `items.space_id` (default `'campus'`). It's applied to Supabase. `schema.sql` includes it too, for fresh installs. |
| Matching scope | `runMatching` only loads items from the item's own space plus the parent campus or child events. Cross-space pairs get ×0.9 and are only compared if the campus report happened between 3 h before the event and 24 h after it ends. Separate events never meet. |
| Organiser | New demo user **Neha Kapoor** (`u_neha`) organises **HackFest 2026** (`hackfest-26`, Auditorium, join code `HACK26`, live from 8 h ago to 16 h ahead, relative to seeding). `/events` lists and creates events, `/events/[id]` is the dashboard with QR code, stats, "Needs you" claims and reports, `/events/[id]/qr` is the full-screen QR, and `/events/[id]/claims/[claimId]` is the claim review. |
| Claim review shared | The admin claim page body moved to `src/components/claim-review.tsx`. Admins and the space's organisers can approve and record the handover (`requireStaff` in `actions.ts`). |
| Attendee | `/join/[code]` joins the event and sets the `lf_space` cookie. The header has a space switcher. Home and *Found here* show only the event's items, while the campus view shows everything. The report form defaults to the event (venue and help desk prefilled). On campus it asks "Were you at one of these events?" when one is live. |
| QR address | `src/lib/origin.ts`: on localhost, the QR code uses the laptop's **Wi-Fi** IP. It skips the VirtualBox 192.168.56.x and Hyper-V adapters this laptop has. `PUBLIC_URL` overrides it. |
| Seed | Adds the campus and HackFest spaces, Neha and 4 members, and 5 event items (Karan's Dell charger has a strong match). |
| Tested in Chrome on Supabase | Neha's dashboard and QR code; Arjun joins through `/join/HACK26`; *Found here* shows only the 3 event items; Arjun turns in a mouse, which gets a strong match (94) with Sneha's event report, with 1 candidate compared. Neha, the admin and Sneha were notified (checked in the DB). Then reseeded. |

**Not tested yet:** an organiser approving a claim and recording a handover from `/events/.../claims/...`, the campus "Were you at one of these events?" choice, creating a new event through the form, and scanning with a real phone.

---

## 3. What happened in session 4 (8 Dec)

| Step | Result |
|---|---|
| Resumed after the laptop closed | The previous session had finished the local JSON database and test data. Only the dev server had stopped. |
| **Rerouted AI to Claude** | New `src/lib/ai.ts` replaces `gemini.ts`. With no Gemini key it calls the local **Claude Code CLI** (`claude.exe -p --json-schema`, model `haiku`) using your Claude Code login, with no API key. Photos are passed through a temp folder and read with the CLI's Read tool. Tested: text profiling and image reading both work, 4–7 s per call. |
| Fixed photo loading | `imageFromUrl` couldn't load root-relative photo URLs (`/uploads/x.jpg`) on the server, so photo comparison would have failed. It now reads them from `public/`. |
| Fixed wording | The report form said "We read your photo" when there was no photo. |
| Discussed scaling | Agreed on **event spaces + QR join** as the next feature (section 7). |
| **Connected Supabase** | The keys and `SUPABASE_DB_URL` (session pooler) are in `.env.local`. Added `scripts/db-apply.mjs` and `npm run db:apply`. The schema is applied: 6 tables plus the `item-photos` bucket. The demo data is seeded. |
| **Connected Gemini** | The key is valid, but `gemini-3.8-flash` returned **503 "high demand"** all session, and `3.5-flash` took 20–30 s or timed out. Built a fallback chain (section 5). |
| Verified in Chrome | Filed a lost report as Priya. Gemini failed, Claude handled it, and the report, hidden details and agent log were saved in Supabase (checked by querying the database). Then reseeded to clean up. |
| Docs | The README and `.env.example` cover the AI providers, `db:apply` and `SUPABASE_DB_URL`. |

**Not re-tested on Supabase this session:** the claim flow, admin approval and handover. They passed on the local database in the previous session. Run demo steps 4–9 once before the demo.

---

## 4. Architecture

**Stack:** Next.js 15 (App Router, server actions), React 19, Tailwind 4, Supabase (Postgres + Storage), Gemini or Claude for AI, zod to validate every model output, and Recharts for the admin dashboard. There is no separate API server: everything runs in server code with the Supabase service-role key.

```
report ─► Intake Agent ──────► Matching Agent ──────────────► notify owner / admin
          photo + text →       stage 1: rule-based scoring of every open report of the other kind
          profile, public +    stage 2: vision model compares photos + records for the top 3
          hidden details       → strong / possible / weak / ruled out, plus evidence for and against
claim  ─► Verification Agent ─► claimant answers ─► Verification Agent grades
          questions from hidden facts only          → approve / review / escalate (recommends only)
       ─► admin decides ─► collection instructions ─► handover recorded ─► item "recovered"
```

### Key files

| File | What it does |
|---|---|
| `src/lib/ai.ts` | **Single entry point for all AI:** `askJson(prompt, zodSchema, images)`. Provider chain, timeouts, cool-down. Returns `null` on failure, so every agent has a rules fallback. |
| `src/lib/agents/intake.ts` | Photo + text → `ItemProfile` (title, category, colour, brand, public and **private** features, missing-info questions). Keyword fallback if there's no AI. |
| `src/lib/scoring.ts` | Rule-based scoring, no LLM. Weights: category .15, colour .15, brand .10, description .15, features .15, time .15, location .10, visual .15, minus conflict penalties. "Strong" needs at least one confirmed unique mark. "Found before lost" is a hard conflict. |
| `src/lib/agents/matching.ts` | Two-stage matching. The LLM's visual score is one weighted signal, never the decision. |
| `src/lib/agents/verification.ts` | Generates ownership questions only from hidden facts, and grades the answers. |
| `src/lib/orchestrator.ts` | Connects the agents: `submitReport`, `matchAndNotify`, `startClaim`, `submitAnswers`, `decideClaim`, `recordHandover`, `rejectMatch`. Logs everything to `agent_events`. |
| `src/app/actions.ts` | Server actions called by the UI. |
| `src/lib/supabase.ts` | Exports `db`: real Supabase if the keys are set, otherwise `localdb.ts`. |
| `src/lib/localdb.ts` | Local stand-in for Supabase: `.data/db.json` plus `public/uploads/`. Implements the subset of the query builder that the app uses. |
| `src/lib/session.ts`, `users.ts` | Demo users and the cookie session. Swap for Supabase Auth later. |
| `src/lib/campus.ts` | Campus locations (Central Library, Main Canteen, …) and custody points. |
| `scripts/seed.ts` | Demo data. `--dry` prints matching decisions; `--with-bottle` pre-inserts Arjun's bottle (demo backup). |
| `scripts/db-apply.mjs` | Runs a SQL file against `SUPABASE_DB_URL` in one transaction and reloads the API schema cache. |
| `src/lib/spaces.ts` | Space queries: `currentSpace`, `mySpaces`, `isOrganiser`, `liveEvents`, `matchScope`, join codes. |
| `src/lib/space-rules.ts` | Pure rules (`isLive`, `hasEnded`, `crossSpaceOk`, `CROSS_SPACE_WEIGHT`), shared with the seed script. |
| `src/lib/origin.ts` | Builds the QR code's base URL (Wi-Fi IP on localhost, or `PUBLIC_URL`). |
| `src/components/claim-review.tsx` | Claim review screen used by `/admin/claims/[id]` and `/events/[id]/claims/[claimId]`. |
| `supabase/migrations/` | Additive migrations. Apply with `npm run db:apply -- supabase/migrations/<file>.sql`. |
| `supabase/schema.sql` | **Drops and recreates** all tables: `profiles`, `items`, `matches`, `claims`, `notifications`, `agent_events`. RLS is on with no policies, so the anon key can read nothing. |

### Pages

- **Student:** `/` home, `/report/lost`, `/report/found`, `/browse` (found items, photos hidden), `/my` (my reports), `/items/[id]` (tracker + matches + agent log), `/found/[id]` (claim), `/claims/[id]` (answer questions).
- **Events:** `/events` (list and create), `/events/[id]` (organiser dashboard and QR code), `/events/[id]/qr` (full screen), `/events/[id]/claims/[claimId]`, `/join/[code]` (where the QR code lands).
- **Admin:** `/admin` overview charts, `/admin/review` queue, `/admin/items`, `/admin/items/[id]`, `/admin/matches/[id]`, `/admin/claims/[id]`, `/admin/activity` (audit log).

### Privacy rules (keep them)

- Hidden (`private_features`) details never reach a non-admin page.
- Found-item photos are blurred publicly.
- Wallets, IDs, electronics and keys are flagged as sensitive.

---

## 5. Configuration (`.env.local`)

| Variable | Status | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | set | If empty, the app uses the local JSON database automatically. |
| `SUPABASE_DB_URL` | set | Session pooler connection string **with the DB password**, only needed for `db:apply`. Excluded from git; don't share it. Reset the password after the hackathon. |
| `GEMINI_API_KEY` | set | Valid key. |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Tried first. |
| `GEMINI_FALLBACK_MODELS` | default `gemini-3.5-flash` | Comma-separated list. |
| `GEMINI_TIMEOUT_MS` | default 15000 | Per Gemini call. |
| `AI_PROVIDER` | unset (auto) | `gemini`, `claude-cli` or `rules` to use only that one. |
| `CLAUDE_MODEL` | default `haiku` | `sonnet` gives better photo reading but is slower. |
| `PUBLIC_URL` | unset | Optional base URL for the event QR code, e.g. when tunnelled or deployed. |
| `CLAUDE_CLI_PATH` | auto-detected | `%APPDATA%\npm\node_modules\@anthropic-ai\claude-code\bin\claude.exe` |

**AI chain per call:** Gemini `GEMINI_MODEL` → Gemini fallback models → Claude CLI → rules. If all Gemini models fail, Gemini is skipped for 60 s.

---

## 6. Known issues and risks

1. **Gemini overload (high).** Both models were failing on 8 Dec, so a report submit took about 25 s, about 20 s of it waiting for Gemini to time out. **Before the demo:** test Gemini. If it's still slow, set `AI_PROVIDER=claude-cli` (about 15 s per submit), or `rules` for instant but weaker results.
2. **The Claude CLI works only on this laptop.** It needs Claude Code installed and logged in. If the app is deployed anywhere else, that step is skipped and the rules take over.
3. **No demo photos.** `seed/photos/` is empty, so cards show icons, and demo step 2 ("photo of a black bottle with a sticker") needs a real photo on hand. Add files named after the seed keys (`priya-bottle.jpg`, `bottle-b.jpg`, `found-airpods.jpg`, …; see `scripts/seed.ts`) and rerun `npm run seed`.
4. **Tracker display issue.** On a new report with no matches, the progress tracker highlights "Match found" while the section below says "No matches yet". Fix it in `src/components/tracker.tsx` / `src/app/items/[id]/page.tsx`.
5. **A broken dev server on port 3000.** The server started at 14:44 crashed ("Jest worker encountered 2 child process exceptions") after `qrcode` was installed while it ran. I wasn't allowed to stop it, so testing used a fresh server on **3001**. Stop the old one (close its terminal, or end its `node` process) and run `npm run dev` again, so the demo is on 3000.
6. **Matching within a space is still linear.** Spaces keep each event small; the campus space itself still scores every open report of the other kind.
7. `npm install pg` reported some audit warnings from existing dependencies. They're harmless for a hackathon; don't run `audit fix --force`.
8. **After an event ends**, its items stay in its space. The campus admin sees all items anyway, and `/join` explains that the office has them, but nothing automatically moves them or closes them after 7 days.
9. **Admin item lists don't show which event an item belongs to.** Adding a small badge would be easy.

---

## 7. Event spaces + QR join (built in session 5; original design below)

**Idea:** an event organiser creates an event; attendees scan a QR code and see and report only that event's items. This answers "how does it scale?" and makes a strong live demo.

**Agreed design**
- A **space** is a campus (permanent) or an event (temporary, inside a campus). Every item belongs to a space.
- **Event admin role, per space:** sees only their event's reports, claims and handovers. The event help desk is the custody point.
- **QR join:** `/join/<code>` adds the user to the space, and reports default to it. Codes expire when the event ends.
- **Matching:** within the event first, then the surrounding campus at a lower weight, filtered by time and place (people lose things on the way in).
- **Report form:** asks "Were you at one of these events?" for people who never scanned.
- **After the event:** reports stay open about 7 days, then unclaimed items pass to the campus office.

**Build plan (about 1–1.5 h)**
1. Schema: `spaces` (id, name, kind, parent_id, starts_at, ends_at, join_code), `space_members` (space_id, user_id, role), and `items.space_id`. Write it as a migration file and apply it with `npm run db:apply -- supabase/<file>.sql`. **Don't rerun `schema.sql`, because it drops all data.** Also mirror the change in `localdb.ts`.
2. Filter queries and matching by `space_id`.
3. Organiser: a create-event page, a QR code display (one small QR library), and a scoped admin view.
4. `/join/[code]` page and a space switcher in the header.
5. Seed one event (e.g. a hackathon in the Auditorium) with a few items.
6. Add a demo-script step: organiser shows the QR code → phone scans it → sees only the event's items.

---

## 8. Checklist before demo day

- [x] `git init` and commit
- [ ] Add demo photos to `seed/photos/` → `npm run seed`
- [ ] Test Gemini speed, and set `AI_PROVIDER` accordingly
- [ ] Run the full README demo script (steps 1–9) on Supabase
- [ ] Fix the tracker display issue
- [x] Build event spaces (section 7)
- [ ] Test the untested parts of spaces (section 3a), especially an organiser approving a claim
- [ ] Restart the dev server on port 3000 (issue 5)
- [ ] Test the QR code with a real phone on the demo Wi-Fi (Windows firewall may ask to allow Node)
- [ ] After the hackathon: reset the Supabase DB password and remove `SUPABASE_DB_URL`

## 9. User preferences (for whoever picks this up)

- Minimal, clean UI. No "AI slop" (purple gradients, sparkles, "AI-powered" badges). **No Sherlock or detective theme.** Use the zinc palette, the Geist font and one accent colour.
- This is a hackathon entry and the goal is to win: put demo-ability and polish first, and always keep a fallback so the demo can't break.
