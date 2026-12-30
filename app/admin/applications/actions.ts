"use server";

import { revalidatePath } from "next/cache";
import {
  approveOrganizationApplicationCore,
  createDefaultReviewAdapters,
  markApplicationUnderReviewCore,
  rejectOrganizationApplicationCore,
  reissueAdministratorInvitationCore,
  remindAdministratorInvitationCore,
  type ReviewActionResult,
} from "@/lib/organization-application/review-service";
import { requireSystemAdministrator } from "@/lib/rbac";

export type ApplicationActionState = ReviewActionResult;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function getAuthorizedSystemAdministrator(): Promise<{ id: string } | null> {
  try {
    const context = await requireSystemAdministrator();
    return { id: context.userId };
  } catch {
    return null;
  }
}

function getApplicationId(formData: FormData): string | null {
  const id = formData.get("applicationId");
  return typeof id === "string" && UUID_PATTERN.test(id) ? id : null;
}

function getText(formData: FormData, field: string): string {
  const value = formData.get(field);
  return typeof value === "string" ? value.trim() : "";
}

function refreshApplicationPages(id: string): void {
  revalidatePath("/admin");
  revalidatePath("/admin/applications");
  revalidatePath(`/admin/applications/${id}`);
}

/**
 * Mark a pending application as under review and notify the applicant.
 */
export async function markApplicationUnderReview(
  _previousState: ApplicationActionState,
  formData: FormData,
): Promise<ApplicationActionState> {
  const administrator = await getAuthorizedSystemAdministrator();
  if (!administrator) {
    return {
      success: false,
      message: "You are not authorized to perform this action.",
    };
  }

  const applicationId = getApplicationId(formData);
  if (!applicationId) {
    return {
      success: false,
      message: "Invalid application.",
    };
  }

  const adapters = await createDefaultReviewAdapters();
  const result = await markApplicationUnderReviewCore(
    { applicationId, administratorId: administrator.id },
    adapters,
  );

  if (result.success) {
    refreshApplicationPages(applicationId);
  }

  return result;
}

/**
 * Reject an application with an applicant-facing rejectionReason and optional internal reviewNotes.
 */
export async function rejectOrganizationApplication(
  _previousState: ApplicationActionState,
  formData: FormData,
): Promise<ApplicationActionState> {
  const administrator = await getAuthorizedSystemAdministrator();
  if (!administrator) {
    return {
      success: false,
      message: "You are not authorized to perform this action.",
    };
  }

  const applicationId = getApplicationId(formData);
  if (!applicationId) {
    return {
      success: false,
      message: "Invalid application.",
    };
  }

  const rejectionReason = getText(formData, "rejectionReason");
  const reviewNotes = getText(formData, "reviewNotes");

  const adapters = await createDefaultReviewAdapters();
  const result = await rejectOrganizationApplicationCore(
    {
      applicationId,
      administratorId: administrator.id,
      rejectionReason,
      reviewNotes,
    },
    adapters,
  );

  if (result.success) {
    refreshApplicationPages(applicationId);
  }

  return result;
}

/**
 * Approve an application, create its organization and inactive administrator,
 * and send an expiring invitation email after commit.
 */
export async function approveOrganizationApplication(
  _previousState: ApplicationActionState,
  formData: FormData,
): Promise<ApplicationActionState> {
  const administrator = await getAuthorizedSystemAdministrator();
  if (!administrator) {
    return {
      success: false,
      message: "You are not authorized to perform this action.",
    };
  }

  const applicationId = getApplicationId(formData);
  if (!applicationId) {
    return {
      success: false,
      message: "Invalid application.",
    };
  }

  const reviewNotes = getText(formData, "reviewNotes");
  const adapters = await createDefaultReviewAdapters();
  const result = await approveOrganizationApplicationCore(
    {
      applicationId,
      administratorId: administrator.id,
      reviewNotes,
    },
    adapters,
  );

  if (result.success) {
    refreshApplicationPages(applicationId);
  }

  return result;
}

/**
 * Create a replacement invitation for an existing inactive organization administrator
 * whose initial setup has not started.
 */
export async function reissueAdministratorInvitation(
  _previousState: ApplicationActionState,
  formData: FormData,
): Promise<ApplicationActionState> {
  const administrator = await getAuthorizedSystemAdministrator();
  if (!administrator) {
    return {
      success: false,
      message: "You are not authorized to perform this action.",
    };
  }

  const applicationId = getApplicationId(formData);
  if (!applicationId) {
    return {
      success: false,
      message: "Invalid application.",
    };
  }

  const adapters = await createDefaultReviewAdapters();
  const result = await reissueAdministratorInvitationCore(
    {
      applicationId,
      administratorId: administrator.id,
    },
    adapters,
  );

  if (result.success) {
    refreshApplicationPages(applicationId);
  }

  return result;
}

/**
 * Send a reminder email for an approved application with an unconsumed, non-revoked invitation.
 */
export async function remindAdministratorInvitation(
  _previousState: ApplicationActionState,
  formData: FormData,
): Promise<ApplicationActionState> {
  const administrator = await getAuthorizedSystemAdministrator();
  if (!administrator) {
    return {
      success: false,
      message: "You are not authorized to perform this action.",
    };
  }

  const applicationId = getApplicationId(formData);
  if (!applicationId) {
    return {
      success: false,
      message: "Invalid application.",
    };
  }

  const adapters = await createDefaultReviewAdapters();
  return remindAdministratorInvitationCore({ applicationId }, adapters);
}
