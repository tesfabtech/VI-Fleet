import TripTrackingReportsClient from "@/components/reports/trip-tracking-reports-client";
import { requireGpsReportsPageContext } from "@/lib/gps/access";
import { getOrganizationTripTrackingReports } from "@/lib/gps/query-service";

export const dynamic = "force-dynamic";

export default async function OrganizationTrackingReportsPage() {
  const context = await requireGpsReportsPageContext();
  const report = await getOrganizationTripTrackingReports(
    context.organizationId,
    { limit: 25, offset: 0 },
  );

  return (
    <TripTrackingReportsClient
      organizationName={context.organizationName}
      initialData={report}
    />
  );
}
