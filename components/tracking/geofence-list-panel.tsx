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
    <section className="geofencing-side-panel">
      <div className="geofencing-panel-header">
        <div>
          <h2 className="geofencing-panel-title">
            Operational & Restricted Geofences
          </h2>
          <p className="geofencing-panel-description">
            Configure polygon boundaries, vehicle scopes, No-Entry/No-Exit enforcement rules, and alert routing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void onRefreshGeofences()}
            className="geofencing-secondary-btn"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
            Refresh
          </button>
          {canManage ? (
            <button
              type="button"
              onClick={onStartCreate}
              className="geofencing-primary-btn"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              Draw New Geofence
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search geofence name or description..."
          className="geofencing-input"
        />
        <select
          aria-label="Filter geofences by purpose"
          value={purposeFilter}
          onChange={(e) =>
            setPurposeFilter(e.target.value as GeofencePurposeValue | "ALL")
          }
          className="geofencing-select"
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
          className="geofencing-select"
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
        <div className="rounded-lg border border-dashed rgba(71, 85, 105, 0.5) bg-slate-50 p-6 text-center text-sm" style={{borderColor: 'rgba(71, 85, 105, 0.5)'}}>
          <p className="geofencing-list-item-meta">
            {geofences.length === 0
              ? 'No geofences configured yet. Click "Draw New Geofence" to draw a polygon on the map.'
              : "No geofences match your active filters."}
          </p>
        </div>
      ) : (
        <div className="geofencing-list-container" style={{maxHeight: '500px'}}>
          {filteredGeofences.map((gf) => {
            const isSelected = selectedGeofenceId === gf.id;
            const parsedGeom = validateGeofencePolygon(gf.geometry);
            const areaText = parsedGeom.ok
              ? formatPolygonAreaLabel(parsedGeom.approxAreaSqMeters)
              : "Polygon";
            const busy = busyId === gf.id;

            return (
              <button
                key={gf.id}
                type="button"
                onClick={() => onSelectGeofence(gf.id)}
                className={`geofencing-list-item ${
                  isSelected ? "geofencing-list-item-selected" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-3 w-full">
                  <div className="flex-1 min-w-0 text-left">
                    <h3 className="geofencing-list-item-name">{gf.name}</h3>
                    {gf.description ? (
                      <p className="geofencing-list-item-meta mt-1">
                        {gf.description}
                      </p>
                    ) : null}
                    <p className="geofencing-list-item-meta mt-1">
                      {areaText} • {gf.eventCount} events
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 flex-shrink-0">
                    {gf.purpose === "RESTRICTED" ? (
                      <span className="geofencing-status-badge geofencing-status-restricted">
                        {gf.restrictionRule === "NO_ENTRY" ? "NO ENTRY" : "NO EXIT"}
                      </span>
                    ) : (
                      <span className="geofencing-status-badge" style={{background: 'rgba(59, 130, 246, 0.25)', color: '#2563eb'}}>
                        OPS
                      </span>
                    )}
                    <span className={`geofencing-status-badge ${
                      gf.status === "ACTIVE" 
                        ? "geofencing-status-active" 
                        : "geofencing-status-inactive"
                    }`}>
                      {gf.status}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
