"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Camera, Check, ImagePlus, Lock, LoaderCircle, Plus, X, Eye } from "lucide-react";
import { analyzeReport, confirmReport } from "@/app/actions/reports";
import { CAMPUS, CUSTODY_POINTS } from "@/lib/campus";
import { CATEGORIES, type ItemProfile, type Kind } from "@/lib/types";
import { Button, Card, cx } from "./ui";

type Phase = "input" | "analyzing" | "review" | "submitting";

function nowLocal() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

type EventOption = { id: string; name: string; venue: string | null; custody: string | null };

export function ReportForm({ kind, events = [], initialSpace = "campus" }: { kind: Kind; events?: EventOption[]; initialSpace?: string }) {
  const router = useRouter();
  const lost = kind === "lost";
  const [phase, setPhase] = useState<Phase>("input");
  const [error, setError] = useState<string | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [when, setWhen] = useState(nowLocal());
  const [spaceId, setSpaceId] = useState(initialSpace);
  const event = events.find((e) => e.id === spaceId) ?? null;
  const [custody, setCustody] = useState(event?.custody ?? CUSTODY_POINTS[0]);
  const custodyOptions = event?.custody ? [event.custody, ...CUSTODY_POINTS] : CUSTODY_POINTS;
  const [location, setLocation] = useState(event?.venue ?? "");

  function pickSpace(id: string) {
    setSpaceId(id);
    const e = events.find((x) => x.id === id);
    if (e?.venue) setLocation(e.venue);
    setCustody(e?.custody ?? CUSTODY_POINTS[0]);
  }

  const [profile, setProfile] = useState<ItemProfile | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [source, setSource] = useState("rules");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function pick(f: File | undefined) {
    if (!f || !f.type.startsWith("image/")) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  async function analyze() {
    setError(null);
    if (!location) return setError("Pick where it was " + (lost ? "lost." : "found."));
    if (!file && text.trim().length < 3) return setError(lost ? "Add a photo or describe the item." : "Add a photo of the item.");
    setPhase("analyzing");
    const fd = new FormData();
    fd.set("kind", kind);
    fd.set("text", text);
    if (file) fd.set("photo", file);
    const res = await analyzeReport(fd);
    if (!res.ok) {
      setError(res.error);
      return setPhase("input");
    }
    setProfile(res.profile);
    setImageUrl(res.imageUrl);
    setSource(res.source);
    setPhase("review");
  }

  async function submit() {
    if (!profile) return;
    setPhase("submitting");
    try {
      const id = await confirmReport({
        kind,
        profile,
        location,
        occurredAt: new Date(when).toISOString(),
        custody: lost ? undefined : custody,
        imageUrl,
        source,
        spaceId,
      });
      router.push(`/items/${id}?new=1`);
    } catch (e) {
      setError((e as Error).message);
      setPhase("review");
    }
  }

  // ---------- Step 1: photo + words ----------
  if (phase === "input" || phase === "analyzing") {
    const busy = phase === "analyzing";
    return (
      <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}
          className={cx(
            "group relative flex aspect-[4/3] flex-col items-center justify-center overflow-hidden rounded-xl border bg-white transition",
            preview ? "border-zinc-200" : "border-dashed border-zinc-300 hover:border-zinc-400 hover:bg-zinc-50"
          )}
        >
          {preview ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="" className="size-full object-cover" />
              <span className="absolute bottom-3 right-3 rounded-lg bg-white/90 px-2.5 py-1 text-xs font-medium shadow-sm backdrop-blur">Change photo</span>
            </>
          ) : (
            <>
              <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 group-hover:bg-zinc-200">
                {lost ? <ImagePlus className="size-5" /> : <Camera className="size-5" />}
              </span>
              <span className="text-sm font-medium">{lost ? "Add a photo" : "Take a photo of the item"}</span>
              <span className="mt-1 text-[13px] text-zinc-500">{lost ? "Optional: an old photo or a similar one from the web works" : "That's usually all we need"}</span>
            </>
          )}
          <input ref={inputRef} type="file" accept="image/*" capture={lost ? undefined : "environment"} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
        </button>

        <div className="space-y-5">
          <div>
            <label className="label">{lost ? "Describe it" : "Anything to add?"} {!lost && <span className="font-normal text-zinc-400">(optional)</span>}</label>
            <textarea
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="field resize-none"
              placeholder={lost ? "e.g. Black Milton steel bottle, green leaf sticker near the bottom, small dent on the lid" : "e.g. Was lying on the second-floor reading table"}
            />
          </div>

          {events.length > 0 && (
            <div>
              <label className="label">{initialSpace !== "campus" ? "Reporting to" : "Were you at one of these events?"}</label>
              <div className="flex flex-wrap gap-1.5">
                {[{ id: "campus", name: initialSpace !== "campus" ? "Campus office" : "No" }, ...events].map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => pickSpace(e.id)}
                    className={cx(
                      "rounded-full border px-3 py-1.5 text-[13px] transition",
                      spaceId === e.id ? "border-accent bg-accent text-white" : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300"
                    )}
                  >
                    {e.name}
                  </button>
                ))}
              </div>
              {event && <p className="mt-1.5 text-[12px] text-zinc-500">The {event.name} organisers will handle this{lost ? "" : ` at ${event.custody ?? "the help desk"}`}.</p>}
            </div>
          )}

          <div>
            <label className="label">Where was it {lost ? "last seen" : "found"}?</label>
            <div className="flex flex-wrap gap-1.5">
              {CAMPUS.map((l) => (
                <button
                  key={l.key}
                  type="button"
                  onClick={() => setLocation(l.key)}
                  className={cx(
                    "rounded-full border px-3 py-1.5 text-[13px] transition",
                    location === l.key ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300"
                  )}
                >
                  {l.name}
                </button>
              ))}
            </div>
          </div>

          <div className={cx("grid gap-4", !lost && "sm:grid-cols-2")}>
            <div>
              <label className="label">{lost ? "When did you last have it?" : "When did you find it?"}</label>
              <input type="datetime-local" value={when} max={nowLocal()} onChange={(e) => setWhen(e.target.value)} className="field" />
            </div>
            {!lost && (
              <div>
                <label className="label">Where is it now?</label>
                <select value={custody} onChange={(e) => setCustody(e.target.value)} className="field">
                  {custodyOptions.map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>
            )}
          </div>

          {error && <p className="text-[13px] text-rose-600">{error}</p>}

          <Button size="lg" className="w-full" onClick={analyze} disabled={busy}>
            {busy ? <><LoaderCircle className="size-4 animate-spin" /> Reading {file ? "photo" : "description"}…</> : "Continue"}
          </Button>
          <p className="text-center text-xs text-zinc-400">You&apos;ll review everything before it&apos;s submitted.</p>
        </div>
      </div>
    );
  }

  // ---------- Step 2: review what the Intake Agent extracted ----------
  if (!profile) return null;
  const set = <K extends keyof ItemProfile>(k: K, v: ItemProfile[K]) => setProfile({ ...profile, [k]: v });

  if (phase === "submitting") return <Pipeline kind={kind} />;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
      <div className="space-y-4">
        <div className="aspect-[4/3] overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center text-[13px] text-zinc-400">No photo</div>
          )}
        </div>
        {profile.missing_info.length > 0 && <Suggestions questions={profile.missing_info} onAdd={(t) => set("private_features", [...profile.private_features, t])} />}
      </div>

      <div className="space-y-5">
        <div className="flex items-center gap-2 text-[13px] text-zinc-500">
          <Check className="size-4 text-emerald-600" />
          {source === "ai" ? `We read your ${file ? "photo and description" : "description"}. Check the details below.` : "We filled in what we could. Check the details below."}
        </div>

        <div>
          <label className="label">Item</label>
          <input value={profile.title} onChange={(e) => set("title", e.target.value)} className="field text-[15px] font-medium" />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="label">Category</label>
            <select value={profile.category} onChange={(e) => set("category", e.target.value)} className="field">
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Colour</label>
            <input value={profile.color ?? ""} onChange={(e) => set("color", e.target.value || null)} className="field" placeholder="–" />
          </div>
          <div>
            <label className="label">Brand</label>
            <input value={profile.brand ?? ""} onChange={(e) => set("brand", e.target.value || null)} className="field" placeholder="Unknown" />
          </div>
        </div>

        <Chips
          label="Visible details"
          hint="Shown in listings"
          icon={<Eye className="size-3.5" />}
          items={profile.public_features}
          onChange={(v) => set("public_features", v)}
        />
        <Chips
          label="Identifying details"
          hint={lost ? "Private: used to confirm a match is yours" : "Hidden from everyone: we ask claimants about these"}
          icon={<Lock className="size-3.5" />}
          items={profile.private_features}
          onChange={(v) => set("private_features", v)}
          strong
        />

        {error && <p className="text-[13px] text-rose-600">{error}</p>}
        <div className="flex gap-2 pt-2">
          <Button variant="secondary" size="lg" onClick={() => setPhase("input")}>Back</Button>
          <Button size="lg" className="flex-1" onClick={submit}>{lost ? "Submit report" : "Turn it in"}</Button>
        </div>
      </div>
    </div>
  );
}

function Chips({ label, hint, icon, items, onChange, strong }: { label: string; hint: string; icon: React.ReactNode; items: string[]; onChange: (v: string[]) => void; strong?: boolean }) {
  const [draft, setDraft] = useState("");
  const add = () => { if (draft.trim()) { onChange([...items, draft.trim()]); setDraft(""); } };
  return (
    <div className={cx("rounded-xl border p-4", strong ? "border-zinc-900/10 bg-zinc-50" : "border-zinc-200 bg-white")}>
      <div className="mb-3 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[13px] font-medium">{icon}{label}</span>
        <span className="text-[11px] text-zinc-500">{hint}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {items.map((f, i) => (
          <span key={i} className="flex items-center gap-1 rounded-md border border-zinc-200 bg-white py-1 pl-2.5 pr-1 text-[13px]">
            {f}
            <button onClick={() => onChange(items.filter((_, j) => j !== i))} className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label="Remove">
              <X className="size-3" />
            </button>
          </span>
        ))}
        <span className="flex items-center rounded-md border border-dashed border-zinc-300 bg-white">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
            placeholder="Add detail"
            className="w-32 bg-transparent px-2.5 py-1 text-[13px] placeholder:text-zinc-400"
          />
          <button onClick={add} className="px-1.5 text-zinc-400 hover:text-zinc-700" aria-label="Add"><Plus className="size-3.5" /></button>
        </span>
      </div>
    </div>
  );
}

function Suggestions({ questions, onAdd }: { questions: string[]; onAdd: (t: string) => void }) {
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [done, setDone] = useState<Record<number, boolean>>({});
  return (
    <Card className="border-amber-200/70 bg-amber-50/40 p-4">
      <p className="text-[13px] font-medium text-amber-900">Improve your chances</p>
      <p className="mb-3 mt-0.5 text-[12px] text-amber-800/70">These details help us tell your item apart from look-alikes.</p>
      <div className="space-y-2">
        {questions.map((q, i) =>
          done[i] ? (
            <p key={i} className="flex items-center gap-1.5 text-[13px] text-emerald-700"><Check className="size-3.5" /> Added</p>
          ) : (
            <div key={i}>
              <p className="mb-1 text-[13px] text-zinc-700">{q}</p>
              <div className="flex gap-1.5">
                <input
                  value={answers[i] ?? ""}
                  onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })}
                  className="field h-8 py-1"
                  placeholder="Your answer"
                />
                <Button variant="secondary" size="sm" onClick={() => { if (answers[i]?.trim()) { onAdd(answers[i].trim()); setDone({ ...done, [i]: true }); } }}>Add</Button>
              </div>
            </div>
          )
        )}
      </div>
    </Card>
  );
}

/** Shown while the server runs Intake → Matching → notifications. */
function Pipeline({ kind }: { kind: Kind }) {
  const steps = [
    ["Intake Agent", "Saving a structured profile; identifying details stay hidden"],
    ["Matching Agent", `Comparing against every open ${kind === "lost" ? "found" : "lost"} report: photos, details, time and place`],
    ["Verification Agent", "Preparing ownership questions from hidden details"],
    ["Notifications", kind === "lost" ? "Setting up alerts for you" : "Alerting possible owners"],
  ];
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => Math.min(x + 1, steps.length - 1)), 1400);
    return () => clearInterval(t);
  }, [steps.length]);
  return (
    <Card className="mx-auto max-w-lg p-6">
      <p className="mb-5 text-sm font-medium">Working on your report…</p>
      <ol className="space-y-4">
        {steps.map(([name, desc], j) => (
          <li key={name} className={cx("flex gap-3 transition-opacity", j > i && "opacity-35")}>
            <span className={cx("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full", j < i ? "bg-emerald-600 text-white" : "border border-zinc-300")}>
              {j < i ? <Check className="size-3" /> : j === i ? <LoaderCircle className="size-3 animate-spin text-zinc-500" /> : null}
            </span>
            <span>
              <span className="block text-[13px] font-medium">{name}</span>
              <span className="block text-[12px] text-zinc-500">{desc}</span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}
