import { redirect } from "next/navigation";
import { getAuthorizationContext } from "@/lib/rbac";
import { resolveUserDashboardPath } from "@/lib/dashboard";
import { DriverDashboardContent } from "@/app/driver/page";

export default async function DashboardPage() {
  const authContext = await getAuthorizationContext();
  if (!authContext) redirect("/login");

  if (
    authContext.legacyRole !== "DRIVER" &&
    !authContext.assignments.some((assignment) => assignment.roleSlug === "driver")
  ) {
    const destination = resolveUserDashboardPath(authContext);
    if (destination !== "/dashboard") redirect(destination);
  }

  return <DriverDashboardContent />;
}
