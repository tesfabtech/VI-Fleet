import { userArchiveHandler } from "./handlers/user-handler";
import { departmentArchiveHandler } from "./handlers/department-handler";
import { customRoleArchiveHandler } from "./handlers/custom-role-handler";
import type {
  ArchiveCategory,
  ArchiveCategoryDefinition,
  ArchiveEntityHandler,
} from "./types";

/**
 * Explicit typed registry of supported Archive entity handlers.
 * Future categories (e.g., VEHICLES, DRIVERS) can be registered here without
 * duplicating Archive UI, RBAC, or audit infrastructure.
 */
const REGISTRY_ENTRIES: ReadonlyMap<ArchiveCategory, ArchiveEntityHandler> =
  new Map<ArchiveCategory, ArchiveEntityHandler>([
    ["USER", userArchiveHandler],
    ["DEPARTMENT", departmentArchiveHandler],
    ["CUSTOM_ROLE", customRoleArchiveHandler],
  ]);

export function parseArchiveCategory(raw: unknown): ArchiveCategory | null {
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().toUpperCase();
  if (
    normalized === "USER" ||
    normalized === "DEPARTMENT" ||
    normalized === "CUSTOM_ROLE"
  ) {
    return REGISTRY_ENTRIES.has(normalized) ? normalized : null;
  }
  return null;
}

export function getArchiveHandler(
  category: ArchiveCategory,
): ArchiveEntityHandler {
  const handler = REGISTRY_ENTRIES.get(category);
  if (!handler) {
    throw new Error(`Unsupported Archive category: ${category}`);
  }
  return handler;
}

export function getSupportedArchiveHandlers(): ArchiveEntityHandler[] {
  return Array.from(REGISTRY_ENTRIES.values());
}

export function getSupportedArchiveCategories(): ArchiveCategoryDefinition[] {
  return Array.from(REGISTRY_ENTRIES.values()).map((h) => h.definition);
}
