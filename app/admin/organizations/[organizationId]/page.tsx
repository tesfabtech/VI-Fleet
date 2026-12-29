import { notFound, redirect } from "next/navigation";
import OrganizationDetails from "@/components/admin/organizations/organization-details";
import { getPlatformOrganizationDetails } from "@/lib/admin/organizations";
import { getOrganizationStatusHistory } from "@/lib/platform-organizations/organization-status-service";
import { ForbiddenError, UnauthorizedError } from "@/lib/rbac/types";

export const dynamic = "force-dynamic";

export default async function AdminOrganizationDetailsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;

  let organization;
  let statusHistory;
  try {
    organization = await getPlatformOrganizationDetails(organizationId);
    statusHistory = organization
      ? await getOrganizationStatusHistory(organization.id)
      : [];
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (err instanceof ForbiddenError) {
      notFound();
    }
    throw err;
  }

  if (!organization) {
    notFound();
  }

  return (
    <main className="mx-auto max-w-5xl">
      <OrganizationDetails
        organization={organization}
        statusHistory={statusHistory}
      />
    </main>
  );
}
