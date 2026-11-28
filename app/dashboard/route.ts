import { getAuthorizationContext } from "@/lib/rbac";
import { resolveUserDashboardPath } from "@/lib/dashboard";
import { redirect } from "next/navigation";

export async function GET() {
  const context = await getAuthorizationContext();

  if (!context) {
    redirect("/login");
  }

  const destination = resolveUserDashboardPath(context);
  redirect(destination);
}