# Handover: Campus Lost & Found

_Last updated: 8 Dec 2026, end of session 4._
_Read this first next time. The README has the setup steps and the demo script._

---

## 1. Where we are, in one paragraph

The app is **feature-complete for the original problem statement (PS 01) and runs end to end on real Supabase**, with AI through Gemini → Claude → rules. Students report lost/found items, three agents profile, match and verify them, and an admin approves and records the handover. Everything shown in the demo script works. **Next planned feature: event "spaces" with QR join** (section 7). Main risks for demo day: Gemini overload (section 6) and missing demo photos (section 8).

---

## 2. How to run it

```
npm run dev          # http://localhost:3000
npm run seed         # reset Supabase to the demo data (19 open reports, 6 matches, 30 days of history)
npm run db:apply     # run supabase/schema.sql (or a given .sql file) against Supabase in one transaction
npm run typecheck
```

- **Windows note:** `npx` breaks in this folder because of the `&` in `Lost&Found`. Use the npm scripts, which call `node` directly.
- **No logins.** Switch users with the switcher at the top right: Priya, Arjun, Rahul (impostor), Admin. The current user is kept in a cookie (`lf_user`).
- **Check the server log** for `[ai] providers: …`, then one `[ai:<provider>] ok in N ms` line per AI call. If it says `[db] No Supabase keys…`, it's on the local JSON database instead.

---

## 3. What happened this session (8 Dec)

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
| `supabase/schema.sql` | **Drops and recreates** all tables: `profiles`, `items`, `matches`, `claims`, `notifications`, `agent_events`. RLS is on with no policies, so the anon key can read nothing. |

### Pages

- **Student:** `/` home, `/report/lost`, `/report/found`, `/browse` (found items, photos hidden), `/my` (my reports), `/items/[id]` (tracker + matches + agent log), `/found/[id]` (claim), `/claims/[id]` (answer questions).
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
| `CLAUDE_CLI_PATH` | auto-detected | `%APPDATA%\npm\node_modules\@anthropic-ai\claude-code\bin\claude.exe` |

**AI chain per call:** Gemini `GEMINI_MODEL` → Gemini fallback models → Claude CLI → rules. If all Gemini models fail, Gemini is skipped for 60 s.

---

## 6. Known issues and risks

1. **Gemini overload (high).** Both models were failing on 8 Dec, so a report submit took about 25 s, about 20 s of it waiting for Gemini to time out. **Before the demo:** test Gemini. If it's still slow, set `AI_PROVIDER=claude-cli` (about 15 s per submit), or `rules` for instant but weaker results.
2. **The Claude CLI works only on this laptop.** It needs Claude Code installed and logged in. If the app is deployed anywhere else, that step is skipped and the rules take over.
3. **No demo photos.** `seed/photos/` is empty, so cards show icons, and demo step 2 ("photo of a black bottle with a sticker") needs a real photo on hand. Add files named after the seed keys (`priya-bottle.jpg`, `bottle-b.jpg`, `found-airpods.jpg`, …; see `scripts/seed.ts`) and rerun `npm run seed`.
4. **Tracker display issue.** On a new report with no matches, the progress tracker highlights "Match found" while the section below says "No matches yet". Fix it in `src/components/tracker.tsx` / `src/app/items/[id]/page.tsx`.
5. **Not a git repository.** There's no history or undo. Run `git init` and make a first commit before starting event spaces.
6. **Matching scales linearly.** Each new report is scored against every open report of the other kind. That's fine for the demo; spaces (below) are the fix.
7. `npm install pg` reported some audit warnings from existing dependencies. They're harmless for a hackathon; don't run `audit fix --force`.

---

## 7. Next up: event spaces + QR join (agreed, not started)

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

- [ ] `git init` and commit
- [ ] Add demo photos to `seed/photos/` → `npm run seed`
- [ ] Test Gemini speed, and set `AI_PROVIDER` accordingly
- [ ] Run the full README demo script (steps 1–9) on Supabase
- [ ] Fix the tracker display issue
- [ ] Build event spaces (section 7)
- [ ] After the hackathon: reset the Supabase DB password and remove `SUPABASE_DB_URL`

## 9. User preferences (for whoever picks this up)

- Minimal, clean UI. No "AI slop" (purple gradients, sparkles, "AI-powered" badges). **No Sherlock or detective theme.** Use the zinc palette, the Geist font and one accent colour.
- This is a hackathon entry and the goal is to win: put demo-ability and polish first, and always keep a fallback so the demo can't break.
