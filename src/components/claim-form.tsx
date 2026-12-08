"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, Lock } from "lucide-react";
import { answerClaim, claimItem } from "@/app/actions/claims";
import { Button } from "./ui";

export function ClaimButton({ foundId, label = "This is mine", size = "lg" as const }: { foundId: string; label?: string; size?: "md" | "lg" }) {
  const [pending, start] = useTransition();
  return (
    <Button size={size} className="w-full" disabled={pending} onClick={() => start(() => claimItem(foundId))}>
      {pending ? <><LoaderCircle className="size-4 animate-spin" /> Preparing questions…</> : label}
    </Button>
  );
}

export function ClaimForm({ claimId, questions }: { claimId: string; questions: { id: string; question: string }[] }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const filled = questions.every((q) => (answers[q.id] ?? "").trim().length > 0);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(() => answerClaim(claimId, questions.map((q) => ({ id: q.id, answer: answers[q.id] ?? "" }))));
      }}
      className="space-y-5"
    >
      {questions.map((q, i) => (
        <div key={q.id}>
          <label className="label">
            <span className="mr-1.5 text-zinc-400">{i + 1}.</span>
            {q.question}
          </label>
          <textarea
            rows={2}
            className="field resize-none"
            value={answers[q.id] ?? ""}
            onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
            placeholder="Be as specific as you can"
          />
        </div>
      ))}
      <Button size="lg" className="w-full" disabled={!filled || pending}>
        {pending ? <><LoaderCircle className="size-4 animate-spin" /> Checking your answers…</> : "Submit answers"}
      </Button>
      <p className="flex items-center justify-center gap-1.5 text-[12px] text-zinc-400">
        <Lock className="size-3" /> Answers are compared with details only the finder recorded. A staff member makes the final call.
      </p>
    </form>
  );
}
