import { DemoAccounts } from "@/components/demo-accounts";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { db } from "@/lib/supabase";
import { currentAdmin, currentUser } from "@/lib/session";
import { MatchCard } from "@/components/item-card";
import { Button, cx } from "@/components/ui";
import type { Claim, Item, Match } from "@/lib/types";

export default async function Home({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const [admin, user] = await Promise.all([currentAdmin(), currentUser()]);
  if (admin) redirect("/admin");
  if (!user) return <Landing bad={(await searchParams).code === "bad"} />;

  const [{ data: itemRows }, { data: claimRows }] = await Promise.all([
    db.from("items").select("id, kind, status").eq("reporter_id", user.id),
    db.from("claims").select("id, match_id, found_id, status").eq("claimant_id", user.id),
  ]);
  const items = (itemRows ?? []) as Pick<Item, "id" | "kind" | "status">[];
  const claims = (claimRows ?? []) as Pick<Claim, "id" | "match_id" | "found_id" | "status">[];
  const openLost = items.filter((i) => i.kind === "lost" && i.status !== "recovered" && i.status !== "closed").map((i) => i.id);

  // Match updates: new strong/possible matches for the user's open lost items that they haven't acted on yet.
  const { data: matchRows } = openLost.length
    ? await db.from("matches").select("*, found:items!matches_found_id_fkey(*)").in("lost_id", openLost).in("state", ["strong", "possible"]).neq("status", "rejected").order("score", { ascending: false })
    : { data: [] };
  const updates = ((matchRows ?? []) as (Match & { found: Item })[])
    .filter((m) => !claims.some((c) => c.match_id === m.id || c.found_id === m.found_id))
    .slice(0, 3);
  const reports = items.length + claims.length;

  return (
    <div className="mx-auto max-w-xl">
      <p className="meta text-muted">Hi {user.name.split(" ")[0]}</p>
      <h1 className="display mt-3 text-[52px] sm:text-7xl">
        Lost it?
        <br />
        Found it?
      </h1>

      <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4">
        <Tile href="/report/lost" n="01" title="I lost something" lime />
        <Tile href="/report/found" n="02" title="I found something" />
      </div>

      {updates.length > 0 && (
        <section className="mt-12">
          <h2 className="meta mb-3 text-muted">We found something that matches</h2>
          <div className="space-y-4">
            {updates.map((m) => (
              <MatchCard key={m.id} id={m.id} state={m.state} title={m.found.title} category={m.found.category} color={m.found.color} />
            ))}
          </div>
        </section>
      )}

      {reports > 0 && (
        <Link href="/my" className="mt-10 flex min-h-11 items-center justify-between border-b-2 border-ink text-[15px] font-bold hover:bg-white">
          My reports <span className="meta flex items-center gap-2">{String(reports).padStart(2, "0")} <ArrowRight className="size-4" /></span>
        </Link>
      )}
    </div>
  );
}

function Tile({ href, n, title, lime }: { href: string; n: string; title: string; lime?: boolean }) {
  return (
    <Link
      href={href}
      className={cx(
        "press flex aspect-[4/5] flex-col justify-between p-4 sm:aspect-square sm:p-5",
        lime ? "bg-accent hover:bg-[#b8e61f]" : "bg-white hover:bg-ground"
      )}
    >
      <span className="meta">{n}</span>
      <span className="flex items-end justify-between gap-2">
        <span className="text-2xl font-bold leading-[1] tracking-[-0.03em] sm:text-3xl">{title}</span>
        <ArrowRight className="mb-0.5 size-5 shrink-0" strokeWidth={2.5} />
      </span>
    </Link>
  );
}

async function goToCode(fd: FormData) {
  "use server";
  const code = String(fd.get("code") ?? "").replace(/[^a-z0-9]/gi, "").toUpperCase();
  redirect(code ? `/join/${code}` : "/?code=bad");
}

function Landing({ bad }: { bad: boolean }) {
  return (
    <div className="mx-auto max-w-md">
      <h1 className="display text-[52px] sm:text-7xl">
        Lost it?
        <br />
        Found it?
      </h1>
      <p className="mt-5 text-[17px] text-muted">Scan the QR code at your campus or event to get started.</p>

      <form action={goToCode} className="mt-10 border-2 border-ink bg-white p-4">
        <label htmlFor="code" className="label">Or enter the code</label>
        <div className="flex gap-2">
          <input
            id="code"
            name="code"
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="HACK26"
            aria-invalid={bad || undefined}
            className="field font-mono uppercase tracking-widest"
          />
          <Button type="submit" variant="lime">Go</Button>
        </div>
        {bad && <p className="mt-2 text-[14px] text-danger">Enter the code shown under the QR.</p>}
      </form>

      <Link href="/auth/admin" className="meta mt-12 inline-flex min-h-11 items-center text-muted hover:text-ink">
        Admin? Sign in →
      </Link>

      <DemoAccounts admin />
    </div>
  );
}
