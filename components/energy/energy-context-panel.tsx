type OrganizationOption = { id: string; name: string };

export default function EnergyContextPanel({
  isSystemAdministrator,
  organizationId,
  organizationName,
  organizations,
}: {
  isSystemAdministrator: boolean;
  organizationId?: string;
  organizationName?: string;
  organizations: OrganizationOption[];
}) {
  if (!isSystemAdministrator) return null;

  return (
    <section className="rounded-xl border border-blue-100 bg-blue-50/70 p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
            Organization context
          </p>
          <p className="mt-1 text-sm text-slate-700">
            {organizationName ? (
              <>
                Managing transport operations for{" "}
                <strong className="text-slate-950">{organizationName}</strong>.
              </>
            ) : (
              "Select an organization to manage vehicle fuel and maintenance records."
            )}
          </p>
        </div>
        {organizations.length > 0 && (
          <div className="flex flex-wrap items-end gap-2">
            <label
              htmlFor="org-select"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Organization
            </label>
            <select
              id="org-select"
              name="organizationId"
              defaultValue={organizationId ?? ""}
              required
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="" disabled>
                Choose organization...
              </option>
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </section>
  );
}
