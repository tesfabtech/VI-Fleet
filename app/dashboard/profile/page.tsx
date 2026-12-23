import { redirect } from "next/navigation";

export default function DashboardProfileRedirect() {
  redirect("/driver/profile");
}
