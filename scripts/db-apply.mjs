// Applies a SQL file to the Supabase database in one transaction.
// Usage: npm run db:apply [-- path/to/file.sql]   (default: supabase/schema.sql)
// Needs SUPABASE_DB_URL in .env.local (Supabase → Connect → Session pooler).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
require("dotenv").config({ path: ".env.local", quiet: true });
const { Client } = require("pg");

const file = process.argv[2] ?? "supabase/schema.sql";
if (!process.env.SUPABASE_DB_URL) {
  console.error("SUPABASE_DB_URL is not set in .env.local");
  process.exit(1);
}
const client = new Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  await client.query("begin");
  await client.query(readFileSync(file, "utf8"));
  await client.query("notify pgrst, 'reload schema'"); // so the API sees new tables immediately
  await client.query("commit");
  const t = await client.query("select table_name from information_schema.tables where table_schema='public' order by 1");
  console.log(`Applied ${file}. Tables: ${t.rows.map((r) => r.table_name).join(", ")}`);
} catch (e) {
  await client.query("rollback").catch(() => {});
  console.error(`Failed, nothing applied: ${e.message}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
