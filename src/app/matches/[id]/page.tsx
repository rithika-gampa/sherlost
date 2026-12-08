import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { db } from "@/lib/supabase";
import { claimsOnMatch } from "@/lib/claims";
import { Card, CategoryIcon, Empty, MatchBadge, MATCH_STATE } from "@/components/ui";
import { VerifyButton } from "@/components/claim-form";
import type { Item, Match } from "@/lib/types";

/** The owner's view of a match: what it is and how close, but never where, who or a photo. */
export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const { data: m } = await db.from("matches").select("*").eq("id", id).maybeSingle();
  const match = m as Match | null;
  if (!match) notFound();

  const { data: lost } = await db.from("items").select("reporter_id").eq("id", match.lost_id).maybeSingle();
  if (!lost || lost.reporter_id !== user.id) redirect("/");

  const claims = await claimsOnMatch(match.id, user.id);
  if (claims.length) redirect(`/claims/${claims[0].id}`);

  const { data: f } = await db.from("items").select("title, category, color, status").eq("id", match.found_id).maybeSingle();
  const found = f as Pick<Item, "title" | "category" | "color" | "status"> | null;
  const open =
    !!found && (match.state === "strong" || match.state === "possible") && match.status !== "rejected" && !["recovered", "closed", "claimed"].includes(found.status);

  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">We found something that matches your description</h1>

      {!open || !found ? (
        <Empty title="This match is no longer available" sub="It may have gone back to its owner. We'll keep watching for yours." />
      ) : (
        <>
          <Card className="mb-6 p-5">
            <div className="flex items-start gap-4">
              <div className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-zinc-100">
                <CategoryIcon category={found.category} className="size-6 text-zinc-400" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{found.title}</p>
                <p className="mt-0.5 text-[13px] text-zinc-500">
                  {found.category}
                  {found.color ? ` · ${found.color}` : ""}
                </p>
                <div className="mt-3">
                  <MatchBadge state={match.state} />
                </div>
                <p className="mt-2 text-[12px] text-zinc-500">{MATCH_STATE[match.state].hint}.</p>
              </div>
            </div>
          </Card>

          <VerifyButton matchId={match.id} />
          <p className="mt-3 text-center text-[12px] leading-relaxed text-zinc-500">
            We&apos;ll ask where you lost it and a couple of questions only the owner could answer. If the finder agrees, you can chat to arrange pickup.
          </p>
        </>
      )}
    </div>
  );
}
