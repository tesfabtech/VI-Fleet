import { redirect } from "next/navigation";

export default function LegacyDriverMaintenancePage() {
  redirect("/dashboard/maintenance");
}
