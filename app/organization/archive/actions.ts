"use server";

import { revalidatePath } from "next/cache";
import {
  ArchiveError,
  hardDeleteArchiveEntity,
  restoreArchiveEntity,
} from "@/lib/archive";

export interface ArchiveMutationResult {
  ok: boolean;
  code?: string;
  message: string;
  affectedItems?: string[];
  category?: string;
}

function readFormText(formData: FormData, key: string): string {
  const raw = formData.get(key);
  return typeof raw === "string" ? raw.trim() : "";
}

function revalidateArchiveAndRelatedPaths() {
  revalidatePath("/organization/archive");
  revalidatePath("/organization");
  revalidatePath("/organization/departments");
  revalidatePath("/organization/department-users");
  revalidatePath("/organization/transport-managers");
  revalidatePath("/organization/roles");
  revalidatePath("/organization/assignments");
  revalidatePath("/workspace");
}

function toFailureResult(error: unknown, fallbackMessage: string): ArchiveMutationResult {
  if (error instanceof ArchiveError) {
    return {
      ok: false,
      code: error.code,
      message: error.message,
      affectedItems: error.affectedItems,
    };
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: error.message,
    };
  }
  return {
    ok: false,
    code: "INTERNAL_ERROR",
    message: fallbackMessage,
  };
}

/**
 * Restore an archived entity from the centralized Archive back to its
 * category listing without silently stripping security suspensions or expired tokens.
 */
export async function restoreArchivedRecordAction(
  _prevState: ArchiveMutationResult | null,
  formData: FormData,
): Promise<ArchiveMutationResult> {
  const category = readFormText(formData, "category");
  const entityId = readFormText(formData, "entityId");
  const reason = readFormText(formData, "reason") || null;

  try {
    const result = await restoreArchiveEntity(category, entityId, { reason });
    revalidateArchiveAndRelatedPaths();
    return {
      ok: true,
      message: result.message,
      category: result.category,
    };
  } catch (error) {
    return toFailureResult(
      error,
      "Unable to restore this record from the archive.",
    );
  }
}

/**
 * Permanently delete an already-archived entity after verifying explicit confirmation
 * and enforcing all relational/business-rule hard-delete dependency guards.
 */
export async function hardDeleteArchivedRecordAction(
  _prevState: ArchiveMutationResult | null,
  formData: FormData,
): Promise<ArchiveMutationResult> {
  const category = readFormText(formData, "category");
  const entityId = readFormText(formData, "entityId");
  const reason = readFormText(formData, "reason") || null;
  const confirmAcknowledge = readFormText(formData, "confirmAcknowledge");
  const confirmPhrase = readFormText(formData, "confirmPhrase");

  if (confirmAcknowledge !== "yes") {
    return {
      ok: false,
      code: "CONFIRMATION_REQUIRED",
      message:
        "Check the confirmation box acknowledging that permanent deletion cannot be undone.",
    };
  }

  if (confirmPhrase.toUpperCase() !== "DELETE") {
    return {
      ok: false,
      code: "CONFIRMATION_REQUIRED",
      message: 'Type "DELETE" to confirm permanent deletion.',
    };
  }

  try {
    const result = await hardDeleteArchiveEntity(category, entityId, {
      reason,
      confirmed: true,
    });
    revalidateArchiveAndRelatedPaths();
    return {
      ok: true,
      message: result.message,
      category: result.category,
    };
  } catch (error) {
    return toFailureResult(
      error,
      "Unable to permanently delete this record.",
    );
  }
}
