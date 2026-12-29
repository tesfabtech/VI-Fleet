"use server";

import { revalidatePath } from "next/cache";
import { changeOrganizationStatus } from "@/lib/platform-organizations/organization-status-service";
import {
  OrganizationStatusError,
  type OrganizationStatusActionState,
} from "@/lib/platform-organizations/organization-status-types";
import { ForbiddenError, UnauthorizedError } from "@/lib/rbac/types";

function getText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

/**
 * Server action for platform organization lifecycle transitions.
 *
 * Security:
 * - Never reads or trusts any client-supplied administrator/actor ID.
 * - `changeOrganizationStatus()` enforces `requireSystemAdministrator()` on
 *   the server and reads the authoritative current status under a row lock.
 * - `expectedCurrentStatus` is strictly an optimistic-concurrency hint.
 */
export async function updateOrganizationStatusAction(
  _previousState: OrganizationStatusActionState,
  formData: FormData,
): Promise<OrganizationStatusActionState> {
  const organizationId = getText(formData, "organizationId").trim();
  const newStatus = getText(formData, "newStatus").trim();
  const expectedCurrentStatus = getText(
    formData,
    "expectedCurrentStatus",
  ).trim();
  const reason = getText(formData, "reason");

  try {
    const result = await changeOrganizationStatus({
      organizationId,
      newStatus,
      expectedCurrentStatus: expectedCurrentStatus || null,
      reason,
    });

    revalidatePath("/admin");
    revalidatePath("/admin/organizations");
    revalidatePath(`/admin/organizations/${result.organizationId}`);

    const statusVerb =
      result.newStatus === "ACTIVE"
        ? "reactivated"
        : result.newStatus === "SUSPENDED"
          ? "suspended"
          : "deactivated";

    return {
      success: true,
      message: `${result.organizationName} has been ${statusVerb}.`,
      updatedStatus: result.newStatus,
      auditId: result.auditId,
    };
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return {
        success: false,
        errorCode: "UNAUTHORIZED",
        message: "Your session has expired. Please sign in again.",
      };
    }

    if (err instanceof ForbiddenError) {
      return {
        success: false,
        errorCode: "FORBIDDEN",
        message: "You are not authorized to manage organization status.",
      };
    }

    if (err instanceof OrganizationStatusError) {
      return {
        success: false,
        errorCode: err.code,
        message: err.message,
      };
    }

    console.error("Update organization status failed:", err);
    return {
      success: false,
      errorCode: "INTERNAL_ERROR",
      message:
        "Unable to update the organization status right now. Please try again.",
    };
  }
}
