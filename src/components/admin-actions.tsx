"use client";

import { useState, useTransition } from "react";
import { LoaderCircle } from "lucide-react";
import { adminDecide, adminDismissMatch, adminHandover } from "@/app/actions/claims";
import { Button } from "./ui";

export function DecideClaim({ claimId, defaultInstructions, recommendation }: { claimId: string; defaultInstructions: string; recommendation: string }) {
  const [text, setText] = useState(defaultInstructions);
  const [pending, start] = useTransition();
  const [which, setWhich] = useState<"approve" | "reject" | null>(null);
  const go = (d: "approve" | "reject") => { setWhich(d); start(() => adminDecide(claimId, d, d === "approve" ? text : undefined)); };
  return (
    <div className="space-y-3">
      <label className="label">Collection instructions (sent on approval)</label>
      <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} className="field resize-none" />
      <div className="flex gap-2">
        <Button variant="danger" className="flex-1" disabled={pending} onClick={() => go("reject")}>
          {pending && which === "reject" && <LoaderCircle className="size-4 animate-spin" />} Reject claim
        </Button>
        <Button variant={recommendation === "reject" ? "secondary" : "success"} className="flex-1" disabled={pending} onClick={() => go("approve")}>
          {pending && which === "approve" && <LoaderCircle className="size-4 animate-spin" />} Approve &amp; notify
        </Button>
      </div>
    </div>
  );
}

export function HandoverForm({ claimId, claimantName }: { claimId: string; claimantName: string }) {
  const [pending, start] = useTransition();
  return (
    <form action={(fd) => start(() => adminHandover(claimId, fd))} className="space-y-3">
      <div>
        <label className="label">Received by</label>
        <input name="received_by" defaultValue={claimantName} required className="field" />
      </div>
      <label className="flex items-center gap-2 text-[13px] text-zinc-700">
        <input type="checkbox" name="id_checked" defaultChecked className="size-4 accent-zinc-900" /> College ID checked
      </label>
      <input name="notes" placeholder="Notes (optional)" className="field" />
      <Button variant="success" className="w-full" disabled={pending}>
        {pending && <LoaderCircle className="size-4 animate-spin" />} Record handover &amp; mark recovered
      </Button>
    </form>
  );
}

export function DismissMatch({ matchId }: { matchId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="secondary" size="sm" disabled={pending} onClick={() => start(() => adminDismissMatch(matchId))}>
      Dismiss match
    </Button>
  );
}
