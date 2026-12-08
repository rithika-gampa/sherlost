import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { getSpace } from "@/lib/spaces";
import { shareableOrigin } from "@/lib/origin";
import { locationName } from "@/lib/campus";

/** Big QR for a projector or a printed poster at the entrance. */
export default async function EventQr({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const space = await getSpace(id);
  if (!space || space.kind !== "event" || !space.join_code) notFound();
  const { origin } = await shareableOrigin();
  const url = `${origin}/join/${space.join_code}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#18181b", light: "#ffffff" } });
  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-8 bg-white p-8 text-center">
      <div>
        <p className="text-sm font-medium uppercase tracking-widest text-zinc-400">Lost something? Found something?</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">{space.name}</h1>
        <p className="mt-1 text-zinc-500">Scan to report it. Found items go to {space.custody ?? "the help desk"}{space.venue ? `, ${locationName(space.venue)}` : ""}.</p>
      </div>
      <div className="aspect-square w-[min(60vh,80vw)] [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="font-mono text-3xl font-semibold tracking-[0.35em]">{space.join_code}</p>
      <Link href={`/events/${id}`} className="absolute left-6 top-6 text-[13px] text-zinc-400 hover:text-zinc-900">← Back</Link>
    </div>
  );
}
