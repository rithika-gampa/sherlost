"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle, Lock } from "lucide-react";
import { finderDecideAction, markReturnedAction, startClaimAction, submitAnswersAction, submitLocationAction, type ActionResult } from "@/app/actions/claims";
import { CAMPUS } from "@/lib/campus";
import { Button, cx } from "./ui";

/** Runs a server action, shows its error, refreshes the page on success. */
function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<ActionResult>) => {
    setError(null);
    start(async () => {
      const res = await fn();
      if (res && !res.ok) setError(res.error);
      else router.refresh();
    });
  };
  return { pending, error, run };
}

const Err = ({ msg }: { msg: string | null }) => (msg ? <p className="text-center text-[13px] text-rose-600">{msg}</p> : null);
const Spin = ({ label }: { label: string }) => (
  <>
    <LoaderCircle className="size-4 animate-spin" /> {label}
  </>
);

/** "Is this yours? Verify" (also the one retry after a failed location step). */
export function VerifyButton({ matchId, label = "Is this yours? Verify" }: { matchId: string; label?: string }) {
  const { pending, error, run } = useAction();
  return (
    <div className="space-y-2">
      <Button size="lg" className="w-full" disabled={pending} onClick={() => run(() => startClaimAction(matchId))}>
        {pending ? <Spin label="Starting…" /> : label}
      </Button>
      <Err msg={error} />
    </div>
  );
}

/** Step 1: where did you lose it? Up to 3 places, or "I'm not sure" + when you last had it. */
export function LocationStep({ claimId }: { claimId: string }) {
  const [places, setPlaces] = useState<string[]>([]);
  const [unsure, setUnsure] = useState(false);
  const [lastSeen, setLastSeen] = useState("");
  const { pending, error, run } = useAction();
  const toggle = (k: string) => {
    setUnsure(false);
    setPlaces((p) => (p.includes(k) ? p.filter((x) => x !== k) : p.length < 3 ? [...p, k] : p));
  };
  const ready = unsure ? !!lastSeen : places.length > 0;

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => submitLocationAction(claimId, unsure ? { places: [], unsure: true, last_seen_at: new Date(lastSeen).toISOString() } : { places, unsure: false }));
      }}
    >
      <div>
        <p className="label">Where did you lose it?</p>
        <p className="mb-3 text-[13px] text-zinc-500">Pick up to 3 places.</p>
        <div className="flex flex-wrap gap-2">
          {CAMPUS.map((l) => {
            const on = places.includes(l.key);
            return (
              <button
                key={l.key}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(l.key)}
                className={cx(
                  "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] transition",
                  on ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300",
                  !on && places.length >= 3 && "opacity-40"
                )}
              >
                {on && <Check className="size-3.5" />} {l.name}
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={unsure}
            onClick={() => {
              setUnsure((u) => !u);
              setPlaces([]);
            }}
            className={cx(
              "inline-flex h-9 items-center rounded-full border border-dashed px-3 text-[13px] transition",
              unsure ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 text-zinc-600 hover:border-zinc-400"
            )}
          >
            I&apos;m not sure
          </button>
        </div>
      </div>

      {unsure && (
        <div className="rise">
          <label className="label" htmlFor="last-seen">When did you last have it?</label>
          <input id="last-seen" type="datetime-local" className="field" value={lastSeen} max={localNow()} onChange={(e) => setLastSeen(e.target.value)} />
          <p className="mt-1.5 text-[12px] text-zinc-500">Without a place we&apos;ll ask one extra question.</p>
        </div>
      )}

      <Button size="lg" className="w-full" disabled={!ready || pending}>
        {pending ? <Spin label="Checking…" /> : "Continue"}
      </Button>
      <Err msg={error} />
    </form>
  );
}

function localNow() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

/** Step 2: hidden-detail questions. */
export function QuestionsStep({ claimId, questions }: { claimId: string; questions: { id: string; question: string }[] }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const { pending, error, run } = useAction();
  const filled = questions.every((q) => (answers[q.id] ?? "").trim().length > 0);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => submitAnswersAction(claimId, questions.map((q) => ({ id: q.id, answer: answers[q.id] ?? "" }))));
      }}
      className="space-y-5"
    >
      {questions.map((q, i) => (
        <div key={q.id}>
          <label className="label" htmlFor={`a-${q.id}`}>
            <span className="mr-1.5 text-zinc-400">{i + 1}.</span>
            {q.question}
          </label>
          <textarea
            id={`a-${q.id}`}
            rows={2}
            maxLength={500}
            className="field resize-none"
            value={answers[q.id] ?? ""}
            onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
            placeholder="Be as specific as you can"
          />
        </div>
      ))}
      <Button size="lg" className="w-full" disabled={!filled || pending}>
        {pending ? <Spin label="Checking your answers…" /> : "Submit answers"}
      </Button>
      <Err msg={error} />
      <p className="flex items-center justify-center gap-1.5 text-center text-[12px] text-zinc-400">
        <Lock className="size-3 shrink-0" /> Compared with details only the finder recorded. The finder makes the final call.
      </p>
    </form>
  );
}

/** Step 3 (finder): accept or decline. */
export function FinderDecision({ claimId }: { claimId: string }) {
  const { pending, error, run } = useAction();
  const [choice, setChoice] = useState<"accepted" | "declined" | null>(null);
  const go = (d: "accepted" | "declined") => {
    setChoice(d);
    run(() => finderDecideAction(claimId, d));
  };
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" size="lg" disabled={pending} onClick={() => go("declined")}>
          {pending && choice === "declined" ? <Spin label="Declining…" /> : "Decline"}
        </Button>
        <Button variant="success" size="lg" disabled={pending} onClick={() => go("accepted")}>
          {pending && choice === "accepted" ? <Spin label="Accepting…" /> : "Accept"}
        </Button>
      </div>
      <Err msg={error} />
    </div>
  );
}

export function MarkReturned({ claimId }: { claimId: string }) {
  const { pending, error, run } = useAction();
  const [sure, setSure] = useState(false);
  return (
    <div className="space-y-2">
      {sure ? (
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" disabled={pending} onClick={() => setSure(false)}>Not yet</Button>
          <Button variant="success" disabled={pending} onClick={() => run(() => markReturnedAction(claimId))}>
            {pending ? <Spin label="Saving…" /> : "Yes, it's returned"}
          </Button>
        </div>
      ) : (
        <Button variant="secondary" className="w-full" onClick={() => setSure(true)}>Mark as returned</Button>
      )}
      <Err msg={error} />
    </div>
  );
}

/** Re-fetch the server page every few seconds while waiting on the other person. */
export function AutoRefresh({ every = 5000 }: { every?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => !document.hidden && router.refresh(), every);
    return () => clearInterval(t);
  }, [router, every]);
  return null;
}
