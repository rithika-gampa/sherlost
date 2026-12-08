"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Bell, Check, ChevronDown } from "lucide-react";
import { markAllRead } from "@/app/actions/notifications";
import { switchSpace, switchUser } from "@/app/actions/auth";
import { timeAgo } from "@/lib/format";
import type { Profile } from "@/lib/types";
import { cx } from "./ui";

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const path = usePathname();
  const active = href === "/" || href === "/admin" ? path === href : path.startsWith(href);
  return (
    <Link
      href={href}
      className={cx("whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] font-medium transition", active ? "bg-zinc-100 text-zinc-900" : "text-zinc-500 hover:text-zinc-900")}
    >
      {children}
    </Link>
  );
}

function useClickAway<T extends HTMLElement>(onAway: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && onAway();
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [onAway]);
  return ref;
}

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
        className="relative flex size-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
        aria-label="Notifications"
      >
        <Bell className="size-[18px]" />
        {unread > 0 && (
          <span className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-accent text-[10px] font-semibold text-white">{unread}</span>
        )}
      </button>
      {open && (
        <div className="rise absolute right-0 mt-2 w-80 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-lg shadow-zinc-900/5">
          <div className="border-b border-zinc-100 px-4 py-3 text-[13px] font-medium">Notifications</div>
          <div className="max-h-96 overflow-y-auto">
            {notes.length === 0 && <p className="px-4 py-8 text-center text-[13px] text-zinc-400">Nothing yet</p>}
            {notes.map((n) => (
              <Link key={n.id} href={n.link ?? "#"} onClick={() => setOpen(false)} className="flex gap-3 border-b border-zinc-50 px-4 py-3 hover:bg-zinc-50">
                <span className={cx("mt-1.5 size-1.5 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-accent")} />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium">{n.title}</span>
                  {n.body && <span className="mt-0.5 line-clamp-2 block text-[12px] text-zinc-500">{n.body}</span>}
                  <span className="mt-1 block text-[11px] text-zinc-400">{timeAgo(n.created_at)}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function UserSwitcher({ users, current }: { users: Profile[]; current: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const ref = useClickAway<HTMLDivElement>(() => setOpen(false));
  const me = users.find((u) => u.id === current)!;
  const initials = (n: string) => n.split(" ").map((p) => p[0]).slice(0, 2).join("");

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} className={cx("flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 hover:bg-zinc-100", pending && "opacity-50")}>
        <span className={cx("flex size-7 items-center justify-center rounded-full text-[11px] font-semibold", me.role === "admin" ? "bg-zinc-900 text-white" : "bg-zinc-200 text-zinc-700")}>
          {initials(me.name)}
        </span>
        <span className="hidden text-[13px] font-medium md:inline">{me.name.split(" ")[0]}</span>
        <ChevronDown className="size-3.5 text-zinc-400" />
      </button>
      {open && (
        <div className="rise absolute right-0 mt-2 w-64 overflow-hidden rounded-xl border border-zinc-200 bg-white p-1 shadow-lg shadow-zinc-900/5">
          <p className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wider text-zinc-400">Demo: switch user</p>
          {users.map((u) => (
            <button
              key={u.id}
              onClick={() => { setOpen(false); start(() => switchUser(u.id)); }}
              className={cx("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-zinc-50", u.id === current && "bg-zinc-50")}
            >
              <span className={cx("flex size-7 items-center justify-center rounded-full text-[11px] font-semibold", u.role === "admin" ? "bg-zinc-900 text-white" : "bg-zinc-200 text-zinc-700")}>
                {initials(u.name)}
              </span>
              <span>
                <span className="block text-[13px] font-medium">{u.name}</span>
                <span className="block text-[11px] text-zinc-500">{u.department}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type SpaceOption = { id: string; name: string; kind: "campus" | "event"; organiser: boolean; ended: boolean };

/** Campus or one of the events you joined: decides what you browse and where new reports go. */
export function SpaceSwitcher({ spaces, current }: { spaces: SpaceOption[]; current: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const ref = useClickAway<HTMLDivElement>(() => setOpen(false));
  const me = spaces.find((s) => s.id === current) ?? spaces[0];

  return (
    <div ref={ref} className="relative -ml-2">
      <button
        onClick={() => setOpen(!open)}
        className={cx(
          "flex max-w-48 items-center gap-1.5 rounded-md border px-2 py-1 text-[13px] font-medium transition",
          me.kind === "event" ? "border-accent/30 bg-accent/5 text-accent" : "border-zinc-200 text-zinc-700 hover:border-zinc-300",
          pending && "opacity-50"
        )}
      >
        <span className="truncate">{me.name}</span>
        <ChevronDown className="size-3.5 shrink-0 opacity-60" />
      </button>
      {open && (
        <div className="rise absolute left-0 mt-2 w-64 overflow-hidden rounded-xl border border-zinc-200 bg-white p-1 shadow-lg shadow-zinc-900/5">
          <p className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wider text-zinc-400">Show items from</p>
          {spaces.map((s) => (
            <button
              key={s.id}
              onClick={() => { setOpen(false); start(() => switchSpace(s.id)); }}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-zinc-50"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{s.name}</span>
                <span className="block text-[11px] text-zinc-500">
                  {s.kind === "campus" ? "Everything on campus" : `Event${s.organiser ? " · you organise" : ""}${s.ended ? " · ended" : ""}`}
                </span>
              </span>
              {s.id === current && <Check className="size-4 text-zinc-900" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
