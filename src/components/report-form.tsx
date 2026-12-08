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

/** Reports always go to the signed-in user's space; `venue` and `helpDesk` come from that space and only prefill the form. */
export function ReportForm({ kind, venue = null, helpDesk = null }: { kind: Kind; venue?: string | null; helpDesk?: string | null }) {
  const router = useRouter();
  const lost = kind === "lost";
  const [phase, setPhase] = useState<Phase>("input");
  const [error, setError] = useState<string | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [when, setWhen] = useState(nowLocal());
  const custodyOptions = helpDesk ? [helpDesk, ...CUSTODY_POINTS.filter((c) => c !== helpDesk)] : CUSTODY_POINTS;
  const [custody, setCustody] = useState(custodyOptions[0]);
  const [location, setLocation] = useState(venue && CAMPUS.some((l) => l.key === venue) ? venue : "");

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
            "group relative flex aspect-[4/3] flex-col items-center justify-center overflow-hidden border-2 border-ink bg-white transition",
            preview ? "" : "border-dashed hover:bg-accent-soft"
          )}
        >
          {preview ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="" className="size-full object-cover" />
              <span className="meta absolute bottom-3 right-3 border-2 border-ink bg-white px-2 py-1">Change photo</span>
            </>
          ) : (
            <>
              <span className="mb-3 flex size-14 items-center justify-center border-2 border-ink bg-accent text-ink">
                {lost ? <ImagePlus className="size-5" /> : <Camera className="size-5" />}
              </span>
              <span className="text-[17px] font-bold">{lost ? "Add a photo" : "Take a photo of the item"}</span>
              <span className="mt-1 px-4 text-center text-[14px] text-muted">{lost ? "Optional: an old photo or a similar one from the web works" : "That's usually all we need"}</span>
            </>
          )}
          <input ref={inputRef} type="file" accept="image/*" capture={lost ? undefined : "environment"} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
        </button>

        <div className="space-y-5">
          <div>
            <label className="label">{lost ? "Describe it" : "Anything to add?"} {!lost && <span className="normal-case tracking-normal">(optional)</span>}</label>
            <textarea
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="field resize-none"
              placeholder={lost ? "e.g. Black Milton steel bottle, green leaf sticker near the bottom, small dent on the lid" : "e.g. Was lying on the second-floor reading table"}
            />
          </div>

          <div>
            <label className="label">Where was it {lost ? "last seen" : "found"}?</label>
            <div className="flex flex-wrap gap-2">
              {CAMPUS.map((l) => (
                <button
                  key={l.key}
                  type="button"
                  onClick={() => setLocation(l.key)}
                  aria-pressed={location === l.key}
                  className={cx(
                    "min-h-11 border-2 border-ink px-3 text-[14px] font-bold transition",
                    location === l.key ? "bg-ink text-white" : "bg-white text-ink hover:bg-accent-soft"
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

          {error && <p className="text-[14px] font-bold text-danger">{error}</p>}

          <Button size="lg" variant="lime" className="w-full" onClick={analyze} disabled={busy}>
            {busy ? <><LoaderCircle className="size-4 animate-spin" /> Reading {file ? "photo" : "description"}…</> : "Continue"}
          </Button>
          <p className="meta text-center text-muted">You&apos;ll review everything before it&apos;s submitted.</p>
        </div>
      </div>
    );
  }

  // ---------- Step 2: review what the Intake Agent extracted ----------
  if (!profile) return null;
  const set = <K extends keyof ItemProfile>(k: K, v: ItemProfile[K]) => setProfile({ ...profile, [k]: v });

  const saving = phase === "submitting";

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
      <div className="space-y-4">
        <div className="aspect-[4/3] overflow-hidden border-2 border-ink bg-ground">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="size-full object-cover" />
          ) : (
            <div className="meta flex size-full items-center justify-center text-muted">No photo</div>
          )}
        </div>
        {profile.missing_info.length > 0 && <Suggestions questions={profile.missing_info} onAdd={(t) => set("private_features", [...profile.private_features, t])} />}
      </div>

      <div className="space-y-5">
        <div className="flex items-center gap-2 text-[14px] text-muted">
          <Check className="size-4 shrink-0 border-2 border-ink bg-accent text-ink" strokeWidth={3} />
          {source === "ai" ? `We read your ${file ? "photo and description" : "description"}. Check the details below.` : "We filled in what we could. Check the details below."}
        </div>

        <div>
          <label className="label">Item</label>
          <input value={profile.title} onChange={(e) => set("title", e.target.value)} className="field text-[17px] font-bold" />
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
          hint="Used for matching"
          icon={<Eye className="size-3.5" />}
          items={profile.public_features}
          onChange={(v) => set("public_features", v)}
        />
        <Chips
          label="Identifying details"
          hint={lost ? "Private: used to confirm a match is yours" : "Hidden: we ask the owner about these"}
          icon={<Lock className="size-3.5" />}
          items={profile.private_features}
          onChange={(v) => set("private_features", v)}
          strong
        />

        {error && <p className="text-[14px] font-bold text-danger">{error}</p>}
        <div className="flex gap-2 pt-2">
          <Button variant="secondary" size="lg" onClick={() => setPhase("input")} disabled={saving}>Back</Button>
          <Button size="lg" variant="lime" className="flex-1" onClick={submit} disabled={saving}>
            {saving ? <><LoaderCircle className="size-4 animate-spin" /> Saving…</> : lost ? "Submit report" : "Turn it in"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Chips({ label, hint, icon, items, onChange, strong }: { label: string; hint: string; icon: React.ReactNode; items: string[]; onChange: (v: string[]) => void; strong?: boolean }) {
  const [draft, setDraft] = useState("");
  const add = () => { if (draft.trim()) { onChange([...items, draft.trim()]); setDraft(""); } };
  return (
    <div className={cx("border-2 border-ink p-4", strong ? "border-dashed bg-white" : "bg-white")}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="flex items-center gap-1.5 text-[14px] font-bold">{icon}{label}</span>
        <span className="meta text-right text-muted">{hint}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {items.map((f, i) => (
          <span key={i} className="flex min-h-9 items-center gap-1 border-2 border-ink bg-white pl-2.5 pr-0.5 text-[14px]">
            {f}
            <button onClick={() => onChange(items.filter((_, j) => j !== i))} className="flex size-8 items-center justify-center hover:bg-ink hover:text-white" aria-label={`Remove ${f}`}>
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        <span className="flex min-h-9 items-center border-2 border-dashed border-ink bg-white">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
            placeholder="Add detail"
            className="w-32 bg-transparent px-2.5 py-1 text-[14px] placeholder:text-muted"
          />
          <button onClick={add} className="flex size-8 items-center justify-center hover:bg-ink hover:text-white" aria-label="Add detail"><Plus className="size-3.5" /></button>
        </span>
      </div>
    </div>
  );
}

function Suggestions({ questions, onAdd }: { questions: string[]; onAdd: (t: string) => void }) {
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [done, setDone] = useState<Record<number, boolean>>({});
  return (
    <Card className="border-dashed p-4">
      <p className="meta">Improve your chances</p>
      <p className="mb-3 mt-1 text-[14px] text-muted">These details help us tell your item apart from look-alikes.</p>
      <div className="space-y-2">
        {questions.map((q, i) =>
          done[i] ? (
            <p key={i} className="flex items-center gap-1.5 text-[14px] font-bold"><Check className="size-4 border-2 border-ink bg-accent" strokeWidth={3} /> Added</p>
          ) : (
            <div key={i}>
              <p className="mb-1 text-[14px]">{q}</p>
              <div className="flex gap-1.5">
                <input
                  value={answers[i] ?? ""}
                  onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })}
                  className="field"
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
