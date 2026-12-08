# Performance audit (Agent E)

Complaint: "It is taking way too long for the pages to load."

## Measurements (before)

All measured on the dev laptop (Windows, India), branch base `6cad118`.

| What | Result |
|---|---|
| **Dev server, webpack** (`next dev`), first hit per route (compile) | `/` **23.1 s**, `/browse` 10.8 s, `/items/[id]` 7.7 s, `/report/lost` 7.7 s, `/admin/matches/[id]` 6.9 s, others 2.5–6.3 s. Warm: 0.3–1.0 s (admin items 2.8 s) |
| **Dev server, Turbopack** (`next dev --turbopack`) | `/` 16.5 s, `/browse` 3.3 s, `/items/[id]` 6.4 s, `/report/lost` 4.5 s, others 1.9–5.8 s. Sum of 10 cold routes: **49 s vs 77 s** |
| **Production** (`next build && next start`), local JSON DB | every route **30–65 ms** median (admin items 130 ms). Client JS is only 102–115 kB per route. |
| Prod + simulated Supabase RTT (`LOCALDB_LATENCY_MS=280`) | every route **~600–650 ms** = 2 sequential DB round trips; 6–11 queries per page |
| **Supabase** (read-only selects from here) | Project is in **ap-southeast-2 (Sydney)** (pooler host `aws-0-ap-southeast-2`). One query ≈ **280 ms** (TLS 265 ms on a new connection). Payload barely matters: `items select *` 54 KB = 316 ms vs 134 B = 311 ms. 5 sequential = 1.4 s; 5 parallel = 0.8 s |
| Vercel | No `vercel.json` → functions run in the default **iad1 (Washington)**, ~200 ms from Sydney per query. `sharelost.vercel.app` currently returns 404 (edge `bom1`). |
| Report step 1 (AI) | ~25 s when Gemini 503s/times out: 15 s × 2 models, then Claude CLI ~5 s |
| Local JSON DB | re-read + re-parsed the file on every query: 1.2 ms/query (grows with file size) |

**Conclusion:** the "2–13 s pages" are dev-mode compilation, not the app. In production the app renders in <100 ms; what costs time there is the **number of sequential Supabase round trips** (≈200–280 ms each) and the function region, plus the AI wait in reporting.

## Fixes made (Agent E files)

| # | Impact | Change | After |
|---|---|---|---|
| 1 | High (deploy) | `vercel.json`: `"regions": ["syd1"]`, next to the Sydney DB | per-query RTT ~200 ms → ~2–5 ms on Vercel (est.) |
| 2 | High (report) | `ai.ts`: per-model cool-down (60 s) on 429/5xx/timeout/network; Gemini timeout 15 s → 9 s; `thinkingLevel: LOW` (auto-retry without it if a model rejects it); **hedging**: Claude CLI starts when Gemini fails or after 4 s, first valid answer wins, loser is cancelled (CLI process killed); overall deadline (intake 20 s, matching 30 s) → rules. CLI timeout 90 → 45 s, max 3 parallel CLIs. zod validation, rules fallback and the public API (`askJson`, `imageFromUrl`, `imageFromFile`) are unchanged (askJson gained an optional 4th `opts` arg). | Measured with a real 503 from gemini-3.8-flash: **7.3 s** (was ~25 s); next call skips the dead model. |
| 3 | High (report + all pages with photos) | `supabase.ts` `shrinkPhoto`: photos resized to 1280 px JPEG q80 with sharp (ships with Next; dynamic import, falls back to original) before upload **and** before sending to the model (memoised per File so it runs once). Storage `cacheControl` 1 year. `imageFromUrl` also shrinks older big photos and caches images for 5 min (matching fetches the new photo up to 3×). | 3–6 MB phone photo → ~150 KB |
| 4 | Medium (matching) | `matching.ts`: the 3 stage-2 vision comparisons run in parallel. Signature + space scoping unchanged. | 3 × t → 1 × t |
| 5 | High (dev) | `package.json`: `dev` uses `--turbopack` (`dev:webpack` kept), new `demo` = build + start. **Demo on `npm run demo`, not `npm run dev`.** | cold compile 77 s → 49 s total; prod 30–65 ms |
| 6 | Medium (perceived) | `src/app/loading.tsx` + `components/skeletons.tsx`: instant zinc skeleton. Also lets `<Link>` prefetch the shell of dynamic routes, so clicks paint immediately. | |
| 7 | Medium (navigation) | `next.config.ts`: `experimental.staleTimes.dynamic = 30` (revisiting a tab within 30 s is instant; server actions with revalidatePath/redirect and `router.refresh()` still clear it — set 0 to disable), image formats avif/webp + long TTL, `optimizePackageImports` for lucide-react/recharts (already Next defaults), `poweredByHeader: false`. | |
| 8 | Low–medium | `queries.ts`: every query wrapped in React `cache()` (de-duped per render; args are primitives). New narrow helpers: `notificationsFor(userId, limit)` (only the bell's columns) and `countRows(table, eqFilters)` (`count: "exact", head: true`). Full-row selects kept where the type promises a full row (payload size measured as irrelevant). | |
| 9 | Low (local) | `localdb.ts`: in-memory cache invalidated by file mtime/size or our own writes (1.2 → 0.4 ms/query; 0.9 → 0.1 for small tables); added `select(cols, {count, head})`, `.or()` (incl. `and(...)`), `.ilike/.like/.gt/.gte/.lt/.lte/.is/.match/.range`, `nullsFirst`, joins with column lists (`alias:table!fk(a,b)`); defaults for 002 columns/tables. Debug knobs `LOCALDB_TRACE=1`, `LOCALDB_LATENCY_MS=280` (simulate Supabase). Fixes a latent crash: `/admin/items?q=` used `.or()` which the local DB lacked. | |
| 10 | Low now, matters at scale | `supabase/migrations/003_perf.sql` (**not applied**): indexes for notifications (user, created_at desc; unread partial), matches (lost/found + state + status), claims (found+status, claimant+created_at, match_id), agent_events (item/claim + created_at, match), items (space+created_at, reporter+created_at), spaces (created_by, parent_id), and 002 tables (profiles.space_id, device_sessions.profile_id, messages.sender_id) guarded by `DO` checks. Also speeds the cascading space delete. | |

## Requests for other owners (ranked)

1. **C — `src/lib/orchestrator.ts`**: `submitReport` must `after(() => matchAndNotify(item))` (from `next/server`) and return right after the insert; also do `logEvent` inside `after()` or in parallel with nothing awaited after the insert. In `matchAndNotify`, the per-outcome loop does upsert → logEvent → update → notify ×2 sequentially (~5 round trips per match): run outcomes with `Promise.all`, and insert all agent_events/notifications in one `insert([...])` each.
2. **D — `src/app/actions/reports.ts` (analyzeReport)**: don't wait for the upload before intake: `const upload = photo ? uploadPhoto(photo) : null; const image = photo ? await imageFromFile(photo) : null; const [{profile, source}, imageUrl] = await Promise.all([runIntake(...), upload?.catch(() => null)])`. Both share one resize (memoised).
3. **A — `src/lib/session.ts`**: `cache()` every lookup (`currentUser`, `currentAdmin`, `currentAccount`) and resolve device → account in **one** query: `db.from("device_sessions").select("profile:profiles!device_sessions_profile_id_fkey(*)").eq("token_hash", h)` and pick by `lf_space` in memory, instead of device_sessions → profiles → spaces in sequence. Don't `update last_seen_at` on every request (at most once a day, and inside `after()`).
4. **D — `src/components/header.tsx`**: today it runs `mySpaces` + `currentSpace` (which calls `mySpaces` again → 4 queries) then notifications **sequentially** after them = 2 round trips on every page, blocking the whole HTML. Use `currentAccount()` (cached) for the nav, and move the bell into its own async component wrapped in `<Suspense fallback={<BellIcon/>}>` using `notificationsFor(user.id)` from `queries.ts`. The rest of the header then needs no DB call.
5. **D — `src/components/ui.tsx` `ItemPhoto`** (and item cards): use `next/image` with `sizes` (config already allows `*.supabase.co`, now avif/webp) or at least `loading="lazy" decoding="async"`. Old photos are full-size phone pictures.
6. **D — `src/components/report-form.tsx`**: downscale on the client before upload (canvas → 1280 px JPEG) to cut upload time on mobile data; the server now shrinks too, but the bytes still cross the network.
7. **B — `src/app/admin/page.tsx`**: dashboard counts with `countRows("profiles", { space_id })`, `countRows("items", { space_id, kind: "lost" })` etc. from `queries.ts` (head counts, no rows), all in one `Promise.all` across spaces. Never load all items to count them.
8. **B — `src/lib/spaces.ts`**: wrap `allSpaces`, `getSpace`, `matchScope`, `currentSpace` in `cache()`; `currentSpace` should not call `mySpaces` (which also calls `allSpaces`) again.
9. **D — `/items/[id]` "Checking for matches…"**: poll with `router.refresh()` every 3 s (not a full reload), and only query `agent_events` with `.eq("item_id", id).eq("agent","matching").limit(1)`.
10. **All pages**: start independent queries together (`Promise.all`) rather than `await` one after another; each sequential await costs ~200–280 ms against Supabase.
11. **Coordinator**: apply `003_perf.sql` after 002; deploy with `vercel.json` (syd1). If the Vercel plan or team region can't be syd1, the next best is moving the Supabase project closer to the users (Mumbai, ap-south-1) and setting `bom1`.
