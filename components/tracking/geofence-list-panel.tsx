"use client";

import { useMemo, useState } from "react";
import { validateGeofencePolygon } from "@/lib/geofences/geometry";
import { formatPolygonAreaLabel } from "@/lib/geofences/map-helpers";
import type {
  GeofenceDTO,
  GeofencePurposeValue,
  GeofenceStatusValue,
} from "@/lib/geofences/types";

interface GeofenceListPanelProps {
  geofences: GeofenceDTO[];
  selectedGeofenceId: string | null;
  canManage: boolean;
  onSelectGeofence: (geofenceId: string) => void;
  onFocusGeofence: (geofenceId: string) => void;
  onStartCreate: () => void;
  onStartEdit: (geofence: GeofenceDTO) => void;
  onRefreshGeofences: () => Promise<void>;
}

export default function GeofenceListPanel({
  geofences,
  selectedGeofenceId,
  canManage,
  onSelectGeofence,
  onFocusGeofence,
  onStartCreate,
  onStartEdit,
  onRefreshGeofences,
}: GeofenceListPanelProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<GeofenceStatusValue | "ALL">("ALL");
  const [purposeFilter, setPurposeFilter] = useState<GeofencePurposeValue | "ALL">(
    "ALL",
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filteredGeofences = useMemo(() => {
    const q = search.trim().toLowerCase();
    return geofences.filter((g) => {
      if (statusFilter !== "ALL" && g.status !== statusFilter) return false;
      if (purposeFilter !== "ALL" && g.purpose !== purposeFilter) return false;
      if (q) {
        const hay = `${g.name} ${g.description ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [geofences, search, statusFilter, purposeFilter]);

  async function handleToggleStatus(gf: GeofenceDTO) {
    setBusyId(gf.id);
    setFeedback(null);
    try {
      const nextStatus: GeofenceStatusValue =
        gf.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
      const res = await fetch(`/api/v1/transport/geofences/${gf.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const body = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !body.ok) {
        setFeedback(body.error ?? "Failed to update geofence status.");
        return;
      }
      await onRefreshGeofences();
    } catch {
      setFeedback("Network error while updating geofence status.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSoftDelete(gf: GeofenceDTO) {
    if (
      !window.confirm(
        `Archive geofence "${gf.name}"? Evaluation will stop immediately while preserving all historical events and alerts.`,
      )
    ) {
      return;
    }

    setBusyId(gf.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/transport/geofences/${gf.id}`, {
        method: "DELETE",
      });
      const body = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !body.ok) {
        setFeedback(body.error ?? "Failed to archive geofence.");
        return;
      }
      await onRefreshGeofences();
    } catch {
      setFeedback("Network error while archiving geofence.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-950">
            Operational & Restricted Geofences
          </h2>
          <p className="text-xs text-slate-500">
            Configure polygon boundaries, vehicle scopes, No-Entry/No-Exit enforcement rules, and alert routing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void onRefreshGeofences()}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
          {canManage ? (
            <button
              type="button"
              onClick={onStartCreate}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              + Draw New Geofence
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search geofence name or description..."
          className="min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900"
        />
        <select
          aria-label="Filter geofences by purpose"
          value={purposeFilter}
          onChange={(e) =>
            setPurposeFilter(e.target.value as GeofencePurposeValue | "ALL")
          }
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
        >
          <option value="ALL">All Purposes</option>
          <option value="OPERATIONAL">Operational</option>
          <option value="RESTRICTED">Restricted</option>
        </select>
        <select
          aria-label="Filter geofences by status"
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as GeofenceStatusValue | "ALL")
          }
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </select>
      </div>

      {feedback ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          {feedback}
        </div>
      ) : null}

      {filteredGeofences.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
          {geofences.length === 0
            ? 'No geofences configured yet. Click "+ Draw New Geofence" to draw a polygon on the map.'
            : "No geofences match your active filters."}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filteredGeofences.map((gf) => {
            const isSelected = selectedGeofenceId === gf.id;
            const parsedGeom = validateGeofencePolygon(gf.geometry);
            const areaText = parsedGeom.ok
              ? formatPolygonAreaLabel(parsedGeom.approxAreaSqMeters)
              : "Polygon";
            const busy = busyId === gf.id;

            return (
              <div
                key={gf.id}
                onClick={() => onSelectGeofence(gf.id)}
                className={`cursor-pointer rounded-xl border p-3.5 text-xs transition ${
                  isSelected
                    ? "border-slate-900 bg-slate-50/70 ring-1 ring-slate-900/10"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-950">{gf.name}</h3>
                    {gf.description ? (
                      <p className="mt-0.5 text-[11px] text-slate-600">
                        {gf.description}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {gf.purpose === "RESTRICTED" ? (
                      <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-800">
                        RESTRICTED •{" "}
                        {gf.restrictionRule === "NO_ENTRY" ? "NO ENTRY" : "NO EXIT"}
                      </span>
                    ) : (
                      <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                        OPERATIONAL
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        gf.status === "ACTIVE"
                          ? "bg-emerald-50 text-emerald-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {gf.status}
                    </span>
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
                  <span>
                    Scope:{" "}
                    <strong className="text-slate-800">
                      {gf.vehicleScope === "ALL_ORGANIZATION_VEHICLES"
                        ? "All Org Vehicles"
                        : `${gf.assignedVehicles.length} Selected Vehicle(s)`}
                    </strong>
                  </span>
                  <span>
                    Inside Now:{" "}
                    <strong className="text-slate-800">
                      {gf.insideVehicleCount}
                    </strong>
                  </span>
                  <span>
                    Events:{" "}
                    <strong className="text-slate-800">{gf.eventCount}</strong>
                  </span>
                  <span>
                    Area: <strong className="text-slate-800">{areaText}</strong>
                  </span>
                </div>

                {gf.vehicleScope === "SELECTED_VEHICLES" &&
                gf.assignedVehicles.length > 0 ? (
                  <p className="mt-1 truncate text-[11px] text-slate-500">
                    Vehicles:{" "}
                    {gf.assignedVehicles
                      .map((v) => v.registrationNumber)
                      .join(", ")}
                  </p>
                ) : null}

                <div
                  className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="text-[11px] text-slate-500">
                    {gf.purpose === "RESTRICTED"
                      ? gf.violationAlertEnabled
                        ? `Alerts: ${gf.violationAlertSeverity}`
                        : "Violation alerts off"
                      : `Alerts: ${
                          [
                            gf.alertOnEntry ? "Entry" : null,
                            gf.alertOnExit ? "Exit" : null,
                          ]
                            .filter(Boolean)
                            .join(" & ") || "Disabled"
                        }`}
                  </span>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onFocusGeofence(gf.id)}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Focus Map
                    </button>
                    {canManage ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onStartEdit(gf)}
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleStatus(gf)}
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          {gf.status === "ACTIVE" ? "Deactivate" : "Activate"}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSoftDelete(gf)}
                          className="rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                        >
                          Archive
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
