import "server-only";

import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import {
  getAuthorizationContext,
  hasGpsReportsAuthority,
  hasOperationalGpsAuthority,
  PERMISSIONS,
  type AuthorizationContext,
  type OperationalGpsPermission,
} from "@/lib/rbac";

export const GPS_SUPPORT_ORGANIZATION_COOKIE =
  "vi-fleet-gps-support-organization";

export type OperationalGpsAccessContext = {
  userId: string;
  userName: string;
  organizationId: string;
  organizationName: string;
  canView: boolean;
  canManage: boolean;
  canOverride: boolean;
  authContext: AuthorizationContext;
};

export type GpsReportsAccessContext = {
  userId: string;
  userName: string;
  organizationId: string;
  organizationName: string;
  authContext: AuthorizationContext;
};

export type SysAdminSupportGpsAccess =
  | { status: "unauthenticated" }
  | { status: "forbidden" }
  | { status: "select-organization"; userId: string; userName: string }
  | {
      status: "ready";
      context: {
        userId: string;
        userName: string;
        organizationId: string;
        organizationName: string;
      };
    };

export function authorizeOperationalGpsAccess(
  authContext: AuthorizationContext | null | undefined,
  requiredPermission: OperationalGpsPermission = PERMISSIONS.GPS_VIEW,
): OperationalGpsAccessContext | null {
  if (!authContext || authContext.isSystemAdministrator || !authContext.organizationId) {
    return null;
  }

  if (!hasOperationalGpsAuthority(authContext, requiredPermission)) {
    return null;
  }

  return {
    userId: authContext.userId,
    userName: authContext.userName,
    organizationId: authContext.organizationId,
    organizationName: authContext.organizationName ?? "Organization",
    canView: hasOperationalGpsAuthority(authContext, PERMISSIONS.GPS_VIEW),
    canManage: hasOperationalGpsAuthority(authContext, PERMISSIONS.GPS_MANAGE),
    canOverride: hasOperationalGpsAuthority(authContext, PERMISSIONS.GPS_OVERRIDE),
    authContext,
  };
}

export async function resolveOperationalGpsContext(
  requiredPermission: OperationalGpsPermission = PERMISSIONS.GPS_VIEW,
): Promise<OperationalGpsAccessContext | null> {
  const authContext = await getAuthorizationContext();
  return authorizeOperationalGpsAccess(authContext, requiredPermission);
}

export async function requireOperationalGpsPageContext(
  requiredPermission: OperationalGpsPermission = PERMISSIONS.GPS_VIEW,
): Promise<OperationalGpsAccessContext> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const ctx = await resolveOperationalGpsContext(requiredPermission);
  if (!ctx) {
    notFound();
  }
  return ctx;
}

export function authorizeGpsReportsAccess(
  authContext: AuthorizationContext | null | undefined,
): GpsReportsAccessContext | null {
  if (!authContext || authContext.isSystemAdministrator || !authContext.organizationId) {
    return null;
  }

  if (!hasGpsReportsAuthority(authContext)) {
    return null;
  }

  return {
    userId: authContext.userId,
    userName: authContext.userName,
    organizationId: authContext.organizationId,
    organizationName: authContext.organizationName ?? "Organization",
    authContext,
  };
}

export async function resolveGpsReportsContext(): Promise<GpsReportsAccessContext | null> {
  const authContext = await getAuthorizationContext();
  return authorizeGpsReportsAccess(authContext);
}

export async function requireGpsReportsPageContext(): Promise<GpsReportsAccessContext> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const ctx = await resolveGpsReportsContext();
  if (!ctx) {
    notFound();
  }
  return ctx;
}

export async function resolveSystemAdminGpsSupportAccess(): Promise<SysAdminSupportGpsAccess> {
  const session = await auth();
  if (!session?.user?.id) return { status: "unauthenticated" };

  const user = await prisma.user.findFirst({
    where: {
      id: session.user.id,
      role: "SYSTEM_ADMINISTRATOR",
      status: "ACTIVE",
      deletedAt: null,
    },
    select: {
      id: true,
      firstName: true,
      middleName: true,
      lastName: true,
      email: true,
    },
  });

  if (!user) return { status: "forbidden" };

  const userName =
    [user.firstName, user.middleName, user.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    user.email ||
    "System Administrator";

  const cookieStore = await cookies();
  const selectedOrgId = cookieStore.get(GPS_SUPPORT_ORGANIZATION_COOKIE)?.value;
  if (!selectedOrgId) {
    return { status: "select-organization", userId: user.id, userName };
  }

  const organization = await prisma.organization.findFirst({
    where: { id: selectedOrgId, status: "ACTIVE", deletedAt: null },
    select: { id: true, name: true },
  });

  if (!organization) {
    return { status: "select-organization", userId: user.id, userName };
  }

  return {
    status: "ready",
    context: {
      userId: user.id,
      userName,
      organizationId: organization.id,
      organizationName: organization.name,
    },
  };
}

export async function setGpsSupportOrganizationCookie(
  organizationId: string | null,
) {
  const session = await auth();
  if (!session?.user?.id) {
    return { ok: false as const, reason: "unauthenticated" };
  }

  const user = await prisma.user.findFirst({
    where: {
      id: session.user.id,
      role: "SYSTEM_ADMINISTRATOR",
      status: "ACTIVE",
      deletedAt: null,
    },
    select: { id: true },
  });
  if (!user) return { ok: false as const, reason: "forbidden" };

  const cookieStore = await cookies();
  if (!organizationId) {
    cookieStore.delete({
      name: GPS_SUPPORT_ORGANIZATION_COOKIE,
      path: "/admin/gps-diagnostics",
    });
    return { ok: true as const };
  }

  const organization = await prisma.organization.findFirst({
    where: { id: organizationId, status: "ACTIVE", deletedAt: null },
    select: { id: true },
  });
  if (!organization) return { ok: false as const, reason: "invalid" };

  cookieStore.set(GPS_SUPPORT_ORGANIZATION_COOKIE, organization.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/admin/gps-diagnostics",
    maxAge: 60 * 60 * 4,
  });

  return { ok: true as const };
}
