"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { Bell } from "lucide-react";
import { markAllRead } from "@/app/actions/notifications";
import { timeAgo } from "@/lib/format";
import { cx } from "./ui";

function useClickAway<T extends HTMLElement>(onAway: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && onAway();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onAway();
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("keydown", k);
    };
  }, [onAway]);
  return ref;
}

const panel = "rise absolute right-0 top-full z-40 mt-2 border-2 border-ink bg-white shadow-hard";

type Note = { id: string; title: string; body: string | null; link: string | null; read: boolean; created_at: string };

export function NotificationBell({ notes }: { notes: Note[] }) {
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();
  const ref = useClickAway<HTMLDivElement>(() => setOpen(false));
  const unread = notes.filter((n) => !n.read).length;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => {
          setOpen(!open);
          if (!open && unread) start(() => markAllRead());
        }}
        className="relative flex size-11 items-center justify-center hover:bg-ground"
        aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
        aria-expanded={open}
      >
        <Bell className="size-5" strokeWidth={2} />
        {unread > 0 && (
          <span className="meta absolute right-0.5 top-1 flex h-4 min-w-4 items-center justify-center border-2 border-ink bg-accent px-0.5 text-[10px] text-ink">{unread}</span>
        )}
      </button>
      {open && (
        <div className={cx(panel, "w-[min(20rem,calc(100vw-2rem))]")}>
          <div className="meta border-b-2 border-ink px-4 py-3">Notifications</div>
          <div className="max-h-96 overflow-y-auto">
            {notes.length === 0 && <p className="px-4 py-8 text-center text-[14px] text-muted">Nothing yet</p>}
            {notes.map((n) => (
              <Link key={n.id} href={n.link ?? "#"} onClick={() => setOpen(false)} className="flex gap-3 border-b border-ink/15 px-4 py-3 last:border-0 hover:bg-ground">
                <span className={cx("mt-1.5 size-2 shrink-0", n.read ? "bg-transparent" : "border border-ink bg-accent")} />
                <span className="min-w-0">
                  <span className="block text-[14px] font-bold leading-snug">{n.title}</span>
                  {n.body && <span className="mt-0.5 line-clamp-2 block text-[13px] text-muted">{n.body}</span>}
                  <span className="meta mt-1 block text-muted">{timeAgo(n.created_at)}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Account name + sign out. `signOut` is a server action passed from the header. */
export function AccountMenu({ name, signOut }: { name: string; signOut: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const ref = useClickAway<HTMLDivElement>(() => setOpen(false));
  const initial = name.trim()[0]?.toUpperCase() ?? "?";

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex size-11 items-center justify-center"
        aria-label={`Account: ${name}`}
        aria-expanded={open}
      >
        <span className="flex size-8 items-center justify-center border-2 border-ink bg-ink text-[14px] font-bold text-white">{initial}</span>
      </button>
      {open && (
        <div className={cx(panel, "w-56")}>
          <p className="meta px-4 pt-3 text-muted">Signed in as</p>
          <p className="truncate px-4 pb-3 pt-1 text-[15px] font-bold">{name}</p>
          <form action={signOut} className="border-t-2 border-ink">
            <button type="submit" className="flex min-h-11 w-full items-center px-4 text-left text-[15px] font-bold hover:bg-ground">
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
