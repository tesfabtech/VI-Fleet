import { redirect, notFound } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext } from "@/lib/rbac";
import { resolveUserDashboardPath } from "@/lib/dashboard";
import { DriverHeader } from "@/components/driver/driver-header";
import { DriverBottomNav } from "@/components/driver/driver-bottom-nav";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const authContext = await getAuthorizationContext();
  if (!authContext) redirect("/login");

  const destination = resolveUserDashboardPath(authContext);
  if (destination !== "/dashboard") redirect(destination);

  if (!authContext.organizationId) notFound();

  const driver = await prisma.driver.findFirst({
    where: {
      organizationId: authContext.organizationId,
      userId: authContext.userId,
      deletedAt: null,
    },
    include: { organization: { select: { name: true } } },
  });
  if (!driver) notFound();

  return (
    <div className="min-h-screen bg-[#F4F6F8] text-slate-900 flex flex-col">
      <DriverHeader
        driverName={`${driver.firstName} ${driver.lastName}`}
        organizationName={driver.organization.name}
        licenseNumber={driver.licenseNumber}
      />
      <main className="flex-1 w-full max-w-4xl mx-auto px-4 py-4 sm:px-6 sm:py-6 pb-24 md:pb-16">
        {children}
      </main>
      <DriverBottomNav basePath="/dashboard" />
    </div>
  );
}
