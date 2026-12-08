import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if ((await currentUser()).role !== "admin") redirect("/");
  return children;
}
