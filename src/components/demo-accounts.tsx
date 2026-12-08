import { demoSignIn } from "@/app/actions/demo";
import { DEMO_ADMIN, DEMO_ATTENDEES, DEMO_PASSWORD } from "@/lib/demo";

/**
 * Public demo logins, shown as plain text (so people, crawlers and AI reviewers can read them) with a
 * one-click sign-in button for each. `code` limits the attendee list to one space; `admin` adds the admin login.
 */
export function DemoAccounts({ code, admin = false }: { code?: string; admin?: boolean }) {
  const attendees = DEMO_ATTENDEES.filter((a) => !code || a.code === code.toUpperCase());
  if (!admin && attendees.length === 0) return null;

  return (
    <section aria-labelledby="demo-heading" className="mt-8 border-2 border-dashed border-ink bg-white p-4">
      <h2 id="demo-heading" className="meta">Demo accounts</h2>
      <p className="mt-1 text-[14px] text-muted">
        Try it without signing up. Every demo account uses the password <code className="font-mono font-semibold text-ink">{DEMO_PASSWORD}</code>.
      </p>
      <ul className="mt-3 divide-y-2 divide-ink/10">
        {admin && <Row who="admin" label={`Admin: ${DEMO_ADMIN.email}`} note="sees spaces and counts only" />}
        {attendees.map((a) => (
          <Row key={`${a.code}:${a.name}`} who={`${a.code}:${a.name}`} label={`${a.name} · ${a.space} (code ${a.code})`} note={a.role} />
        ))}
      </ul>
    </section>
  );
}

function Row({ who, label, note }: { who: string; label: string; note: string }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[14px] font-semibold">{label}</p>
        <p className="text-[13px] text-muted">{note}</p>
      </div>
      <form action={demoSignIn}>
        <input type="hidden" name="who" value={who} />
        <button type="submit" className="press min-h-11 shrink-0 border-2 border-ink bg-lime px-3 text-[14px] font-semibold text-ink">
          Sign in
        </button>
      </form>
    </li>
  );
}
