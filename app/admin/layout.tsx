import { requireSystemAdministrator } from "@/lib/rbac";
import AdminShell from "@/components/admin/admin-shell";
import { redirect } from "next/navigation";
import { UnauthorizedError } from "@/lib/rbac/types";

export default async function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let context;
  try {
    context = await requireSystemAdministrator();
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    redirect("/");
  }

  return (
    <AdminShell userName={context.userName}>
      {children}
    </AdminShell>
  );
}
