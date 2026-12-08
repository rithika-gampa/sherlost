import { db } from "@/lib/supabase";
import type { AgentEvent } from "@/lib/types";
import { Activity } from "@/components/activity";
import { Card, PageHeader } from "@/components/ui";

export default async function ActivityPage() {
  const { data } = await db.from("agent_events").select("*").order("created_at", { ascending: false }).limit(100);
  return (
    <div className="max-w-3xl">
      <PageHeader title="Agent activity" sub="Every decision made by the Intake, Matching and Verification agents and by staff. This is also the audit trail." />
      <Card className="p-6"><Activity events={(data ?? []) as AgentEvent[]} /></Card>
    </div>
  );
}
