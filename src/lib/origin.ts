import "server-only";
import { headers } from "next/headers";
import { networkInterfaces } from "node:os";

const LOCAL = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]"]);

/**
 * Base URL for links that open on another device (the QR codes). In order:
 *   1. PUBLIC_URL, if set (production: https://sharelost.vercel.app)
 *   2. on localhost, the laptop's Wi-Fi address, because a phone can't reach "localhost"
 *   3. the host the request came in on
 * `lan` is true in case 2: phones must be on the same Wi-Fi.
 */
export async function shareableOrigin(): Promise<{ origin: string; lan: boolean }> {
  if (process.env.PUBLIC_URL) return { origin: process.env.PUBLIC_URL.replace(/\/$/, ""), lan: false };
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto")?.split(",")[0] ?? "http";
  const m = host.match(/^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/);
  const name = m?.[1] ?? host, port = m?.[2];
  if (!LOCAL.has(name)) return { origin: `${proto}://${host}`, lan: false };
  const ip = lanAddress();
  return ip ? { origin: `http://${ip}${port ? `:${port}` : ""}`, lan: true } : { origin: `${proto}://${host}`, lan: false };
}

/** The link a space's QR code points to. */
export async function joinUrl(code: string) {
  const { origin, lan } = await shareableOrigin();
  return { url: `${origin}/join/${code}`, lan };
}

function lanAddress() {
  // Prefer the Wi-Fi adapter: VirtualBox / Hyper-V / WSL adapters have addresses a phone can't reach.
  const rank = (name: string, a: string) => (/wi-?fi|wlan|wireless|^en0$/i.test(name) ? 0 : a.startsWith("192.168.56.") ? 3 : a.startsWith("192.168.") || a.startsWith("10.") ? 1 : 2);
  return Object.entries(networkInterfaces())
    .filter(([name]) => !/vEthernet|WSL|VirtualBox|VMware|Hyper-V/i.test(name))
    .flatMap(([name, list]) => (list ?? []).map((n) => ({ ...n, name })))
    .filter((n) => n.family === "IPv4" && !n.internal && !n.address.startsWith("169.254"))
    .sort((a, b) => rank(a.name, a.address) - rank(b.name, b.address))[0]?.address;
}
