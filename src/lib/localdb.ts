/**
 * Local stand-in for Supabase, used when no Supabase keys are set.
 *
 * Implements the small part of the supabase-js query builder this app uses
 * (select with joins, insert, update, upsert, delete, eq/neq/in/not, order, limit,
 * single/maybeSingle) on top of a JSON file in .data/db.json. Photos are written
 * to public/uploads. Good enough to click through the app; not for production.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";

type Row = Record<string, any>;
type Tables = Record<string, Row[]>;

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

function load(): Tables {
  if (!existsSync(FILE)) return {};
  try {
    return JSON.parse(readFileSync(FILE, "utf8"));
  } catch {
    return {};
  }
}

function save(t: Tables) {
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify(t));
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

type Filter = (r: Row) => boolean;
type Op = { type: "select" } | { type: "insert"; rows: Row[] } | { type: "update"; patch: Row } | { type: "upsert"; rows: Row[]; onConflict: string[] } | { type: "delete" };

class Query implements PromiseLike<{ data: any; error: any; count?: number }> {
  private op: Op = { type: "select" };
  private filters: Filter[] = [];
  private orders: { col: string; asc: boolean }[] = [];
  private max: number | null = null;
  private mode: "many" | "single" | "maybe" = "many";
  private returning = false;
  private joins: { alias: string; table: string; col: string }[] = [];

  constructor(private table: string) {}

  select(cols = "*") {
    if (this.op.type !== "select") this.returning = true;
    const re = /(\w+):(\w+)!(\w+)\(\*\)/g;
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
  eq(col: string, v: unknown) {
    this.filters.push((r) => r[col] === v);
    return this;
  }
  neq(col: string, v: unknown) {
    this.filters.push((r) => r[col] !== v);
    return this;
  }
  in(col: string, vs: unknown[]) {
    this.filters.push((r) => vs.includes(r[col]));
    return this;
  }
  not(col: string, op: string, v: unknown) {
    if (op === "is") this.filters.push((r) => (v === null ? r[col] != null : r[col] !== v));
    else if (op === "eq") this.filters.push((r) => r[col] !== v);
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, asc: opts?.ascending ?? true });
    return this;
  }
  limit(n: number) {
    this.max = n;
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

  private run(): { data: any; error: any } {
    const db = load();
    const rows = (db[this.table] ??= []);
    const now = () => new Date().toISOString();
    const fresh = (r: Row) => ({ id: randomUUID(), created_at: now(), ...(DEFAULTS[this.table]?.() ?? {}), ...clone(r) });
    let result: Row[];

    switch (this.op.type) {
      case "select":
        result = rows.filter((r) => this.filters.every((f) => f(r)));
        break;
      case "insert":
        result = this.op.rows.map(fresh);
        rows.push(...result);
        save(db);
        break;
      case "update": {
        const patch = this.op.patch;
        result = rows.filter((r) => this.filters.every((f) => f(r)));
        for (const r of result) Object.assign(r, clone(patch));
        save(db);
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
        const keep = rows.filter((r) => !this.filters.every((f) => f(r)));
        result = rows.filter((r) => this.filters.every((f) => f(r)));
        db[this.table] = keep;
        save(db);
        break;
      }
    }

    if (this.op.type !== "select" && !this.returning) return { data: null, error: null };

    for (const { col, asc } of [...this.orders].reverse())
      result = [...result].sort((a, b) => {
        const x = a[col], y = b[col];
        if (x === y) return 0;
        if (x == null) return 1;
        if (y == null) return -1;
        return (x < y ? -1 : 1) * (asc ? 1 : -1);
      });
    if (this.max != null) result = result.slice(0, this.max);

    let out = result.map((r) => {
      const c = clone(r);
      for (const j of this.joins) c[j.alias] = clone((db[j.table] ?? []).find((t) => t.id === r[j.col]) ?? null);
      return c;
    });

    if (this.mode === "many") return { data: out, error: null };
    if (out.length === 1) return { data: out[0], error: null };
    if (out.length === 0 && this.mode === "maybe") return { data: null, error: null };
    out = [];
    return { data: null, error: { message: `Expected one row from ${this.table}, got ${result.length}` } };
  }

  then<A = { data: any; error: any }, B = never>(ok?: ((v: { data: any; error: any }) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return Promise.resolve()
      .then(() => this.run())
      .then(ok, fail);
  }
}

export const localDb = {
  from: (table: string) => new Query(table),
  storage: {
    from: (_bucket: string) => ({
      async upload(path: string, body: Buffer | ArrayBuffer | Uint8Array) {
        const target = join(UPLOADS, path);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, Buffer.from(body as ArrayBuffer));
        return { data: { path }, error: null };
      },
      getPublicUrl: (path: string) => ({ data: { publicUrl: `/uploads/${path}` } }),
    }),
  },
};
