# Campus Lost & Found

AI-assisted lost-and-found for campus. Three agents (Intake, Matching and Verification) take a report from photo to verified handover. Every match comes with evidence for and against it.

**Similar is not same.** Two black bottles can look identical. The matching engine looks for proof that two reports describe the same physical object, and it rules out look-alikes when the evidence conflicts.

---

## Setup (about 10 minutes)

1. **Supabase:** create a project at supabase.com. Either open **SQL Editor**, paste [`supabase/schema.sql`](supabase/schema.sql) and click **Run**, or put the Session pooler connection string in `.env.local` as `SUPABASE_DB_URL` and run `npm run db:apply`.
   This creates all the tables and the `item-photos` storage bucket.
   **Already set up before event spaces?** Don't rerun `schema.sql` (it drops everything). Run `npm run db:apply -- supabase/migrations/001_spaces.sql` instead.
2. **Keys:** fill in `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`: Supabase → Project Settings → API
   - `GEMINI_API_KEY`: aistudio.google.com → Get API key
   - `GEMINI_MODEL`: defaults to `gemini-3.8-flash`. Change it if your key uses a different model.
3. **Seed and run:**
   ```
   npm run seed
   npm run dev
   ```
   Open http://localhost:3000.

**Optional photos:** put files in `seed/photos/` named after the seed keys in `scripts/seed.ts` (`priya-bottle.jpg`, `bottle-b.jpg`, `found-airpods.jpg` and so on), then run `npm run seed` again.

`npm run seed -- --dry` prints the Matching Agent's decisions for the seed data without touching the database.

**AI provider** (`src/lib/ai.ts`), first available wins:
1. **Gemini**, when `GEMINI_API_KEY` is set. Tries `GEMINI_MODEL`, then `GEMINI_FALLBACK_MODELS` (default `gemini-3.5-flash`), with a 15 s limit per call. If both fail, Gemini is skipped for 60 s.
2. **Claude via the local Claude Code CLI** (`claude -p`), using your existing Claude Code login, with no API key. Photos are passed through a temp folder. Each call takes about 4–7 s. This is for local testing only, not deployment. `CLAUDE_MODEL` defaults to `haiku`.
3. **Rules**: if no model is reachable, every agent falls back to its rule-based version, so the app keeps working.

Force one with `AI_PROVIDER=gemini | claude-cli | rules`. The dev server logs `[ai] providers: …` on the first AI call, then one `[ai:…]` line per call.

**No Supabase keys?** The app uses a local JSON database (`.data/db.json`, photos in `public/uploads/`). `npm run seed` resets it.

---

## Demo script (about 4 minutes)

Use the **user switcher** in the top-right corner to change roles.

| # | As | Do | Point out |
|---|---|---|---|
| 1 | **Priya** | Open *My reports* → her black Milton bottle (lost 3 h ago at the Library, green leaf sticker) | Open the *1 similar-looking item ruled out* panel: **found 19 h BEFORE she lost hers**. Looking alike isn't enough. |
| 2 | **Arjun** | *I found something* → photo of a black bottle with a sticker → Central Library → Continue | The Intake Agent reads the photo. The sticker goes into **hidden identifying details**, not the public listing. |
| 3 | **Arjun** | Turn it in | Pipeline: Intake → Matching → Verification → Notifications, all automatic |
| 4 | **Priya** | Bell → *Strong match* | Score breakdown per signal, "what matches" and "still to confirm" lists, and the note: *the score ranks candidates, it doesn't prove ownership* |
| 5 | **Rahul** (impostor) | *Found on campus* → the bottle (photo hidden) → *This is mine* | Questions are generated from hidden details only. He guesses "blue sticker". |
| 6 | **Priya** | *Verify it's mine* → answers "green leaf sticker near the bottom", "dent on the lid" | |
| 7 | **Admin** | *Review*: Rahul's claim is **escalated** (answers conflict), Priya's has an **approve** recommendation | Claimant's answers next to the hidden facts. The AI recommends, the administrator decides. |
| 8 | **Admin** | Approve Priya → *Record handover* | The item is marked recovered **only after the physical handover**. Everything appears in *Agent activity* as an audit log. |
| 9 | **Admin** | *Overview* | Recovery rate, most-lost categories and hotspots |

| 10 | **Neha** (organiser) | *Events* → *HackFest 2026* → *Full screen* QR | One event, its own lost & found, run by its help desk. |
| 11 | **A phone** | Scan the QR → *Join* → *Found here* | The phone sees **only HackFest's items**. Reports default to the event and go to Neha. Matching checks the event first, then campus reports from around the event's time at a lower weight. Separate events never see each other, which is how this scales. |

**Event QR on a phone:** the phone must be on the same Wi-Fi as the laptop. On localhost the QR code uses the laptop's Wi-Fi address automatically; set `PUBLIC_URL` in `.env.local` to override it. Windows may ask to allow Node through the firewall the first time.

**Backup:** if the live upload fails, run `npm run seed -- --with-bottle` to pre-insert Arjun's bottle, then continue from step 4.

---

## How it works

```
report ─► Intake Agent ─────► Matching Agent ─────────► notify owner / admin
          photo + text →      stage 1: rule-based scoring of every open report
          profile with        stage 2: Gemini compares photos + records for the top 3
          public + hidden     → strong / possible / weak / ruled out, plus evidence
          details
claim  ─► Verification Agent ─► claimant answers ─► Verification Agent grades
          questions from hidden facts only          → approve / review / escalate
       ─► administrator decides ─► collection instructions ─► handover recorded ─► recovered
```

| File | Responsibility |
|---|---|
| `src/lib/agents/intake.ts` | Gemini vision → validated `ItemProfile` (zod). Splits public and hidden details. Suggests missing info. |
| `src/lib/spaces.ts`, `space-rules.ts` | Event spaces: current space (cookie `lf_space`), membership, QR join codes and the matching scope (own space plus the parent campus or child events at 0.9 weight, time-filtered). |
| `src/lib/scoring.ts` | Transparent scoring: category, colour, brand, text, unique marks, time, location, minus conflict penalties. **No LLM involved.** |
| `src/lib/agents/matching.ts` | Two-stage matching. The LLM's visual similarity is one weighted signal, never the decision. |
| `src/lib/agents/verification.ts` | Questions built only from recorded hidden facts. Grades answers and recommends; never approves on its own. |
| `src/lib/orchestrator.ts` | Connects the agents into one workflow. Logs every decision to `agent_events`. |

**Rules that keep it honest**
- "Strong" requires at least one confirmed unique mark. "Found before it was lost" and a different category are hard conflicts.
- A mark the finder didn't record is treated as *to confirm*, not as a contradiction. It becomes a verification question.
- Gemini returns JSON checked against a schema. Invalid output falls back to rules.

**Privacy**
- Found-item photos are blurred in public views. Hidden details are stripped before reaching any non-admin page.
- Row Level Security is on with no policies, so the public anon key can read nothing. All access goes through server code.
- Wallets, ID cards, electronics and keys are flagged as sensitive.

**After the hackathon:** Supabase Auth with campus email, CLIP/pgvector image embeddings, email via Resend, and retention policies for photos.
