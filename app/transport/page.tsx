import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getAuthorizationContext } from "@/lib/rbac";
import { isCustomRoleDashboardUser } from "@/lib/dashboard";
import { getTransportOverviewData } from "@/lib/dashboard/transport-overview-data";
import TransportManagerOverview from "@/components/dashboard/TransportManagerOverview";

export default async function TransportOverviewPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const authContext = await getAuthorizationContext();
  if (!authContext) notFound();

  if (isCustomRoleDashboardUser(authContext)) {
    redirect("/workspace");
  }

  // Get dashboard data
  const dashboardData = await getTransportOverviewData(authContext, 30);

  return <TransportManagerOverview data={dashboardData} />;
}
