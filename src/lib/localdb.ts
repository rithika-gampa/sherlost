/**
 * Local stand-in for Supabase, used when no Supabase keys are set.
 *
 * Implements the part of the supabase-js query builder this app uses on top of a JSON file
 * in .data/db.json: select (with `alias:table!fk(...)` joins and `{ count: "exact", head: true }`),
 * insert, update, upsert, delete, eq/neq/gt/gte/lt/lte/like/ilike/is/in/not/or, order, limit,
 * range, single/maybeSingle. Photos are written to public/uploads. Good enough to click
 * through the app; not for production.
 *
 * Speed: the parsed file is kept in memory and only re-read when its mtime/size changes
 * (another process such as `npm run seed` wrote it). Our own writes update the cache directly.
 *
 * Debug knobs: LOCALDB_TRACE=1 logs every query; LOCALDB_LATENCY_MS=280 adds a fake network
 * round trip per query, to see how a page behaves against a remote database.
 */
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";

type Row = Record<string, any>;
type Tables = Record<string, Row[]>;
type Result = { data: any; error: any; count?: number | null };

const FILE = join(process.cwd(), ".data", "db.json");
const UPLOADS = join(process.cwd(), "public", "uploads");

const DEFAULTS: Record<string, () => Row> = {
  items: () => ({ status: "open", public_features: [], private_features: [], missing_info: [], sensitive: false, custody: null, image_url: null, description: null, color: null, brand: null, material: null, space_id: "campus" }),
  spaces: () => ({ parent_id: null, venue: null, custody: null, starts_at: null, ends_at: null, join_code: null, created_by: null }),
  space_members: () => ({ role: "member" }),
  device_sessions: () => ({ last_seen_at: new Date().toISOString() }),
  messages: () => ({}),
  matches: () => ({ status: "pending", breakdown: {}, evidence: {} }),
  claims: () => ({ status: "awaiting_location", location_answer: null, location_ok: null, finder_decision: null, connected_at: null, returned_at: null, questions: [], answers: [], evaluation: null, match_id: null, collection_instructions: null, handover: null, updated_at: new Date().toISOString() }),
  notifications: () => ({ read: false, body: null, link: null }),
  agent_events: () => ({ item_id: null, match_id: null, claim_id: null, data: null }),
  profiles: () => ({ space_id: null, email: null, password_hash: null, department: null }),
};

// ---------- file cache ----------

const g = globalThis as unknown as { __lfLocalDb?: { tables: Tables; mtimeMs: number; size: number } };

function load(): Tables {
  let st: { mtimeMs: number; size: number };
  try {
    st = statSync(FILE);
  } catch {
    // No file (never written, or deleted to reset the data): start empty.
    if (!g.__lfLocalDb || g.__lfLocalDb.mtimeMs !== 0) g.__lfLocalDb = { tables: {}, mtimeMs: 0, size: 0 };
    return g.__lfLocalDb.tables;
  }
  const c = g.__lfLocalDb;
  if (c && c.mtimeMs === st.mtimeMs && c.size === st.size) return c.tables;
  let tables: Tables = {};
  try {
    tables = JSON.parse(readFileSync(FILE, "utf8"));
  } catch {
    // Half-written by another process: keep the last good copy if we have one.
    if (c) return c.tables;
  }
  g.__lfLocalDb = { tables, mtimeMs: st.mtimeMs, size: st.size };
  return tables;
}

function save(t: Tables) {
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify(t));
  const st = statSync(FILE);
  g.__lfLocalDb = { tables: t, mtimeMs: st.mtimeMs, size: st.size };
}

const clone = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

// ---------- filters ----------

type Filter = (r: Row) => boolean;
type Op = { type: "select" } | { type: "insert"; rows: Row[] } | { type: "update"; patch: Row } | { type: "upsert"; rows: Row[]; onConflict: string[] } | { type: "delete" };

/** SQL LIKE → RegExp (% = any run, _ = one char). */
function likeRe(pattern: string, ci: boolean) {
  const src = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".");
  return new RegExp(`^${src}$`, ci ? "is" : "s");
}

const cmp = (a: unknown, b: unknown) => (a == null || b == null ? NaN : a < b ? -1 : a > b ? 1 : 0);

function makeFilter(col: string, op: string, v: unknown): Filter {
  switch (op) {
    case "eq": return (r) => r[col] === v;
    case "neq": return (r) => r[col] !== v;
    case "gt": return (r) => cmp(r[col], v) > 0;
    case "gte": return (r) => cmp(r[col], v) >= 0;
    case "lt": return (r) => cmp(r[col], v) < 0;
    case "lte": return (r) => cmp(r[col], v) <= 0;
    case "like": { const re = likeRe(String(v), false); return (r) => r[col] != null && re.test(String(r[col])); }
    case "ilike": { const re = likeRe(String(v), true); return (r) => r[col] != null && re.test(String(r[col])); }
    case "is": return (r) => (v === null ? r[col] == null : r[col] === v);
    case "in": { const vs = v as unknown[]; return (r) => vs.includes(r[col]); }
    default: throw new Error(`localdb: filter "${op}" not supported`);
  }
}

/** Value from PostgREST filter text: "null"/"true"/"false", "(a,b)" lists for in. */
function parseValue(op: string, raw: string): unknown {
  if (op === "in") return raw.replace(/^\(|\)$/g, "").split(",").map((s) => s.trim().replace(/^"|"$/g, ""));
  if (raw === "null") return null;
  if (op === "is" || op === "eq" || op === "neq") {
    if (raw === "true") return true;
    if (raw === "false") return false;
  }
  return raw;
}

/** Split on commas that are not inside parentheses: "a.eq.1,and(b.eq.2,c.eq.3)". */
function splitTop(s: string) {
  const out: string[] = [];
  let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur); cur = ""; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

/** Parse a PostgREST logic expression such as `title.ilike.%cap%,description.ilike.%cap%`. */
function parseOr(expr: string): Filter {
  const parts = splitTop(expr).map(parseCondition);
  return (r) => parts.some((f) => f(r));
}
function parseCondition(cond: string): Filter {
  const group = cond.match(/^(and|or)\((.*)\)$/s);
  if (group) {
    const parts = splitTop(group[2]).map(parseCondition);
    return group[1] === "and" ? (r) => parts.every((f) => f(r)) : (r) => parts.some((f) => f(r));
  }
  const [col, ...rest] = cond.split(".");
  let op = rest.shift() ?? "eq";
  let negate = false;
  if (op === "not") { negate = true; op = rest.shift() ?? "eq"; }
  const f = makeFilter(col, op, parseValue(op, rest.join(".")));
  return negate ? (r) => !f(r) : f;
}

// ---------- query builder ----------

class Query implements PromiseLike<Result> {
  private op: Op = { type: "select" };
  private filters: Filter[] = [];
  private orders: { col: string; asc: boolean; nullsFirst?: boolean }[] = [];
  private max: number | null = null;
  private offset = 0;
  private mode: "many" | "single" | "maybe" = "many";
  private returning = false;
  private counting = false;
  private headOnly = false;
  private joins: { alias: string; table: string; col: string }[] = [];

  constructor(private table: string) {}

  select(cols = "*", opts?: { count?: "exact" | "planned" | "estimated"; head?: boolean }) {
    if (this.op.type !== "select") this.returning = true;
    if (opts?.count) this.counting = true;
    if (opts?.head) this.headOnly = true;
    // Embedded rows: alias:table!fk_name(...) — the joined row is returned whole.
    const re = /(\w+):(\w+)!(\w+)\([^)]*\)/g;
    for (const m of cols.matchAll(re)) {
      const col = m[3].replace(new RegExp(`^${this.table}_`), "").replace(/_fkey$/, "");
      this.joins.push({ alias: m[1], table: m[2], col });
    }
    return this;
  }
  insert(v: Row | Row[]) {
    this.op = { type: "insert", rows: Array.isArray(v) ? v : [v] };
    return this;
  }
  update(patch: Row) {
    this.op = { type: "update", patch };
    return this;
  }
  upsert(v: Row | Row[], opts?: { onConflict?: string }) {
    this.op = { type: "upsert", rows: Array.isArray(v) ? v : [v], onConflict: (opts?.onConflict ?? "id").split(",").map((s) => s.trim()) };
    return this;
  }
  delete() {
    this.op = { type: "delete" };
    return this;
  }
  eq(col: string, v: unknown) { this.filters.push(makeFilter(col, "eq", v)); return this; }
  neq(col: string, v: unknown) { this.filters.push(makeFilter(col, "neq", v)); return this; }
  gt(col: string, v: unknown) { this.filters.push(makeFilter(col, "gt", v)); return this; }
  gte(col: string, v: unknown) { this.filters.push(makeFilter(col, "gte", v)); return this; }
  lt(col: string, v: unknown) { this.filters.push(makeFilter(col, "lt", v)); return this; }
  lte(col: string, v: unknown) { this.filters.push(makeFilter(col, "lte", v)); return this; }
  like(col: string, v: string) { this.filters.push(makeFilter(col, "like", v)); return this; }
  ilike(col: string, v: string) { this.filters.push(makeFilter(col, "ilike", v)); return this; }
  is(col: string, v: unknown) { this.filters.push(makeFilter(col, "is", v)); return this; }
  in(col: string, vs: unknown[]) { this.filters.push(makeFilter(col, "in", vs)); return this; }
  not(col: string, op: string, v: unknown) {
    const value = typeof v === "string" ? parseValue(op, v) : v;
    const f = makeFilter(col, op, value);
    this.filters.push((r) => !f(r));
    return this;
  }
  or(expr: string) {
    this.filters.push(parseOr(expr));
    return this;
  }
  match(obj: Row) {
    for (const [k, v] of Object.entries(obj)) this.eq(k, v);
    return this;
  }
  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean }) {
    this.orders.push({ col, asc: opts?.ascending ?? true, nullsFirst: opts?.nullsFirst });
    return this;
  }
  limit(n: number) {
    this.max = n;
    return this;
  }
  range(from: number, to: number) {
    this.offset = from;
    this.max = to - from + 1;
    return this;
  }
  single() {
    this.mode = "single";
    return this;
  }
  maybeSingle() {
    this.mode = "maybe";
    return this;
  }

  private matches(r: Row) {
    for (const f of this.filters) if (!f(r)) return false;
    return true;
  }

  private run(): Result {
    const db = load();
    const rows = (db[this.table] ??= []);
    const now = () => new Date().toISOString();
    const fresh = (r: Row) => ({ id: randomUUID(), created_at: now(), ...(DEFAULTS[this.table]?.() ?? {}), ...clone(r) });
    let result: Row[];

    switch (this.op.type) {
      case "select":
        result = rows.filter((r) => this.matches(r));
        break;
      case "insert":
        result = this.op.rows.map(fresh);
        rows.push(...result);
        save(db);
        break;
      case "update": {
        const patch = this.op.patch;
        result = rows.filter((r) => this.matches(r));
        for (const r of result) Object.assign(r, clone(patch));
        if (result.length) save(db);
        break;
      }
      case "upsert": {
        const keys = this.op.onConflict;
        result = this.op.rows.map((v) => {
          const existing = rows.find((r) => keys.every((k) => r[k] === v[k]));
          if (existing) return Object.assign(existing, clone(v));
          const r = fresh(v);
          rows.push(r);
          return r;
        });
        save(db);
        break;
      }
      case "delete": {
        result = rows.filter((r) => this.matches(r));
        if (result.length) {
          db[this.table] = rows.filter((r) => !this.matches(r));
          save(db);
        }
        break;
      }
    }

    const count = this.counting ? result.length : null;
    if (this.op.type !== "select" && !this.returning) return { data: null, error: null, count };
    if (this.headOnly) return { data: null, error: null, count };

    if (this.orders.length) {
      const orders = this.orders;
      result = [...result].sort((a, b) => {
        for (const { col, asc, nullsFirst } of orders) {
          const x = a[col], y = b[col];
          if (x === y) continue;
          if (x == null) return nullsFirst ?? !asc ? -1 : 1;
          if (y == null) return nullsFirst ?? !asc ? 1 : -1;
          return (x < y ? -1 : 1) * (asc ? 1 : -1);
        }
        return 0;
      });
    }
    if (this.offset || this.max != null) result = result.slice(this.offset, this.max != null ? this.offset + this.max : undefined);

    const out = result.map((r) => {
      const c = clone(r);
      for (const j of this.joins) c[j.alias] = clone((db[j.table] ?? []).find((t) => t.id === r[j.col]) ?? null);
      return c;
    });

    if (this.mode === "many") return { data: out, error: null, count };
    if (out.length === 1) return { data: out[0], error: null, count };
    if (out.length === 0 && this.mode === "maybe") return { data: null, error: null, count };
    return { data: null, error: { message: `Expected one row from ${this.table}, got ${result.length}` }, count };
  }

  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    const latency = Number(process.env.LOCALDB_LATENCY_MS || 0);
    return (latency ? new Promise((r) => setTimeout(r, latency)) : Promise.resolve())
      .then(() => {
        if (process.env.LOCALDB_TRACE) console.log(`[localdb] ${this.op.type} ${this.table}`);
        return this.run();
      })
      .then(ok, fail);
  }
}

export const localDb = {
  from: (table: string) => new Query(table),
  storage: {
    from: (_bucket: string) => ({
      async upload(path: string, body: Buffer | ArrayBuffer | Uint8Array, _opts?: unknown) {
        const target = join(UPLOADS, path);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, Buffer.from(body as ArrayBuffer));
        return { data: { path }, error: null };
      },
      getPublicUrl: (path: string) => ({ data: { publicUrl: `/uploads/${path}` } }),
    }),
  },
};
