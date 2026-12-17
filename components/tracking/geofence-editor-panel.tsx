"use client";

import { useMemo, useState } from "react";
import {
  buildClosedPolygonFromVertices,
  parseGeofencePolygonText,
  validateGeofencePolygon,
  type GeoJsonPolygonGeometry,
  type GeoJsonPosition,
} from "@/lib/geofences/geometry";
import { formatPolygonAreaLabel } from "@/lib/geofences/map-helpers";
import {
  GEOFENCE_NAME_MAX_LENGTH,
  type GeofenceAlertSeverityValue,
  type GeofenceDTO,
  type GeofencePurposeValue,
  type GeofenceRestrictionRuleValue,
  type GeofenceStatusValue,
  type GeofenceVehicleScopeValue,
  type GeofenceVehicleSelectorItem,
} from "@/lib/geofences/types";

interface GeofenceEditorPanelProps {
  mode: "create" | "edit";
  initialGeofence: GeofenceDTO | null;
  vehicles: GeofenceVehicleSelectorItem[];
  drawVertices: GeoJsonPosition[];
  previewGeometry: GeoJsonPolygonGeometry | null;
  drawPurpose: GeofencePurposeValue;
  onChangeDrawPurpose: (purpose: GeofencePurposeValue) => void;
  onChangeDrawGeometry: (
    vertices: GeoJsonPosition[],
    previewGeometry: GeoJsonPolygonGeometry | null,
  ) => void;
  onCancel: () => void;
  onSaved: (geofence: GeofenceDTO) => void;
}

export default function GeofenceEditorPanel({
  mode,
  initialGeofence,
  vehicles,
  drawVertices,
  previewGeometry,
  drawPurpose,
  onChangeDrawPurpose,
  onChangeDrawGeometry,
  onCancel,
  onSaved,
}: GeofenceEditorPanelProps) {
  const [name, setName] = useState(initialGeofence?.name ?? "");
  const [description, setDescription] = useState(initialGeofence?.description ?? "");
  const [status, setStatus] = useState<GeofenceStatusValue>(
    initialGeofence?.status ?? "ACTIVE",
  );
  const [restrictionRule, setRestrictionRule] =
    useState<GeofenceRestrictionRuleValue>(
      initialGeofence?.restrictionRule ?? "NO_ENTRY",
    );
  const [vehicleScope, setVehicleScope] = useState<GeofenceVehicleScopeValue>(
    initialGeofence?.vehicleScope ?? "ALL_ORGANIZATION_VEHICLES",
  );
  const [selectedVehicleIds, setSelectedVehicleIds] = useState<string[]>(() =>
    initialGeofence ? initialGeofence.assignedVehicles.map((v) => v.vehicleId) : [],
  );
  const [vehicleSearch, setVehicleSearch] = useState("");
  const [alertOnEntry, setAlertOnEntry] = useState(
    initialGeofence?.alertOnEntry ?? true,
  );
  const [alertOnExit, setAlertOnExit] = useState(
    initialGeofence?.alertOnExit ?? true,
  );
  const [violationAlertEnabled, setViolationAlertEnabled] = useState(
    initialGeofence?.violationAlertEnabled ?? true,
  );
  const [violationAlertSeverity, setViolationAlertSeverity] =
    useState<GeofenceAlertSeverityValue>(
      initialGeofence?.violationAlertSeverity ?? "CRITICAL",
    );

  const [textareaOverride, setTextareaOverride] = useState<{
    syncKey: string;
    text: string;
    parseError: string | null;
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const derivedSyncKey = useMemo(
    () =>
      JSON.stringify({
        v: drawVertices,
        p: previewGeometry,
      }),
    [drawVertices, previewGeometry],
  );

  const derivedGeometryText = useMemo(() => {
    if (previewGeometry) {
      return JSON.stringify(previewGeometry, null, 2);
    }
    if (drawVertices.length === 0) {
      return "";
    }
    const geom =
      drawVertices.length >= 3
        ? buildClosedPolygonFromVertices(drawVertices)
        : {
            type: "Polygon",
            coordinates: [drawVertices],
          };
    return JSON.stringify(geom, null, 2);
  }, [drawVertices, previewGeometry]);

  const activeOverride =
    textareaOverride && textareaOverride.syncKey === derivedSyncKey
      ? textareaOverride
      : null;

  const geometryText = activeOverride ? activeOverride.text : derivedGeometryText;
  const textareaParseError = activeOverride ? activeOverride.parseError : null;

  const effectiveGeometry = useMemo<GeoJsonPolygonGeometry | null>(() => {
    if (previewGeometry) return previewGeometry;
    if (drawVertices.length >= 3) {
      return buildClosedPolygonFromVertices(drawVertices);
    }
    return null;
  }, [drawVertices, previewGeometry]);

  const geometryValidation = useMemo(() => {
    if (textareaParseError) {
      return { ok: false as const, error: textareaParseError };
    }
    if (!effectiveGeometry) {
      return {
        ok: false as const,
        error: "Click at least 3 distinct points on the map or enter GeoJSON Polygon coordinates.",
      };
    }
    return validateGeofencePolygon(effectiveGeometry);
  }, [effectiveGeometry, textareaParseError]);

  const filteredVehicles = useMemo(() => {
    const q = vehicleSearch.trim().toLowerCase();
    if (!q) return vehicles;
    return vehicles.filter(
      (v) =>
        v.registrationNumber.toLowerCase().includes(q) ||
        `${v.make ?? ""} ${v.model ?? ""}`.toLowerCase().includes(q),
    );
  }, [vehicles, vehicleSearch]);

  function handleTextareaChange(nextText: string) {
    if (!nextText.trim()) {
      const emptyKey = JSON.stringify({ v: [], p: null });
      setTextareaOverride({ syncKey: emptyKey, text: nextText, parseError: null });
      onChangeDrawGeometry([], null);
      return;
    }

    const parsed = parseGeofencePolygonText(nextText);
    if (!parsed.ok) {
      setTextareaOverride({
        syncKey: derivedSyncKey,
        text: nextText,
        parseError: parsed.error,
      });
      return;
    }

    const outer = parsed.geometry.coordinates[0];
    const outerOpenVertices = outer.slice(0, -1);
    const nextPreview = parsed.holeCount > 0 ? parsed.geometry : null;
    const nextKey = JSON.stringify({ v: outerOpenVertices, p: nextPreview });
    setTextareaOverride({ syncKey: nextKey, text: nextText, parseError: null });
    onChangeDrawGeometry(outerOpenVertices, nextPreview);
  }

  function handleUndoVertex() {
    if (drawVertices.length === 0) return;
    setTextareaOverride(null);
    onChangeDrawGeometry(drawVertices.slice(0, -1), null);
  }

  function handleResetPolygon() {
    setTextareaOverride(null);
    onChangeDrawGeometry([], null);
  }

  function toggleVehicleId(vehicleId: string) {
    setSelectedVehicleIds((prev) =>
      prev.includes(vehicleId)
        ? prev.filter((id) => id !== vehicleId)
        : [...prev, vehicleId],
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg("Geofence name is required.");
      return;
    }
    if (!geometryValidation.ok) {
      setErrorMsg(geometryValidation.error);
      return;
    }
    if (vehicleScope === "SELECTED_VEHICLES" && selectedVehicleIds.length === 0) {
      setErrorMsg("Select at least one vehicle for Selected Vehicles scope.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: trimmedName,
        description: description.trim() || null,
        geometry: geometryValidation.geometry,
        status,
        purpose: drawPurpose,
        restrictionRule: drawPurpose === "RESTRICTED" ? restrictionRule : null,
        vehicleScope,
        assignedVehicleIds:
          vehicleScope === "SELECTED_VEHICLES" ? selectedVehicleIds : [],
        alertOnEntry,
        alertOnExit,
        violationAlertEnabled,
        violationAlertSeverity,
      };

      const url =
        mode === "create"
          ? "/api/v1/transport/geofences"
          : `/api/v1/transport/geofences/${initialGeofence?.id}`;

      const res = await fetch(url, {
        method: mode === "create" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = (await res.json()) as {
        ok?: boolean;
        error?: string;
        data?: { geofence: GeofenceDTO };
      };

      if (!res.ok || !body.ok || !body.data?.geofence) {
        setErrorMsg(body.error ?? "Failed to save geofence.");
        return;
      }

      onSaved(body.data.geofence);
    } catch {
      setErrorMsg("Network error while saving geofence.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="flex h-full flex-col rounded-xl border border-slate-200 bg-white text-xs"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5">
        <div>
          <h3 className="text-sm font-bold text-slate-950">
            {mode === "create" ? "Draw New Geofence" : `Edit Geofence`}
          </h3>
          <p className="text-[11px] text-slate-500">
            Click map to place vertices; drag handles to adjust; right-click handle to delete.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
        {errorMsg ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            {errorMsg}
          </div>
        ) : null}

        <div>
          <label className="block font-semibold text-slate-800">
            Zone Name *
          </label>
          <input
            type="text"
            required
            maxLength={GEOFENCE_NAME_MAX_LENGTH}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Bole Depot or Restricted Airfield Perimeter"
            className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-800">
            Description
          </label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional operational instructions..."
            className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block font-semibold text-slate-800">
              Zone Purpose *
            </label>
            <select
              value={drawPurpose}
              onChange={(e) =>
                onChangeDrawPurpose(e.target.value as GeofencePurposeValue)
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
            >
              <option value="OPERATIONAL">Operational Zone</option>
              <option value="RESTRICTED">Restricted Zone</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-800">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as GeofenceStatusValue)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
            >
              <option value="ACTIVE">ACTIVE</option>
              <option value="INACTIVE">INACTIVE</option>
            </select>
          </div>
        </div>

        {drawPurpose === "RESTRICTED" ? (
          <div className="rounded-lg border border-red-200 bg-red-50/60 p-2.5 space-y-2">
            <div>
              <label className="block font-semibold text-red-900">
                Restriction Rule *
              </label>
              <select
                value={restrictionRule}
                onChange={(e) =>
                  setRestrictionRule(
                    e.target.value as GeofenceRestrictionRuleValue,
                  )
                }
                className="mt-1 w-full rounded-lg border border-red-300 bg-white px-2 py-1.5 text-xs text-slate-900"
              >
                <option value="NO_ENTRY">
                  NO_ENTRY — Violation when entering zone
                </option>
                <option value="NO_EXIT">
                  NO_EXIT — Violation when exiting zone
                </option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-1.5 font-medium text-red-900">
                <input
                  type="checkbox"
                  checked={violationAlertEnabled}
                  onChange={(e) => setViolationAlertEnabled(e.target.checked)}
                />
                Emit Violation Alert
              </label>
              <select
                aria-label="Violation Alert Severity"
                value={violationAlertSeverity}
                onChange={(e) =>
                  setViolationAlertSeverity(
                    e.target.value as GeofenceAlertSeverityValue,
                  )
                }
                disabled={!violationAlertEnabled}
                className="rounded border border-red-300 bg-white px-2 py-1 text-xs text-slate-900 disabled:opacity-50"
              >
                <option value="CRITICAL">CRITICAL</option>
                <option value="WARNING">WARNING</option>
                <option value="INFO">INFO</option>
              </select>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-2.5 space-y-1.5">
            <p className="font-semibold text-sky-900">
              Operational Zone Alerts
            </p>
            <div className="flex flex-wrap gap-4">
              <label className="inline-flex items-center gap-1.5 text-slate-800">
                <input
                  type="checkbox"
                  checked={alertOnEntry}
                  onChange={(e) => setAlertOnEntry(e.target.checked)}
                />
                Alert on Entry
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-800">
                <input
                  type="checkbox"
                  checked={alertOnExit}
                  onChange={(e) => setAlertOnExit(e.target.checked)}
                />
                Alert on Exit
              </label>
            </div>
          </div>
        )}

        <div>
          <label className="block font-semibold text-slate-800">
            Vehicle Scope
          </label>
          <select
            value={vehicleScope}
            onChange={(e) =>
              setVehicleScope(e.target.value as GeofenceVehicleScopeValue)
            }
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
          >
            <option value="ALL_ORGANIZATION_VEHICLES">
              All Organization Vehicles
            </option>
            <option value="SELECTED_VEHICLES">Selected Vehicles Only</option>
          </select>

          {vehicleScope === "SELECTED_VEHICLES" ? (
            <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <input
                  type="search"
                  value={vehicleSearch}
                  onChange={(e) => setVehicleSearch(e.target.value)}
                  placeholder="Filter vehicles..."
                  className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
                />
                <span className="text-[11px] font-medium text-slate-600">
                  {selectedVehicleIds.length} selected
                </span>
              </div>
              <div className="max-h-32 space-y-1 overflow-y-auto">
                {filteredVehicles.map((v) => {
                  const checked = selectedVehicleIds.includes(v.id);
                  return (
                    <label
                      key={v.id}
                      className="flex cursor-pointer items-center justify-between rounded px-1.5 py-1 hover:bg-white"
                    >
                      <span className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleVehicleId(v.id)}
                        />
                        <span className="font-semibold text-slate-900">
                          {v.registrationNumber}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {[v.make, v.model].filter(Boolean).join(" ")}
                        </span>
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {v.status}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        {/* Polygon Drawing & Synchronized GeoJSON Fallback */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-800">
              Polygon Geometry ({drawVertices.length} pts)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleUndoVertex}
                disabled={drawVertices.length === 0}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                Undo Point
              </button>
              <button
                type="button"
                onClick={handleResetPolygon}
                disabled={drawVertices.length === 0 && !geometryText}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                Reset
              </button>
            </div>
          </div>

          {geometryValidation.ok ? (
            <p className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-800">
              Valid GeoJSON Polygon • {geometryValidation.vertexCount} vertices
              {geometryValidation.holeCount > 0
                ? ` • ${geometryValidation.holeCount} hole(s)`
                : ""}{" "}
              • Est. area {formatPolygonAreaLabel(geometryValidation.approxAreaSqMeters)}
            </p>
          ) : (
            <p className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
              {geometryValidation.error}
            </p>
          )}

          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              GeoJSON Polygon / Coordinate Array [lng, lat]
            </label>
            <textarea
              rows={5}
              value={geometryText}
              onChange={(e) => handleTextareaChange(e.target.value)}
              placeholder='{"type":"Polygon","coordinates":[[[38.74,9.00],[38.76,9.00],[38.76,9.02],[38.74,9.02],[38.74,9.00]]]}'
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-mono text-[11px] text-slate-900"
            />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-3.5 py-2.5">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving || !geometryValidation.ok}
          className="rounded-lg bg-slate-900 px-3.5 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving
            ? "Saving..."
            : mode === "create"
              ? "Create Geofence"
              : "Save Changes"}
        </button>
      </div>
    </form>
  );
}
