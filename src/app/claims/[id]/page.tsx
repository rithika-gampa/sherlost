import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { CircleCheck, CircleX, Clock, HeartHandshake, PackageCheck, SearchX } from "lucide-react";
import { requireUser } from "@/lib/session";
import { canRetry, claimsOnMatch, getClaimView, getMessages, rejectReason, roleIn, type ClaimView } from "@/lib/claims";
import { locationName } from "@/lib/campus";
import { dateTime } from "@/lib/format";
import { Card, ClaimStatusPill, ItemPhoto, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { AutoRefresh, FinderDecision, LocationStep, MarkReturned, QuestionsStep, VerifyButton } from "@/components/claim-form";
import { Chat } from "@/components/chat/chat";
import { Tracker } from "@/components/tracker";
import type { ChatMessage } from "@/app/actions/chat";

/** One page for both sides of a claim: the owner verifying, and the finder reviewing. */
export default async function ClaimPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [user, claim] = await Promise.all([requireUser(), getClaimView(id)]);
  if (!claim) notFound();
  const role = roleIn(claim, user.id);
  if (!role) redirect("/");

  const chatOpen = claim.status === "connected" || claim.status === "returned";
  const messages: ChatMessage[] = chatOpen
    ? (await getMessages(claim.id)).map((m) => ({ id: m.id, mine: m.sender_id === user.id, body: m.body, created_at: m.created_at }))
    : [];
  const chat = chatOpen ? (
    <Chat claimId={claim.id} otherName={role === "claimant" ? claim.finderName : claim.claimantName} initial={messages} readOnly={claim.status === "returned"} />
  ) : null;

  // The finder sees their own item and the answers, never the owner's lost report.
  if (role === "finder") return <FinderView claim={{ ...claim, lost: null, match: null }} chat={chat} />;
  return <ClaimantView claim={await ownerView(claim, user.id)} chat={chat} />;
}

/**
 * Only what the owner may see. Everything passed to a component can end up in the page payload,
 * so hidden details, the found location and (until connected) the finder never get this far.
 */
async function ownerView(c: ClaimView, userId: string) {
  const reason = rejectReason(c);
  return {
    id: c.id,
    status: c.status,
    reason,
    retry: reason === "location" && c.match_id ? canRetry(await claimsOnMatch(c.match_id, userId)) : false,
    match_id: c.match_id,
    unsure: !!c.location_answer?.unsure,
    returned_at: c.returned_at,
    questions: c.status === "awaiting_answers" ? c.questions.map(({ id, question }) => ({ id, question })) : [],
    item: { title: c.found.title, category: c.found.category, color: c.found.color },
    finderName: c.status === "connected" || c.status === "returned" ? c.finderName : "",
  };
}
type OwnerClaim = Awaited<ReturnType<typeof ownerView>>;

// ---------------------------------------------------------------------------
// Owner (claimant)
// ---------------------------------------------------------------------------

const STEPS = ["Where", "Questions", "Finder", "Pickup", "Done"];
const STEP: Record<string, number> = { awaiting_location: 0, awaiting_answers: 1, finder_review: 2, connected: 3, returned: 5 };

function ClaimantView({ claim, chat }: { claim: OwnerClaim; chat: ReactNode }) {
  const { item: f, reason, retry } = claim;
  const current = reason ? { location: 0, answers: 1, declined: 2, taken: 2 }[reason] : (STEP[claim.status] ?? 0);

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader back={{ href: "/my", label: "My reports" }} title={f.title} sub={[f.category, f.color].filter(Boolean).join(" · ")} action={<ClaimStatusPill status={claim.status} />} />

      <Card className="mb-6 px-3 py-5 sm:px-6">
        <Tracker steps={STEPS} current={current} />
      </Card>

      {claim.status === "awaiting_location" && (
        <Card className="p-5 sm:p-6">
          <LocationStep claimId={claim.id} />
        </Card>
      )}

      {claim.status === "awaiting_answers" && (
        <Card className="p-5 sm:p-6">
          <p className="mb-5 text-[13px] text-zinc-500">
            {claim.unsure ? "Since you're not sure where you lost it, we have one extra question." : "That fits. A couple of questions only the owner could answer:"}
          </p>
          <QuestionsStep claimId={claim.id} questions={claim.questions} />
        </Card>
      )}

      {claim.status === "finder_review" && (
        <>
          <Status icon={<Clock className="size-5 text-amber-600" />} title="Waiting for the finder" body="Your answers look right. The finder will check them and we'll let you know as soon as they reply." />
          <AutoRefresh />
        </>
      )}

      {claim.status === "connected" && (
        <div className="space-y-4">
          <Status
            icon={<HeartHandshake className="size-5 text-emerald-600" />}
            tone="green"
            title="The finder accepted"
            body={`Chat with ${claim.finderName} to agree where and when to meet.`}
          />
          {chat}
          <MarkReturned claimId={claim.id} />
        </div>
      )}

      {claim.status === "returned" && (
        <div className="space-y-4">
          <Status icon={<PackageCheck className="size-5 text-emerald-600" />} tone="green" title="Returned" body={`Glad you got it back${claim.returned_at ? ` (${dateTime(claim.returned_at)})` : ""}.`} />
          {chat}
        </div>
      )}

      {reason === "location" && (
        <Status
          icon={<SearchX className="size-5 text-zinc-500" />}
          title={claim.unsure ? "The timing doesn't fit" : "That doesn't match where it was found"}
          body={
            retry
              ? "It may simply be a similar item. If you think it's yours, you can try once more."
              : "It may simply be a similar item. We'll keep watching and let you know if something else turns up."
          }
        >
          {retry && claim.match_id && (
            <div className="mt-4">
              <VerifyButton matchId={claim.match_id} label="Try again" />
            </div>
          )}
        </Status>
      )}
      {reason === "answers" && (
        <Status
          icon={<SearchX className="size-5 text-zinc-500" />}
          title="The details didn't match"
          body="Your answers didn't match what the finder recorded, so this is probably a look-alike. We'll keep watching for yours."
        />
      )}
      {reason === "declined" && (
        <Status
          icon={<SearchX className="size-5 text-zinc-500" />}
          title="The finder couldn't confirm it"
          body="They didn't recognise the details as matching, so it's probably a look-alike. We'll keep watching for yours."
        />
      )}
      {reason === "taken" && (
        <Status icon={<SearchX className="size-5 text-zinc-500" />} title="This one went to its owner" body="Someone else confirmed this item was theirs. We'll keep watching for yours." />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Finder
// ---------------------------------------------------------------------------

function FinderView({ claim, chat }: { claim: ClaimView; chat: ReactNode }) {
  const f = claim.found;
  const reason = rejectReason(claim);
  const verifying = claim.status === "awaiting_location" || claim.status === "awaiting_answers";

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader back={{ href: `/items/${f.id}`, label: "Your found item" }} title={`${claim.claimantName} says this is theirs`} action={<ClaimStatusPill status={claim.status} />} />

      <Card className="mb-6 flex items-center gap-4 p-4">
        <ItemPhoto src={f.image_url} category={f.category} className="size-16 shrink-0 rounded-lg" />
        <div className="min-w-0">
          <p className="truncate font-medium">{f.title}</p>
          <p className="text-[13px] text-zinc-500">
            Found at {locationName(f.location)} · {dateTime(f.occurred_at)}
          </p>
        </div>
      </Card>

      {verifying && (
        <>
          <Status icon={<Clock className="size-5 text-zinc-500" />} title="They're answering questions" body="We'll let you know when they're done so you can check their answers." />
          <AutoRefresh />
        </>
      )}

      {claim.status === "finder_review" && (
        <div className="space-y-6">
          <Review claim={claim} />
          <div>
            <p className="mb-3 text-center text-[13px] text-zinc-500">Do these answers describe the item you found?</p>
            <FinderDecision claimId={claim.id} />
          </div>
        </div>
      )}

      {claim.status === "connected" && (
        <div className="space-y-4">
          <Status icon={<HeartHandshake className="size-5 text-emerald-600" />} tone="green" title="You accepted" body={`Chat with ${claim.claimantName} to agree where and when to meet.`} />
          {chat}
          <MarkReturned claimId={claim.id} />
        </div>
      )}

      {claim.status === "returned" && (
        <div className="space-y-4">
          <Status icon={<PackageCheck className="size-5 text-emerald-600" />} tone="green" title="Returned" body="Thank you for handing it back." />
          {chat}
        </div>
      )}

      {(reason === "location" || reason === "answers") && (
        <Status icon={<CircleX className="size-5 text-zinc-500" />} title="This claim didn't go through" body="Their details didn't match your item, so there's nothing for you to do." />
      )}
      {reason === "declined" && <Status icon={<CircleX className="size-5 text-zinc-500" />} title="You declined this claim" body="We've let them know. Thanks for checking." />}
      {reason === "taken" && <Status icon={<CircleX className="size-5 text-zinc-500" />} title="Closed" body="You accepted another person's claim for this item." />}
    </div>
  );
}

const VERDICT = { match: ["Matches", "green"], partial: ["Partly", "amber"], mismatch: ["Doesn't match", "red"] } as const;

function Review({ claim }: { claim: ClaimView }) {
  const loc = claim.location_answer;
  return (
    <div className="space-y-6">
      <div>
        <SectionTitle>Where they lost it</SectionTitle>
        <Card className="flex items-start gap-3 p-4 text-sm">
          {claim.location_ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <CircleX className="mt-0.5 size-4 shrink-0 text-rose-600" />}
          <div>
            {loc?.unsure ? (
              <>
                <p className="font-medium">Not sure</p>
                <p className="text-[13px] text-zinc-500">Last had it {loc.last_seen_at ? dateTime(loc.last_seen_at) : "–"}, before you found it. They answered one extra question.</p>
              </>
            ) : (
              <>
                <p className="font-medium">{(loc?.places ?? []).map(locationName).join(", ") || "–"}</p>
                <p className="text-[13px] text-zinc-500">{claim.location_ok ? `Close to ${locationName(claim.found.location)}, where you found it.` : "Not near where you found it."}</p>
              </>
            )}
          </div>
        </Card>
      </div>

      <div>
        <SectionTitle>Their answers</SectionTitle>
        <div className="space-y-3">
          {claim.questions.map((q, i) => {
            const answer = claim.answers.find((a) => a.id === q.id)?.answer ?? "";
            const r = claim.evaluation?.results.find((x) => x.id === q.id);
            return (
              <Card key={q.id} className="p-4">
                <div className="mb-2 flex items-start justify-between gap-3">
                  <p className="text-[13px] text-zinc-500">
                    {i + 1}. {q.question}
                  </p>
                  {r && <Pill tone={VERDICT[r.verdict][1]}>{VERDICT[r.verdict][0]}</Pill>}
                </div>
                <p className="text-sm font-medium">&ldquo;{answer}&rdquo;</p>
                <p className="mt-2 border-t border-zinc-100 pt-2 text-[13px] text-zinc-500">
                  You recorded: <span className="text-zinc-800">{q.expected || "nothing specific"}</span>
                </p>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Status({ icon, title, body, tone, children }: { icon: ReactNode; title: string; body: string; tone?: "green"; children?: ReactNode }) {
  return (
    <Card className={`rise flex gap-4 p-5 sm:p-6 ${tone === "green" ? "border-emerald-200 bg-emerald-50/40" : ""}`}>
      <div className="shrink-0">{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        <p className="mt-1 text-sm leading-relaxed text-zinc-600">{body}</p>
        {children}
      </div>
    </Card>
  );
}
