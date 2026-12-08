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
// primary = ink, secondary = white with ink border, lime = the one main call to action on a screen.
const btn = {
  primary: "press bg-ink text-white hover:bg-[#222]",
  lime: "press bg-accent text-ink hover:bg-[#b8e61f]",
  secondary: "border-2 border-ink bg-white text-ink hover:bg-ground active:translate-x-[2px] active:translate-y-[2px]",
  ghost: "text-ink hover:bg-ink/5 underline-offset-4 hover:underline",
  danger: "border-2 border-danger bg-white text-danger hover:bg-danger hover:text-white",
  success: "press bg-accent text-ink hover:bg-[#b8e61f]",
};
const size = { sm: "min-h-10 px-3 text-[13px]", md: "min-h-11 px-4 text-[15px]", lg: "min-h-14 px-5 text-base" };
const btnBase =
  "inline-flex items-center justify-center gap-2 font-bold tracking-tight transition select-none " +
  "disabled:cursor-not-allowed disabled:border-ink/30 disabled:bg-ground disabled:text-muted disabled:shadow-none";

type BtnProps = { variant?: keyof typeof btn; size?: keyof typeof size };
export function Button({ variant = "primary", size: s = "md", className, ...p }: BtnProps & ComponentProps<"button">) {
  return <button className={cx(btnBase, btn[variant], size[s], className)} {...p} />;
}
export function ButtonLink({ variant = "primary", size: s = "md", className, ...p }: BtnProps & ComponentProps<typeof Link>) {
  return <Link className={cx(btnBase, btn[variant], size[s], className)} {...p} />;
}

// ---------- Surfaces ----------
/** Static surface: white with an ink border. Add `press` for a clickable card with the hard shadow. */
export function Card({ className, ...p }: ComponentProps<"div">) {
  return <div className={cx("border-2 border-ink bg-white", className)} {...p} />;
}

export function PageHeader({ title, sub, action, back }: { title: ReactNode; sub?: ReactNode; action?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-8">
      {back && (
        <Link href={back.href} className="meta mb-4 inline-flex min-h-11 items-center text-muted hover:text-ink">
          ← {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="display text-4xl sm:text-5xl">{title}</h1>
          {sub && <p className="mt-3 text-[15px] text-muted">{sub}</p>}
        </div>
        {action}
      </div>
    </div>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="meta text-muted">{children}</h2>
      {aside}
    </div>
  );
}

export function Empty({ icon: Icon = Package, title, sub, action }: { icon?: LucideIcon; title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center border-2 border-dashed border-ink bg-white px-6 py-10 text-center">
      <Icon className="mb-3 size-6 text-ink" strokeWidth={1.75} />
      <p className="text-[15px] font-bold">{title}</p>
      {sub && <p className="mt-1 max-w-xs text-[14px] text-muted">{sub}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ---------- Tags: bordered rectangles, mono uppercase ----------
const tones = {
  green: "border-ink bg-accent text-ink",
  amber: "border-ink bg-caution text-ink",
  red: "border-danger bg-white text-danger",
  blue: "border-ink bg-white text-ink",
  zinc: "border-ink/40 bg-ground text-muted",
  ink: "border-ink bg-ink text-white",
};
export function Pill({ tone = "zinc", children, dot }: { tone?: keyof typeof tones; children: ReactNode; dot?: boolean }) {
  return (
    <span className={cx("meta inline-flex items-center gap-1.5 whitespace-nowrap border-2 px-1.5 py-0.5", tones[tone])}>
      {dot && <span className="size-1.5 bg-current" />}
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
  return <Pill tone={MATCH_STATE[state].tone}>{MATCH_STATE[state].label}</Pill>;
}

const ITEM_STATUS: Record<ItemStatus, [string, keyof typeof tones]> = {
  open: ["Searching", "zinc"],
  matched: ["Match found", "green"],
  claimed: ["Being verified", "amber"],
  recovered: ["Returned", "ink"],
  closed: ["Closed", "zinc"],
};
export function ItemStatusPill({ status, kind }: { status: ItemStatus; kind?: "lost" | "found" }) {
  const [label, tone] = ITEM_STATUS[status];
  return <Pill tone={tone}>{kind === "found" && status === "open" ? "Waiting for owner" : label}</Pill>;
}

export const CLAIM_STATUS: Record<ClaimStatus, [string, keyof typeof tones]> = {
  awaiting_location: ["Confirm where", "blue"],
  awaiting_answers: ["Answer questions", "blue"],
  finder_review: ["Finder reviewing", "amber"],
  connected: ["Connected", "green"],
  returned: ["Returned", "ink"],
  review: ["Under review", "amber"],
  escalated: ["Needs review", "red"],
  approved: ["Approved", "green"],
  rejected: ["Not approved", "zinc"],
  recovered: ["Returned", "ink"],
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

/** Photo, or a flat icon tile when there's no photo. `hidden` blurs it for public views. */
export function ItemPhoto({ src, category, hidden, className }: { src: string | null; category: string; hidden?: boolean; className?: string }) {
  return (
    <div className={cx("relative overflow-hidden bg-ground", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className={cx("size-full object-cover", hidden && "scale-110 blur-xl")} />
      ) : (
        <div className="flex size-full items-center justify-center">
          <CategoryIcon category={category} className="size-1/3 max-h-12 max-w-12 text-ink/40" />
        </div>
      )}
      {hidden && src && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="meta flex items-center gap-1 border-2 border-ink bg-white px-2 py-1 text-ink">
            <Lock className="size-3" /> Photo hidden
          </span>
        </div>
      )}
    </div>
  );
}
