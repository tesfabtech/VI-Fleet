import type { OrganizationStatus } from "@prisma/client";
import { formatOrganizationStatus } from "@/lib/admin/organization-helpers";

const STATUS_STYLES: Record<OrganizationStatus, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-800 border-emerald-200",
  INACTIVE: "bg-slate-100 text-slate-700 border-slate-200",
  SUSPENDED: "bg-rose-50 text-rose-800 border-rose-200",
};

const STATUS_DOT_STYLES: Record<OrganizationStatus, string> = {
  ACTIVE: "bg-emerald-500",
  INACTIVE: "bg-slate-400",
  SUSPENDED: "bg-rose-500",
};

export default function OrganizationStatusBadge({
  status,
  size = "sm",
}: {
  status: OrganizationStatus;
  size?: "sm" | "md";
}) {
  const paddingClass =
    size === "md" ? "px-3 py-1.5 text-xs" : "px-2.5 py-1 text-xs";

  return (
    <span
      className={`inline-flex w-fit items-center gap-1.5 rounded-full border font-semibold ${paddingClass} ${
        STATUS_STYLES[status] ?? "bg-slate-100 text-slate-700 border-slate-200"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT_STYLES[status] ?? "bg-slate-400"}`}
        aria-hidden="true"
      />
      {formatOrganizationStatus(status)}
    </span>
  );
}
