import { redirect } from "next/navigation";
import { spaceByCode, hasEnded } from "@/lib/spaces";
import { deviceAccounts } from "@/lib/auth/device";
import { ButtonLink, Card } from "@/components/ui";
import { JoinForm } from "./join-form";
import { DemoAccounts } from "@/components/demo-accounts";

/**
 * Where a space's QR code lands. A device that already has an account in this space goes straight in
 * (through ./enter, because only a route handler can set the space cookie). Anyone else gets one form:
 * name + password, which either creates the account or signs in to it.
 */
export default async function Join({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ form?: string }> }) {
  const [{ code }, sp] = await Promise.all([params, searchParams]);
  const space = await spaceByCode(code);

  if (!space?.join_code)
    return (
      <Card className="mx-auto mt-4 max-w-sm p-6 text-center">
        <p className="font-medium">This code isn&apos;t valid</p>
        <p className="mt-1 text-[13px] text-zinc-500">Check the code on the poster and scan it again.</p>
        <ButtonLink href="/" variant="secondary" size="lg" className="mt-5 w-full">Go to the home page</ButtonLink>
      </Card>
    );

  if (!sp.form && (await deviceAccounts()).some((a) => a.role !== "admin" && a.space_id === space.id))
    redirect(`/join/${space.join_code}/enter`);

  const ended = hasEnded(space);
  return (
    <div className="mx-auto max-w-sm pt-2">
      <p className="text-[12px] font-medium uppercase tracking-widest text-zinc-400">{space.kind === "event" ? "Event lost & found" : "Lost & found"}</p>
      <h1 className="mt-1.5 text-2xl font-semibold tracking-tight">{space.name}</h1>
      <p className="mt-2 text-[14px] text-zinc-500">
        {ended
          ? "This event has ended. If you already have an account here, sign in with your name and password."
          : "Pick a name and a password. Use the same ones to sign in on another phone."}
      </p>
      <Card className="mt-6 p-5">
        <JoinForm code={space.join_code} />
      </Card>
      <DemoAccounts code={space.join_code} />
    </div>
  );
}
