import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// localdb writes to <cwd>/.data/db.json, so run it inside a throwaway folder.
const home = process.cwd();
const dir = mkdtempSync(join(tmpdir(), "lf-localdb-"));
let db: { from: (t: string) => any };

before(async () => {
  process.chdir(dir);
  db = (await import("../../src/lib/localdb")).localDb;
});
after(() => {
  process.chdir(home);
  rmSync(dir, { recursive: true, force: true });
});

test("insert fills defaults and returns the row with select().single()", async () => {
  const { data, error } = await db.from("items").insert({ kind: "lost", title: "Umbrella", category: "Accessories", location: "library", occurred_at: new Date().toISOString() }).select().single();
  assert.equal(error, null);
  assert.equal(data.status, "open");
  assert.equal(data.space_id, "campus");
  assert.ok(data.id && data.created_at);
});

test("filters, order and limit", async () => {
  for (const [title, kind] of [["A", "found"], ["B", "found"], ["C", "lost"]] as const)
    await db.from("items").insert({ kind, title, category: "Other", location: "library", occurred_at: new Date().toISOString() });
  const { data } = await db.from("items").select("*").eq("kind", "found").order("title", { ascending: false }).limit(1);
  assert.equal(data.length, 1);
  assert.equal(data[0].title, "B");
  const { data: some } = await db.from("items").select("*").in("title", ["A", "C"]);
  assert.equal(some.length, 2);
});

test("update and upsert on a conflict key", async () => {
  await db.from("items").update({ status: "matched" }).eq("title", "A");
  const { data: a } = await db.from("items").select("*").eq("title", "A").single();
  assert.equal(a.status, "matched");
  await db.from("matches").upsert({ lost_id: "l1", found_id: "f1", score: 0.5, state: "possible" }, { onConflict: "lost_id,found_id" });
  await db.from("matches").upsert({ lost_id: "l1", found_id: "f1", score: 0.9, state: "strong" }, { onConflict: "lost_id,found_id" });
  const { data: ms } = await db.from("matches").select("*");
  assert.equal(ms.length, 1);
  assert.equal(ms[0].state, "strong");
});

test("single() errors on zero rows, maybeSingle() returns null", async () => {
  const one = await db.from("items").select("*").eq("title", "nope").single();
  assert.ok(one.error);
  const maybe = await db.from("items").select("*").eq("title", "nope").maybeSingle();
  assert.equal(maybe.data, null);
  assert.equal(maybe.error, null);
});

test("joins via the fkey hint", async () => {
  const { data: f } = await db.from("items").select("*").eq("title", "B").single();
  await db.from("claims").insert({ found_id: f.id, claimant_id: "u_x" });
  const { data: c } = await db.from("claims").select("*, found:items!claims_found_id_fkey(*)").eq("claimant_id", "u_x").single();
  assert.equal(c.found.title, "B");
});

test("delete removes only matching rows", async () => {
  await db.from("items").delete().eq("title", "C");
  const { data } = await db.from("items").select("*");
  assert.ok(!data.some((r: { title: string }) => r.title === "C"));
  assert.ok(data.some((r: { title: string }) => r.title === "A"));
});
