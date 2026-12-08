import Link from "next/link";
import clsx from "clsx";
import {
  Backpack, BookOpen, CreditCard, CupSoda, KeyRound, Package, Shirt, Smartphone, Wallet, Watch, Lock,
  type LucideIcon,
} from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import type { ClaimStatus, ItemStatus, MatchState } from "@/lib/types";

export const cx = clsx;

// ---------- Buttons ----------
const btn = {
  primary: "bg-zinc-900 text-white hover:bg-zinc-800 disabled:bg-zinc-300",
  secondary: "bg-white text-zinc-900 border border-zinc-200 hover:bg-zinc-50 disabled:text-zinc-400",
  ghost: "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900",
  danger: "bg-white text-rose-600 border border-rose-200 hover:bg-rose-50",
  success: "bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-emerald-300",
};
const size = { sm: "h-8 px-3 text-[13px]", md: "h-10 px-4 text-sm", lg: "h-12 px-5 text-[15px]" };

type BtnProps = { variant?: keyof typeof btn; size?: keyof typeof size };
export function Button({ variant = "primary", size: s = "md", className, ...p }: BtnProps & ComponentProps<"button">) {
  return (
    <button
      className={cx("inline-flex items-center justify-center gap-2 rounded-lg font-medium transition active:scale-[.98] disabled:cursor-not-allowed", btn[variant], size[s], className)}
      {...p}
    />
  );
}
export function ButtonLink({ variant = "primary", size: s = "md", className, ...p }: BtnProps & ComponentProps<typeof Link>) {
  return <Link className={cx("inline-flex items-center justify-center gap-2 rounded-lg font-medium transition", btn[variant], size[s], className)} {...p} />;
}

// ---------- Surfaces ----------
export function Card({ className, ...p }: ComponentProps<"div">) {
  return <div className={cx("rounded-xl border border-zinc-200 bg-white", className)} {...p} />;
}

export function PageHeader({ title, sub, action, back }: { title: ReactNode; sub?: ReactNode; action?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-8">
      {back && (
        <Link href={back.href} className="mb-3 inline-block text-[13px] text-zinc-500 hover:text-zinc-900">
          ← {back.label}
        </Link>
      )}
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {sub && <p className="mt-1 text-sm text-zinc-500">{sub}</p>}
        </div>
        {action}
      </div>
    </div>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="text-[13px] font-medium uppercase tracking-wider text-zinc-500">{children}</h2>
      {aside}
    </div>
  );
}

export function Empty({ icon: Icon = Package, title, sub, action }: { icon?: LucideIcon; title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-zinc-200 px-6 py-12 text-center">
      <Icon className="mb-3 size-6 text-zinc-300" />
      <p className="text-sm font-medium">{title}</p>
      {sub && <p className="mt-1 max-w-xs text-[13px] text-zinc-500">{sub}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ---------- Pills ----------
const tones = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
  amber: "bg-amber-50 text-amber-700 ring-amber-600/15",
  red: "bg-rose-50 text-rose-700 ring-rose-600/15",
  blue: "bg-blue-50 text-blue-700 ring-blue-600/15",
  zinc: "bg-zinc-100 text-zinc-600 ring-zinc-500/10",
};
export function Pill({ tone = "zinc", children, dot }: { tone?: keyof typeof tones; children: ReactNode; dot?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", tones[tone])}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export const MATCH_STATE: Record<MatchState, { label: string; tone: keyof typeof tones; hint: string }> = {
  strong: { label: "Strong match", tone: "green", hint: "Key details agree and nothing conflicts" },
  possible: { label: "Possible match", tone: "amber", hint: "Looks right, but some details need confirming" },
  weak: { label: "Weak match", tone: "zinc", hint: "Only a few details agree" },
  rejected: { label: "Ruled out", tone: "red", hint: "Looks similar, but the evidence conflicts" },
};
export function MatchBadge({ state }: { state: MatchState }) {
  return <Pill tone={MATCH_STATE[state].tone} dot>{MATCH_STATE[state].label}</Pill>;
}

const ITEM_STATUS: Record<ItemStatus, [string, keyof typeof tones]> = {
  open: ["Searching", "zinc"],
  matched: ["Match found", "blue"],
  claimed: ["Ready for pickup", "amber"],
  recovered: ["Recovered", "green"],
  closed: ["Closed", "zinc"],
};
export function ItemStatusPill({ status, kind }: { status: ItemStatus; kind?: "lost" | "found" }) {
  const [label, tone] = ITEM_STATUS[status];
  return <Pill tone={tone}>{kind === "found" && status === "open" ? "Waiting for owner" : label}</Pill>;
}

export const CLAIM_STATUS: Record<ClaimStatus, [string, keyof typeof tones]> = {
  awaiting_location: ["Confirm where you lost it", "blue"],
  awaiting_answers: ["Answer questions", "blue"],
  finder_review: ["Waiting for the finder", "amber"],
  connected: ["Connected: arrange pickup", "green"],
  returned: ["Returned", "green"],
  review: ["Under review", "amber"],
  escalated: ["Needs admin review", "red"],
  approved: ["Approved: collect item", "green"],
  rejected: ["Not approved", "zinc"],
  recovered: ["Recovered", "green"],
};
export function ClaimStatusPill({ status }: { status: ClaimStatus }) {
  const [label, tone] = CLAIM_STATUS[status];
  return <Pill tone={tone}>{label}</Pill>;
}

// ---------- Item visuals ----------
const CATEGORY_ICON: Record<string, LucideIcon> = {
  Electronics: Smartphone, Bottles: CupSoda, Bags: Backpack, Accessories: Watch, "ID & Cards": CreditCard,
  Wallets: Wallet, Keys: KeyRound, "Books & Stationery": BookOpen, Clothing: Shirt, Other: Package,
};
export function CategoryIcon({ category, className }: { category: string; className?: string }) {
  const Icon = CATEGORY_ICON[category] ?? Package;
  return <Icon className={className} strokeWidth={1.5} />;
}

/** Photo, or a calm icon tile when there's no photo. `hidden` blurs it for public views. */
export function ItemPhoto({ src, category, hidden, className }: { src: string | null; category: string; hidden?: boolean; className?: string }) {
  return (
    <div className={cx("relative overflow-hidden bg-zinc-100", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className={cx("size-full object-cover", hidden && "scale-110 blur-xl")} />
      ) : (
        <div className="flex size-full items-center justify-center bg-gradient-to-br from-zinc-50 to-zinc-100">
          <CategoryIcon category={category} className="size-1/3 max-h-12 max-w-12 text-zinc-300" />
        </div>
      )}
      {hidden && src && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="flex items-center gap-1 rounded-full bg-white/85 px-2 py-1 text-[11px] font-medium text-zinc-600 backdrop-blur">
            <Lock className="size-3" /> Photo hidden
          </span>
        </div>
      )}
    </div>
  );
}

// ---------- Score bars: the transparent breakdown ----------
export function ScoreBar({ label, value, muted }: { label: string; value: number | null; muted?: boolean }) {
  return (
    <div className="grid grid-cols-[88px_1fr_32px] items-center gap-3 text-[13px]">
      <span className="text-zinc-500">{label}</span>
      <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100">
        {value !== null && (
          <div
            className={cx("h-full rounded-full", muted ? "bg-zinc-300" : value >= 0.75 ? "bg-emerald-500" : value >= 0.45 ? "bg-amber-400" : "bg-rose-400")}
            style={{ width: `${Math.max(4, value * 100)}%` }}
          />
        )}
      </div>
      <span className="text-right font-mono text-xs tabular-nums text-zinc-500">{value === null ? "–" : Math.round(value * 100)}</span>
    </div>
  );
}
