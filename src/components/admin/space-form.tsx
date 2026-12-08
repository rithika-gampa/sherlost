"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { createSpace, updateSpace, type SpaceFormState } from "@/app/actions/spaces";
import { CAMPUS } from "@/lib/campus";
import type { Space } from "@/lib/types";
import { Button, cx } from "@/components/ui";

/** datetime-local value in the browser's own time zone. */
const local = (d: Date) => {
  const x = new Date(d);
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 16);
};

/**
 * Create (no `space`) or edit a space. The kind is chosen once, at creation.
 */
export function SpaceForm({
  space,
  campuses,
  defaults,
}: {
  space?: Space;
  campuses: Pick<Space, "id" | "name">[];
  defaults?: { kind?: Space["kind"]; parent_id?: string };
}) {
  const [kind, setKind] = useState<Space["kind"]>(space?.kind ?? defaults?.kind ?? "campus");
  const action = space ? updateSpace.bind(null, space.id) : createSpace;
  const [state, submit, pending] = useActionState<SpaceFormState, FormData>(async (prev, fd) => {
    // datetime-local has no zone: send ISO from the browser.
    for (const k of ["starts_at", "ends_at"]) {
      const v = String(fd.get(k) ?? "");
      if (v) fd.set(k, new Date(v).toISOString());
    }
    return action(prev, fd);
  }, null);

  // Dates render after mount so they use the admin's time zone, not the server's.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const now = new Date();
  now.setMinutes(0, 0, 0);
  const startDefault = mounted ? local(space?.starts_at ? new Date(space.starts_at) : now) : undefined;
  const endDefault = mounted ? local(space?.ends_at ? new Date(space.ends_at) : new Date(+now + 8 * 36e5)) : undefined;

  const saved = state !== null && !state.error;

  return (
    <form
      // onSubmit rather than action: React resets uncontrolled forms after an action, which would wipe the fields on an error.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => submit(fd));
      }}
      className="space-y-5"
    >
      {space ? (
        <input type="hidden" name="kind" value={space.kind} />
      ) : (
        <fieldset>
          <legend className="label">Type</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["campus", "event"] as const).map((k) => (
              <label
                key={k}
                className={cx(
                  "cursor-pointer rounded-lg border px-3 py-2.5 text-sm transition",
                  kind === k ? "border-zinc-900 bg-zinc-50" : "border-zinc-200 hover:border-zinc-300",
                )}
              >
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
                <span className="font-medium">{k === "campus" ? "Campus" : "Event"}</span>
                <span className="mt-0.5 block text-[12px] text-zinc-500">{k === "campus" ? "Always open" : "Runs between two dates"}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div>
        <label className="label" htmlFor="name">Name</label>
        <input id="name" name="name" required minLength={2} maxLength={80} defaultValue={space?.name} placeholder={kind === "event" ? "e.g. HackFest 2026" : "e.g. Main campus"} className="field" />
      </div>

      {kind === "event" && (
        <>
          <div>
            <label className="label" htmlFor="parent_id">Inside campus <span className="font-normal text-zinc-400">(optional)</span></label>
            <select id="parent_id" name="parent_id" defaultValue={space?.parent_id ?? defaults?.parent_id ?? ""} className="field">
              <option value="">None</option>
              {campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <p className="mt-1 text-[12px] text-zinc-400">Reports at the event are also matched with that campus.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="starts_at">Starts</label>
              <input id="starts_at" type="datetime-local" name="starts_at" required defaultValue={startDefault} className="field" />
            </div>
            <div>
              <label className="label" htmlFor="ends_at">Ends</label>
              <input id="ends_at" type="datetime-local" name="ends_at" required defaultValue={endDefault} className="field" />
            </div>
          </div>
        </>
      )}

      <div>
        <label className="label" htmlFor="venue">Venue {kind === "campus" && <span className="font-normal text-zinc-400">(optional)</span>}</label>
        <select id="venue" name="venue" defaultValue={space?.venue ?? (kind === "event" ? "auditorium" : "")} className="field" key={kind}>
          {kind === "campus" && <option value="">None</option>}
          {CAMPUS.map((l) => <option key={l.key} value={l.key}>{l.name}</option>)}
        </select>
      </div>

      <div>
        <label className="label" htmlFor="custody">Help desk <span className="font-normal text-zinc-400">(where found items are kept)</span></label>
        <input id="custody" name="custody" maxLength={200} defaultValue={space?.custody ?? ""} placeholder={kind === "event" ? "e.g. Registration desk, foyer" : "e.g. Lost & Found Office, Admin Block"} className="field" />
      </div>

      {state?.error && <p className="text-[13px] text-rose-600">{state.error}</p>}
      <div className="flex items-center gap-3">
        <Button disabled={pending}>
          {pending && <LoaderCircle className="size-4 animate-spin" />}
          {space ? "Save changes" : "Create space and QR code"}
        </Button>
        {space && saved && !pending && <span className="text-[13px] text-emerald-600">Saved</span>}
      </div>
    </form>
  );
}
