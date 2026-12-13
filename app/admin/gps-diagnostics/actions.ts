"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { setGpsSupportOrganizationCookie } from "@/lib/gps/access";
import { prisma } from "@/lib/prisma";

export async function selectGpsSupportOrganizationAction(formData: FormData) {
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "SYSTEM_ADMINISTRATOR") {
    return;
  }

  const orgId = String(formData.get("organizationId") ?? "").trim();
  if (!orgId) {
    await setGpsSupportOrganizationCookie(null);
    revalidatePath("/admin/gps-diagnostics");
    return;
  }

  const org = await prisma.organization.findFirst({
    where: { id: orgId, deletedAt: null },
    select: { id: true },
  });
  if (!org) return;

  await setGpsSupportOrganizationCookie(org.id);
  revalidatePath("/admin/gps-diagnostics");
}
