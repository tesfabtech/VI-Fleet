import { NewDriverFuelRequestContent } from "@/app/driver/fuel-requests/new/page";

export default function DashboardNewFuelRequestPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <NewDriverFuelRequestContent searchParams={searchParams} />;
}
