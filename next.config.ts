import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    remotePatterns: [{ protocol: "https", hostname: "*.supabase.co" }],
    // Photos are uploaded once under unique names and never change.
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
  experimental: {
    serverActions: { bodySizeLimit: "10mb" },
    // Import only the icons/charts actually used (Next does this for these two by default; listed so it stays on).
    optimizePackageImports: ["lucide-react", "recharts"],
    // The client router keeps a visited dynamic page for 30 s, so going back to a tab (Home, My reports, …)
    // is instant instead of a server round trip. Server actions that call revalidatePath/redirect, and
    // router.refresh(), still clear it. Set dynamic to 0 to turn this off.
    staleTimes: { dynamic: 30 },
  },
};

export default nextConfig;
