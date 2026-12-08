"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { LoaderCircle, SendHorizontal } from "lucide-react";
import { fetchMessages, sendMessage, type ChatMessage } from "@/app/actions/chat";
import { Button, Card, cx } from "@/components/ui";

const POLL_MS = 4000;

/** Private chat between the owner and the finder. Polls for new messages; never reloads the page. */
export function Chat({ claimId, otherName, initial, readOnly }: { claimId: string; otherName: string; initial: ChatMessage[]; readOnly?: boolean }) {
  const [messages, setMessages] = useState(initial);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const list = useRef<HTMLDivElement>(null);
  const last = messages.at(-1)?.created_at;

  useEffect(() => {
    if (readOnly) return;
    let stop = false;
    const tick = async () => {
      if (document.hidden) return;
      const fresh = await fetchMessages(claimId, last).catch(() => []);
      if (!stop && fresh.length) setMessages((m) => merge(m, fresh));
    };
    const t = setInterval(tick, POLL_MS);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [claimId, last, readOnly]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length]);

  const send = () => {
    const body = text.trim();
    if (!body) return;
    setError(null);
    start(async () => {
      const res = await sendMessage(claimId, body);
      if (res.ok) {
        setText("");
        setMessages((m) => merge(m, [res.message]));
      } else setError(res.error);
    });
  };

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-zinc-100 px-4 py-3">
        <p className="text-sm font-medium">Chat with {otherName}</p>
        <p className="text-[12px] text-zinc-500">Meet somewhere public on campus.</p>
      </div>

      <div ref={list} className="max-h-80 min-h-40 space-y-2 overflow-y-auto px-4 py-4">
        {messages.length === 0 && <p className="py-8 text-center text-[13px] text-zinc-400">No messages yet. Say hi and suggest a time and place.</p>}
        {messages.map((m) => (
          <div key={m.id} className={cx("flex", m.mine ? "justify-end" : "justify-start")}>
            <div className={cx("max-w-[80%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm", m.mine ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-900")}>
              {!m.mine && <span className="mb-0.5 block text-[11px] font-medium text-zinc-500">{otherName}</span>}
              {m.body}
            </div>
          </div>
        ))}
      </div>

      {!readOnly && (
        <form
          className="flex items-end gap-2 border-t border-zinc-100 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <textarea
            rows={1}
            maxLength={1000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder="Write a message"
            aria-label="Message"
            className="field min-h-10 flex-1 resize-none"
          />
          <Button aria-label="Send" disabled={pending || !text.trim()} className="shrink-0">
            {pending ? <LoaderCircle className="size-4 animate-spin" /> : <SendHorizontal className="size-4" />}
          </Button>
        </form>
      )}
      {error && <p className="px-4 pb-3 text-[13px] text-rose-600">{error}</p>}
    </Card>
  );
}

function merge(a: ChatMessage[], b: ChatMessage[]) {
  const seen = new Set(a.map((m) => m.id));
  return [...a, ...b.filter((m) => !seen.has(m.id))].sort((x, y) => (x.created_at < y.created_at ? -1 : 1));
}
