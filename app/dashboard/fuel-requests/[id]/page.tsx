import { TrackDriverFuelRequestContent } from "@/app/driver/fuel-requests/[id]/page";

export default function DashboardTrackFuelRequestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <TrackDriverFuelRequestContent params={params} />;
}
