import { auth } from "@/auth";
import { loadDashboard } from "@/server/domain/dashboard";
import { Dashboard } from "@/components/dashboard/dashboard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const session = await auth();
  const data = await loadDashboard(session!.user.id);
  return <Dashboard data={data} />;
}
