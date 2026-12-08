# Audit round: the 7 judging criteria

The hackathon's AI judge scores the repository on seven criteria. Each audit agent owns one area, audits it against
**all seven**, fixes what it finds, adds tests, and writes `docs/audit/<area>.md`. The coordinator combines these into `docs/AUDIT.md`.

| # | Criterion | What the judge looks for | What that means here |
|---|---|---|---|
| 1 | **Code quality** | Clean, readable, well structured | No dead code, duplicates, leftover legacy/compat shims, unused exports or imports, or stale comments that mention agents or old flows. Small focused functions, clear names, one way to do each thing. Shared helpers instead of copy-paste. |
| 2 | **Security** | Safe secrets, validated inputs | Every server action and route validates its input (zod or strict checks: length, type, enum) and checks authorisation (requireUser / requireAdmin plus ownership). No secrets or private fields reach the client. No user input in raw HTML. Safe redirects (no open redirect). Rate limits where needed. Errors don't leak internals. |
| 3 | **Efficiency** | No redundant work or bloat | No duplicate DB calls per request (use `cache()`), parallel independent queries, narrow `select` columns, no N+1 loops, no client components where server ones do, no heavy client JS, no polling faster than needed. |
| 4 | **Testing** | Unit or integration tests | Add unit tests in `tests/unit/<your-file>.test.ts` (Node test runner via `npm test`; look at the existing tests for style: `node:test` + `node:assert/strict`, importing from `../../src/...`). Test the pure logic in your area. Don't import modules with `"server-only"` or `next/headers`; extract pure functions if needed. |
| 5 | **Accessibility** | Semantic HTML, ARIA, contrast | Landmarks (`header`, `main`, `nav`), one `h1` per page, labels on every input, `aria-label` on icon buttons, `aria-live` for status changes, visible focus, 44 px targets, 4.5:1 contrast (lime #C6F432 only behind ink text, never as text on white), no information by colour alone, sensible alt text. |
| 6 | **Alignment** | Solves the problem statement | Lost & found: report lost/found, AI matching, privacy-preserving verification, return. Copy should be clear; flows shouldn't dead-end. |
| 7 | **Google services** | Effective use of Google services | Gemini is the primary AI (`src/lib/ai.ts`, owned by P). Fonts via `next/font/google`. Note any further sensible Google use in your report, but don't add new services without asking. |

**Design D (tactile brutalist)** is the chosen look. Spec: Space Grotesk, plus JetBrains Mono for small labels; ground #F4F4F0, ink #0A0A0A, lime #C6F432; 2px ink borders, square corners, `5px 5px 0` hard shadows. Use the primitives in `src/components/ui.tsx` and the `press`, `meta` and `display` utilities in `globals.css`. Restyle **your** pages so none still use the old zinc look, rounded pills or soft colours.

## Ownership (exclusive)

| Agent | Area | Owns |
|---|---|---|
| **S** | Auth & security | `src/lib/auth/**`, `src/lib/session.ts`, `src/lib/users.ts`, `src/app/actions/auth.ts`, `src/app/auth/**`, `src/app/join/**`, `src/lib/origin.ts`, `supabase/schema.sql`, `supabase/migrations/004_*.sql` (new), `src/middleware.ts` (new, optional, for security headers only), `tests/unit/auth*.test.ts` |
| **M** | Admin & spaces | `src/app/admin/**`, `src/components/admin/**`, `src/app/actions/spaces.ts`, `src/lib/spaces.ts`, `src/lib/space-rules.ts`, `tests/unit/spaces*.test.ts` |
| **V** | Verification, claims, chat | `src/lib/orchestrator.ts`, `src/lib/agents/verification.ts`, `src/lib/claims.ts`, `src/app/actions/claims.ts`, `src/app/actions/chat.ts`, `src/app/claims/**`, `src/app/matches/**`, `src/components/claim-form.tsx`, `src/components/chat/**`, `tests/unit/verification*.test.ts` |
| **U** | Attendee UI & shared UI | `src/app/page.tsx`, `src/app/layout.tsx`, `src/app/globals.css`, `src/app/report/**`, `src/app/items/**`, `src/app/my/**`, `src/app/actions/reports.ts`, `src/app/actions/notifications.ts`, `src/components/header*.tsx`, `src/components/item-card.tsx`, `src/components/report-form.tsx`, `src/components/tracker.tsx`, `src/components/ui.tsx`, `src/components/activity.tsx`, `src/lib/format.ts`, `src/app/not-found.tsx` / `error.tsx` (new), `tests/unit/ui*.test.ts` |
| **P** | AI & data (`docs/perf-audit.md` has the earlier measurements; build on it) | `src/lib/ai.ts`, `src/lib/agents/intake.ts`, `src/lib/agents/matching.ts`, `src/lib/scoring.ts`, `src/lib/queries.ts`, `src/lib/supabase.ts`, `src/lib/localdb.ts`, `next.config.ts`, `package.json`, `tsconfig.json`, `vercel.json`, `src/app/loading.tsx`, `src/components/skeletons.tsx`, `supabase/migrations/003_perf.sql`, `.env.example`, `tests/unit/localdb.test.ts`, `tests/unit/scoring.test.ts`, `tests/unit/ai*.test.ts` |
| **Coordinator** | everything else | `src/lib/types.ts`, `src/lib/campus.ts`, `scripts/**`, `public/**`, `README.md`, `HANDOVER.md`, `docs/**` (except your own `docs/audit/<area>.md`), the existing `tests/unit/*.test.ts`, `tests/TEST_CASES.md` |

You may import anything. If a fix belongs in someone else's file, write it under **"Requests for other owners"** in your report: file, change and reason.
If you remove an export, first grep the whole `src/` and `scripts/` to make sure no other owner's file still uses it. If one does, keep it and list it.

## Rules

1. **First, in your worktree:** `git merge --ff-only main` (your branch may start from an old commit). Then read this file and PLAN.md.
2. node_modules (PowerShell, from the worktree root): `New-Item -ItemType Junction -Path node_modules -Target 'C:\Users\Sai Rithika Gampa\Desktop\Projects\Lost&Found\node_modules'`. Never `npm install`, never `npx` (the path contains `&`).
3. No `.env.local`: you test against the local JSON DB. Don't touch Supabase. `npm run seed` writes the local DB when there are no keys, so it's safe. Seeded accounts share the password in `scripts/seed.ts` (`src/lib/demo.ts`); they are public demo credentials.
4. `npm run typecheck` and `npm test` must pass. Optionally `npm run dev -- -p <port>` (S 3201, M 3202, V 3203, U 3204, P 3205) and curl. No browser.
5. Keep behaviour the same unless it's a bug or a criterion issue. Product decisions are in PLAN.md.
6. Commit on your branch with clear messages, each ending `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push.
7. `docs/audit/<area>.md` (`auth.md`, `admin.md`, `verification.md`, `ui.md`, `ai-data.md`): per criterion, findings → fix made (or why not), with file:line. Then "Requests for other owners". Keep it factual: no claims you didn't verify.
8. Final message: a summary of fixes per criterion, tests added (count), anything left, and the requests.

## Demo accounts (user request: the AI judge must be able to sign in without creating anything)

`src/lib/demo.ts` (coordinator) exports `DEMO_PASSWORD`, `DEMO_ADMIN` and `DEMO_ATTENDEES`. The seed creates exactly these accounts, and they are public on purpose.
- **S:** on `/auth/admin` and `/join/<CODE>`, show a clear "Demo account" box with the credentials (as text, so a crawler or AI reads them) and a
  **"Use demo account"** button that fills in the form (or signs in directly). On `/join/<CODE>`, only list the demo attendees for that code.
- **U:** on the signed-out landing `/`, add a short "Try the demo" section: links to `/join/CAMPUS` and `/auth/admin` and the credentials as text.
