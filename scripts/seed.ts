/**
 * Seeds demo data. Run:  npm run seed
 *   --with-bottle   also adds "Bottle A" (the matching found bottle) instead of reporting it live
 *
 * Photos: drop files named <key>.jpg|jpeg|png|webp into seed/photos/ (e.g. priya-bottle.jpg,
 * bottle-b.jpg) and re-run; they're uploaded to Supabase Storage automatically.
 *
 * Attributes are pre-written here (what the Intake Agent would extract), so seeding needs no
 * Gemini calls and the demo data is identical every time.
 */
import { config } from "dotenv";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { localDb } from "../src/lib/localdb";
import { scorePair, stateFor, worthStoring } from "../src/lib/scoring";
import { hashPassword } from "../src/lib/auth/password";
import { CAMPUS_SPACE, SENSITIVE_CATEGORIES, type Item, type Space } from "../src/lib/types";
import { CROSS_SPACE_WEIGHT, crossSpaceOk } from "../src/lib/space-rules";

config({ path: ".env.local" });
const DRY = process.argv.includes("--dry");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!DRY && (!url || !key)) console.log("No Supabase keys: seeding the local JSON database (.data/db.json).");
const db: SupabaseClient = url && key ? createClient(url, key, { auth: { persistSession: false } }) : (localDb as unknown as SupabaseClient);
const WITH_BOTTLE = process.argv.includes("--with-bottle");

const H = 36e5;
const ago = (hours: number) => new Date(Date.now() - hours * H).toISOString();

type Seed = {
  key: string;
  kind: "lost" | "found";
  by: string;
  title: string;
  category: string;
  color?: string;
  brand?: string;
  material?: string;
  pub?: string[];
  priv?: string[];
  desc: string;
  loc: string;
  hoursAgo: number;
  custody?: string;
  space?: string;
};

// ---------------------------------------------------------------------------
// Live demo story
//  • Priya's black bottle (lost 3 h ago, library) has a GREEN LEAF STICKER.
//  • Bottle B: a look-alike turned in 22 h ago at the canteen, BEFORE Priya lost hers → ruled out.
//  • Bottle A: reported live by Arjun during the demo (photo of a bottle with a sticker) → strong match.
//  • Rahul (impostor) claims Bottle A from the listing and fails the sticker question.
// ---------------------------------------------------------------------------
const OPEN: Seed[] = [
  // ----- lost -----
  { key: "priya-bottle", kind: "lost", by: "u_priya", title: "Black steel water bottle", category: "Bottles", color: "Black", brand: "Milton", material: "Stainless steel",
    pub: ["Matte finish", "1 litre"], priv: ["Green leaf sticker near the base", "Small dent on the lid"],
    desc: "Black Milton stainless steel water bottle with a matte finish. Left it on a reading table.", loc: "library", hoursAgo: 3 },
  { key: "arjun-airpods", kind: "lost", by: "u_arjun", title: "White AirPods Pro case", category: "Electronics", color: "White", brand: "Apple", material: "Plastic",
    priv: ["Blue silicone cover with a carabiner clip", "Initials AM written inside the lid"],
    desc: "AirPods Pro in a blue silicone cover, lost around lunch.", loc: "canteen", hoursAgo: 26 },
  { key: "sneha-hoodie", kind: "lost", by: "u_sneha", title: "Grey hoodie", category: "Clothing", color: "Grey", brand: "Nike", material: "Cotton",
    pub: ["Size M", "Front pocket"], priv: ["White paint stain on the left sleeve", "Name Sneha on the inner tag"],
    desc: "Grey Nike hoodie left on the bleachers after practice.", loc: "sports", hoursAgo: 30 },
  { key: "karan-calc", kind: "lost", by: "u_karan", title: "Scientific calculator", category: "Electronics", color: "Black", brand: "Casio",
    pub: ["fx-991ES Plus"], priv: ["Name KARAN scratched on the back", "Battery cover missing"],
    desc: "Casio fx-991ES calculator, left in the electronics lab.", loc: "labs", hoursAgo: 20 },
  { key: "meera-wallet", kind: "lost", by: "u_meera", title: "Brown leather wallet", category: "Wallets", color: "Brown", material: "Leather",
    priv: ["Metro card inside", "Photo of a beagle in the front pocket"],
    desc: "Small brown bifold wallet.", loc: "canteen", hoursAgo: 8 },
  { key: "vikram-umbrella", kind: "lost", by: "u_vikram", title: "Blue umbrella", category: "Accessories", color: "Blue",
    pub: ["Foldable"], priv: ["Broken spoke on one side", "Wooden curved handle"],
    desc: "Navy blue foldable umbrella.", loc: "block-b", hoursAgo: 52 },
  { key: "meera-keys", kind: "lost", by: "u_meera", title: "House keys on a ring", category: "Keys", color: "Silver",
    priv: ["Three keys on one ring", "Small Eiffel Tower keychain"],
    desc: "Three silver keys on a ring with a keychain.", loc: "hostel", hoursAgo: 70 },
  { key: "sneha-earphones", kind: "lost", by: "u_sneha", title: "Black wireless earphones", category: "Electronics", color: "Black", brand: "JBL",
    priv: ["Scratch on the left earbud"], desc: "JBL wireless earbuds in a black case.", loc: "library", hoursAgo: 100 },

  // ----- found -----
  { key: "bottle-b", kind: "found", by: "u_vikram", title: "Black steel water bottle", category: "Bottles", color: "Black", material: "Steel",
    pub: ["Matte finish"], priv: ["Initials K.R. written on the cap in marker"],
    desc: "Black steel water bottle with a matte finish, left on a canteen table.", loc: "canteen", hoursAgo: 22, custody: "Security Desk, Main Gate" },
  { key: "found-airpods", kind: "found", by: "u_sneha", title: "White AirPods case", category: "Electronics", color: "White", brand: "Apple",
    pub: ["Earbuds inside"], priv: ["Blue silicone cover with a carabiner clip", "Letters AM inside the lid"],
    desc: "AirPods case in a blue cover, found near the library entrance.", loc: "library", hoursAgo: 24, custody: "Library Front Desk" },
  { key: "found-hoodie", kind: "found", by: "u_karan", title: "Grey hooded sweatshirt", category: "Clothing", color: "Grey", brand: "Nike",
    pub: ["Size M"], priv: ["White paint stain on the left sleeve"],
    desc: "Grey Nike hoodie found on the bleachers.", loc: "sports", hoursAgo: 28, custody: "Security Desk, Main Gate" },
  { key: "found-calc", kind: "found", by: "u_arjun", title: "Scientific calculator", category: "Electronics", color: "Black", brand: "Casio",
    priv: ["Name scratched on the back, partly worn off"], desc: "Casio calculator left on a lab bench.", loc: "labs", hoursAgo: 18, custody: "Lost & Found Office, Admin Block" },
  { key: "found-umbrella", kind: "found", by: "u_priya", title: "Blue umbrella", category: "Accessories", color: "Blue",
    pub: ["Foldable"], priv: ["Black plastic handle"], desc: "Blue folding umbrella by the classroom door.", loc: "block-b", hoursAgo: 47, custody: "Security Desk, Main Gate" },
  { key: "found-keys", kind: "found", by: "u_rahul", title: "Key ring with three keys", category: "Keys", color: "Silver",
    priv: ["Small Eiffel Tower keychain"], desc: "Three keys on a ring, found near the hostel gate.", loc: "hostel", hoursAgo: 62, custody: "Security Desk, Main Gate" },
  { key: "found-backpack", kind: "found", by: "u_meera", title: "Red backpack", category: "Bags", color: "Red", brand: "Skybags",
    pub: ["Two compartments"], priv: ["Library card in the front pocket"], desc: "Red Skybags backpack left in a classroom.", loc: "block-a", hoursAgo: 10, custody: "Lost & Found Office, Admin Block" },
  { key: "found-phone", kind: "found", by: "u_arjun", title: "Black smartphone", category: "Electronics", color: "Black", brand: "Samsung",
    priv: ["Cracked screen protector, top-right corner", "Mountain lake lock-screen wallpaper"], desc: "Samsung phone found in the parking lot.", loc: "parking", hoursAgo: 6, custody: "Lost & Found Office, Admin Block" },
  { key: "found-glasses", kind: "found", by: "u_karan", title: "Spectacles in a black case", category: "Accessories", color: "Black",
    priv: ["Case has a Lenskart logo", "Thin gold frames"], desc: "Glasses in a hard case, left on an auditorium seat.", loc: "auditorium", hoursAgo: 30, custody: "Security Desk, Main Gate" },
  { key: "found-notebook", kind: "found", by: "u_vikram", title: "Blue spiral notebook", category: "Books & Stationery", color: "Blue", brand: "Classmate",
    priv: ["Name Riya on the first page", "Organic chemistry notes"], desc: "Blue notebook on a library table.", loc: "library", hoursAgo: 4, custody: "Library Front Desk" },
  { key: "found-wallet", kind: "found", by: "u_sneha", title: "Black wallet", category: "Wallets", color: "Black", material: "Faux leather",
    priv: ["Gym membership card inside"], desc: "Black wallet found at the admin block entrance.", loc: "admin", hoursAgo: 12, custody: "Lost & Found Office, Admin Block" },
];

// ---------------------------------------------------------------------------
// Event space: HackFest in the Auditorium, running now. Neha organises it.
// Attendees join by scanning the QR code (code HACK26) on Neha's event page.
// ---------------------------------------------------------------------------
const HACKFEST = "hackfest-26";

// ---------------------------------------------------------------------------
// Accounts. Attendees belong to one space (name + password); the admin signs in with email + password.
// Every seeded account uses DEMO_PASSWORD. Change it here, never put real passwords in this file.
// ---------------------------------------------------------------------------
const DEMO_PASSWORD = process.env.SEED_PASSWORD || "demo1234";
const ADMIN = { id: "u_admin", name: "Campus Admin", role: "admin", email: "admin@sharelost.test", space_id: null, department: null };
const CAMPUS_PEOPLE: [string, string][] = [
  ["u_priya", "Priya"], ["u_arjun", "Arjun"], ["u_rahul", "Rahul"], ["u_sneha", "Sneha"],
  ["u_karan", "Karan"], ["u_meera", "Meera"], ["u_vikram", "Vikram"],
];
const HACKFEST_PEOPLE: [string, string][] = [["hf_karan", "Karan"], ["hf_meera", "Meera"], ["hf_vikram", "Vikram"], ["hf_sneha", "Sneha"]];
const CAMPUS_IDS = CAMPUS_PEOPLE.map(([id]) => id);
const SPACES: Partial<Space>[] = [
  { id: CAMPUS_SPACE, name: "Main Campus", kind: "campus", venue: "admin", custody: "Lost & Found Office, Admin Block", join_code: "CAMPUS", created_by: ADMIN.id },
  {
    id: HACKFEST, name: "HackFest 2026", kind: "event", parent_id: CAMPUS_SPACE, venue: "auditorium",
    custody: "HackFest help desk, Auditorium foyer", starts_at: ago(8), ends_at: ago(-16), join_code: "HACK26", created_by: ADMIN.id,
  },
];
const DESK = "HackFest help desk, Auditorium foyer";
const EVENT: Seed[] = [
  { key: "hf-charger", kind: "lost", by: "hf_karan", title: "Laptop charger", category: "Electronics", color: "Black", brand: "Dell",
    pub: ["65 W", "USB-C"], priv: ["Masking tape label with the letters KR on the brick"],
    desc: "Black Dell 65 W USB-C laptop charger, left at my team's table.", loc: "auditorium", hoursAgo: 4, space: HACKFEST },
  { key: "hf-found-charger", kind: "found", by: "hf_meera", title: "Black laptop charger", category: "Electronics", color: "Black", brand: "Dell",
    pub: ["USB-C"], priv: ["Tape label on the brick, letters KR"],
    desc: "Dell USB-C charger left plugged in under a table.", loc: "auditorium", hoursAgo: 2, custody: DESK, space: HACKFEST },
  { key: "hf-lanyard", kind: "found", by: "hf_vikram", title: "Lanyard with ID card", category: "ID & Cards", color: "Red",
    pub: ["HackFest lanyard"], priv: ["ID card belongs to a 2nd-year ECE student", "Hostel room key clipped to it"],
    desc: "Red HackFest lanyard with a college ID card.", loc: "auditorium", hoursAgo: 1.5, custody: DESK, space: HACKFEST },
  { key: "hf-mouse", kind: "lost", by: "hf_sneha", title: "Wireless mouse", category: "Electronics", color: "Grey", brand: "Logitech",
    priv: ["Sticker of a cat on the bottom"], desc: "Grey Logitech wireless mouse.", loc: "auditorium", hoursAgo: 6, space: HACKFEST },
  { key: "hf-found-bottle", kind: "found", by: "hf_karan", title: "Transparent water bottle", category: "Bottles", color: "Transparent",
    pub: ["Plastic", "Blue cap"], priv: ["Name tag 'Ishaan' on the cap"], desc: "Plastic bottle with a blue cap, left in row F.", loc: "auditorium", hoursAgo: 3, custody: DESK, space: HACKFEST },
];

const BOTTLE_A: Seed = {
  key: "bottle-a", kind: "found", by: "u_arjun", title: "Black steel water bottle", category: "Bottles", color: "Black", brand: "Milton", material: "Stainless steel",
  pub: ["Matte finish"], priv: ["Green leaf sticker near the base", "Dent on the lid"],
  desc: "Black Milton bottle left near the library printers.", loc: "library", hoursAgo: 2.3, custody: "Library Front Desk",
};

// ---------------------------------------------------------------------------
// History: resolved cases over the last 30 days so analytics have real shape.
// ---------------------------------------------------------------------------
const HISTORY_TEMPLATES: [string, string, string][] = [
  ["Bottles", "Steel water bottle", "Blue"], ["Bottles", "Plastic sipper bottle", "Green"],
  ["Electronics", "Phone charger", "White"], ["Electronics", "Wired earphones", "Black"], ["Electronics", "Power bank", "Grey"],
  ["ID & Cards", "Student ID card", "Blue"], ["ID & Cards", "Student ID card", "Red"],
  ["Books & Stationery", "Spiral notebook", "Black"], ["Books & Stationery", "Pencil pouch", "Pink"],
  ["Accessories", "Umbrella", "Black"], ["Accessories", "Wrist watch", "Silver"], ["Accessories", "Spectacles", "Black"],
  ["Clothing", "Jacket", "Navy"], ["Keys", "Bike key", "Silver"], ["Wallets", "Wallet", "Brown"], ["Bags", "Laptop sleeve", "Grey"],
];
const LOC_WEIGHTS: [string, number][] = [["library", 9], ["canteen", 8], ["block-a", 5], ["block-b", 4], ["labs", 4], ["sports", 4], ["auditorium", 3], ["hostel", 3], ["parking", 2], ["admin", 1]];

function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}
const rand = rng(42);
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
function pickLoc() {
  const total = LOC_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [k, w] of LOC_WEIGHTS) if ((r -= w) <= 0) return k;
  return "library";
}

async function photoFor(key: string): Promise<string | null> {
  for (const ext of ["jpg", "jpeg", "png", "webp"]) {
    const p = join("seed", "photos", `${key}.${ext}`);
    if (!existsSync(p)) continue;
    const path = `seed/${key}.${ext}`;
    const { error } = await db.storage.from("item-photos").upload(path, readFileSync(p), { upsert: true, contentType: `image/${ext === "jpg" ? "jpeg" : ext}` });
    if (error) { console.warn(`  ! photo ${key}: ${error.message}`); return null; }
    return db.storage.from("item-photos").getPublicUrl(path).data.publicUrl;
  }
  return null;
}

function row(s: Seed, image_url: string | null, status = "open") {
  return {
    kind: s.kind, status, reporter_id: s.by, title: s.title, description: s.desc, category: s.category,
    color: s.color ?? null, brand: s.brand ?? null, material: s.material ?? null,
    public_features: s.pub ?? [], private_features: s.priv ?? [], location: s.loc,
    occurred_at: ago(s.hoursAgo), created_at: ago(Math.max(0, s.hoursAgo - 0.3)), custody: s.custody ?? null,
    image_url, sensitive: SENSITIVE_CATEGORIES.includes(s.category), missing_info: [], space_id: s.space ?? CAMPUS_SPACE,
  };
}

/** Same scope rules as the Matching Agent: own space, or event ↔ campus around the event's time, weighted lower. */
function scoreInScope(l: Item, f: Item) {
  if (l.space_id === f.space_id) return scorePair(l, f);
  const spaces = SPACES as Space[];
  const ls = spaces.find((s) => s.id === l.space_id), fs = spaces.find((s) => s.id === f.space_id);
  if (ls?.kind === "event" && fs?.kind === "event") return null; // sibling events never meet
  const event = ls?.kind === "event" ? ls : fs!;
  const campusSide = event === ls ? f : l;
  if (!crossSpaceOk(event, campusSide.occurred_at)) return null;
  const r = scorePair(l, f);
  return { ...r, score: r.score * CROSS_SPACE_WEIGHT, baseScore: r.baseScore * CROSS_SPACE_WEIGHT };
}

/** --dry: print what the Matching Agent would decide, without touching the database. */
function dryRun() {
  const seeds = [...OPEN, ...EVENT, ...(WITH_BOTTLE ? [BOTTLE_A] : [])];
  const items = seeds.map((s, i) => ({ id: String(i), ...row(s, null) }) as unknown as Item);
  for (const l of items.filter((i) => i.kind === "lost"))
    for (const f of items.filter((i) => i.kind === "found")) {
      const r = scoreInScope(l, f);
      if (!r) continue;
      const state = stateFor(r);
      if (state && worthStoring(r, state))
        console.log(
          `${state.padEnd(8)} ${String(Math.round(r.score * 100)).padStart(3)} (base ${Math.round(r.baseScore * 100)})  ${l.title} ↔ ${f.title} @${f.location}\n` +
            `          + ${r.evidence.supporting.join(" | ")}\n          - ${r.evidence.conflicting.join(" | ")}\n          ? ${r.evidence.missing.join(" | ")}`
        );
    }
}

async function main() {
  if (DRY) return dryRun();
  console.log("Clearing tables…");
  for (const t of ["agent_events", "notifications", "messages", "claims", "matches", "items", "space_members", "device_sessions", "profiles", "spaces"]) {
    const { error } = await db.from(t).delete().not("created_at", "is", null);
    if (error) throw new Error(`${t}: ${error.message}. Did you run supabase/schema.sql?`);
  }

  const hash = await hashPassword(DEMO_PASSWORD);
  await db.from("profiles").insert({ ...ADMIN, password_hash: hash });
  for (const s of SPACES) {
    const { error } = await db.from("spaces").insert(s);
    if (error) throw new Error(`spaces: ${error.message}. Did you run supabase/migrations/001_spaces.sql?`);
  }
  await db.from("profiles").insert([
    ...CAMPUS_PEOPLE.map(([id, name]) => ({ id, name, role: "student", space_id: CAMPUS_SPACE, password_hash: hash, department: null })),
    ...HACKFEST_PEOPLE.map(([id, name]) => ({ id, name, role: "student", space_id: HACKFEST, password_hash: hash, department: null })),
  ]);

  console.log("Seeding open reports…");
  const seeds = [...OPEN, ...EVENT, ...(WITH_BOTTLE ? [BOTTLE_A] : [])];
  const items: Item[] = [];
  for (const s of seeds) {
    const img = await photoFor(s.key);
    const { data, error } = await db.from("items").insert(row(s, img)).select().single();
    if (error) throw error;
    items.push(data as Item);
    console.log(`  ${s.kind.padEnd(5)} ${s.title}${img ? "  (photo)" : ""}`);
  }

  await db.from("agent_events").insert(
    items.map((i) => ({
      agent: "intake", item_id: i.id, created_at: i.created_at,
      message: `Profiled ${i.kind} item: ${i.title} (${i.category}). ${i.private_features.length} identifying detail(s) kept hidden.`,
    }))
  );

  console.log("Running Matching Agent (deterministic stage)…");
  const lost = items.filter((i) => i.kind === "lost"), found = items.filter((i) => i.kind === "found");
  for (const l of lost) {
    for (const f of found) {
      const r = scoreInScope(l, f);
      if (!r) continue;
      const state = stateFor(r);
      if (!state || !worthStoring(r, state)) continue;
      const created_at = new Date(Math.max(+new Date(l.created_at), +new Date(f.created_at)) + 60_000).toISOString();
      const { data: m } = await db.from("matches")
        .insert({ lost_id: l.id, found_id: f.id, score: r.score, breakdown: r.breakdown, state, evidence: r.evidence, created_at })
        .select().single();
      if (!m) continue;
      console.log(`  ${state.padEnd(8)} ${Math.round(r.score * 100)}  ${l.title} ↔ ${f.title}`);
      await db.from("agent_events").insert({
        agent: "matching", item_id: l.id, match_id: m.id, created_at,
        message: state === "rejected"
          ? `Ruled out look-alike "${f.title}": ${r.evidence.conflicting[0]}.`
          : `${state[0].toUpperCase() + state.slice(1)} match (${Math.round(r.score * 100)}): "${l.title}" ↔ "${f.title}".`,
      });
      if (state === "strong" || state === "possible") {
        await db.from("items").update({ status: "matched" }).in("id", [l.id, f.id]);
        await db.from("notifications").insert({
          user_id: l.reporter_id, created_at, link: `/matches/${m.id}`,
          title: state === "strong" ? "Strong match for your item" : "Possible match for your item",
          body: "We found something that matches your description.",
        });
      }
    }
  }
  const priya = items.find((i) => i.reporter_id === "u_priya" && i.kind === "lost")!;
  await db.from("notifications").insert({ user_id: "u_priya", title: "Report received", body: `We're watching for "${priya.title}".`, link: `/items/${priya.id}`, created_at: priya.created_at });

  console.log("Seeding 30 days of resolved history…");
  const history = [];
  for (let n = 0; n < 46; n++) {
    const [category, title, color] = pick(HISTORY_TEMPLATES);
    const loc = pickLoc();
    const h = 24 * (3 + rand() * 27);
    const recovered = rand() < 0.78;
    const by = pick(CAMPUS_IDS);
    const base = { title: `${color} ${title.toLowerCase()}`.replace(/^\w/, (c) => c.toUpperCase()), category, color, desc: `${color} ${title.toLowerCase()}.`, by };
    history.push(row({ ...base, key: "", kind: "lost", loc, hoursAgo: h }, null, recovered ? "recovered" : "closed"));
    if (recovered) history.push(row({ ...base, key: "", kind: "found", by: pick(CAMPUS_IDS), loc: rand() < 0.6 ? loc : pickLoc(), hoursAgo: h - 2 - rand() * 20, custody: "Security Desk, Main Gate" }, null, "recovered"));
  }
  await db.from("items").insert(history);

  console.log(`\nDone: ${items.length} open reports, ${history.length} historical.`);
  console.log(`Accounts: admin ${ADMIN.email}; attendees by name in Main Campus (code CAMPUS) and HackFest (code HACK26). Password: see DEMO_PASSWORD in scripts/seed.ts.`);
  if (!WITH_BOTTLE) console.log("Live demo: Arjun (Main Campus) → 'I found something' → photo of a black bottle with a sticker → Central Library.");
}

main().catch((e) => { console.error(e); process.exit(1); });
