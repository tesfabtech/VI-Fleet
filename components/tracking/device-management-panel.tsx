"use client";

import { useState, useTransition } from "react";
import type {
  GPSDeviceStatus,
  GPSSourceRecoveryPolicy,
  GPSSourceType,
} from "@prisma/client";
import type { LiveDeviceSummaryDTO } from "@/lib/gps/types";
import { formatCoordinatePair, formatRelativeAge } from "@/lib/gps/live-map-helpers";

export interface ManagedDeviceItem
  extends Omit<
    LiveDeviceSummaryDTO,
    "connectionStatus" | "effectiveConnectionStatus"
  > {
  connectionStatus: string;
  effectiveConnectionStatus: string;
  vehicleId?: string | null;
  vehicleRegistrationNumber?: string | null;
  authTokenPrefix?: string | null;
  hasToken?: boolean;
  notes?: string | null;
}

export interface TrackingAuditItem {
  id: string;
  action: string;
  actorLabel: string;
  reason: string | null;
  createdAt: string;
  deviceIdentifier?: string | null;
  vehicleRegistrationNumber?: string | null;
}

interface DeviceManagementPanelProps {
  vehicleId: string;
  vehicleRegistrationNumber: string;
  devices: ManagedDeviceItem[];
  activeGpsDeviceId?: string | null;
  activeSourceType?: GPSSourceType | null;
  isFallbackActive?: boolean;
  primaryRecoveredPending?: boolean;
  manualOverrideDeviceId?: string | null;
  manualOverrideReason?: string | null;
  audits?: TrackingAuditItem[];
  canManage: boolean;
  canOverride: boolean;
  onRefresh?: () => Promise<void> | void;
}

const SOURCE_TYPE_BADGE: Record<GPSSourceType, string> = {
  HARDWARE: "bg-indigo-100 text-indigo-800",
  OEM: "bg-sky-100 text-sky-800",
  SIMULATOR: "bg-amber-100 text-amber-800",
  SMARTPHONE: "bg-emerald-100 text-emerald-800",
};

const CONNECTION_BADGE: Record<string, string> = {
  ONLINE: "bg-emerald-100 text-emerald-800",
  STALE: "bg-amber-100 text-amber-800",
  DISCONNECTED: "bg-red-100 text-red-800",
  UNKNOWN: "bg-slate-100 text-slate-700",
};

export default function DeviceManagementPanel({
  vehicleId,
  vehicleRegistrationNumber,
  devices: initialDevices,
  activeGpsDeviceId,
  activeSourceType,
  isFallbackActive = false,
  primaryRecoveredPending = false,
  manualOverrideDeviceId,
  manualOverrideReason,
  audits: initialAudits = [],
  canManage,
  canOverride,
  onRefresh,
}: DeviceManagementPanelProps) {
  const [devices, setDevices] = useState<ManagedDeviceItem[]>(initialDevices);
  const [audits, setAudits] = useState<TrackingAuditItem[]>(initialAudits);
  const [revealedToken, setRevealedToken] = useState<{
    deviceIdentifier: string;
    token: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [showBindForm, setShowBindForm] = useState(false);
  const [unboundDevices, setUnboundDevices] = useState<ManagedDeviceItem[]>([]);
  const [bindDeviceId, setBindDeviceId] = useState("");
  const [bindSetPrimary, setBindSetPrimary] = useState(false);

  // Register form state
  const [deviceIdentifier, setDeviceIdentifier] = useState("");
  const [deviceModel, setDeviceModel] = useState("");
  const [sourceType, setSourceType] = useState<"HARDWARE" | "OEM" | "SIMULATOR">(
    "HARDWARE",
  );
  const [isPrimary, setIsPrimary] = useState(initialDevices.length === 0);
  const [priority, setPriority] = useState("100");
  const [recoveryPolicy, setRecoveryPolicy] =
    useState<GPSSourceRecoveryPolicy>("MANUAL");
  const [staleThresholdSeconds, setStaleThresholdSeconds] = useState("180");
  const [overrideReasonInput, setOverrideReasonInput] = useState("");
  const [copiedToken, setCopiedToken] = useState(false);
  const [isPending, startTransition] = useTransition();

  async function reloadVehicleDevices() {
    const res = await fetch(
      `/api/v1/transport/gps/devices?vehicleId=${encodeURIComponent(vehicleId)}&includeAudits=1`,
      { cache: "no-store" },
    );
    const json = await res.json().catch(() => null);
    if (res.ok && json?.ok) {
      setDevices(json.data.devices ?? []);
      setAudits(
        (json.data.audits ?? []).map(
          (a: {
            id: string;
            action: string;
            actorLabel: string;
            reason: string | null;
            createdAt: string;
            gpsDevice?: { deviceIdentifier?: string } | null;
            vehicle?: { registrationNumber?: string } | null;
          }) => ({
            id: a.id,
            action: a.action,
            actorLabel: a.actorLabel,
            reason: a.reason,
            createdAt: a.createdAt,
            deviceIdentifier: a.gpsDevice?.deviceIdentifier ?? null,
            vehicleRegistrationNumber: a.vehicle?.registrationNumber ?? null,
          }),
        ),
      );
    }
    if (onRefresh) {
      await onRefresh();
    }
  }

  async function loadUnboundDevices() {
    const res = await fetch("/api/v1/transport/gps/devices", { cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.ok) {
      const list = (json.data.devices ?? []).filter(
        (d: ManagedDeviceItem) => !d.vehicleId,
      );
      setUnboundDevices(list);
      if (list[0]) setBindDeviceId(list[0].id);
    }
  }

  function runAction(fn: () => Promise<void>) {
    setErrorMsg(null);
    setStatusMsg(null);
    startTransition(() => {
      void fn();
    });
  }

  function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    runAction(async () => {
      const res = await fetch("/api/v1/transport/gps/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceIdentifier: deviceIdentifier.trim(),
          deviceModel: deviceModel.trim() || null,
          sourceType,
          vehicleId,
          status: "ACTIVE",
          isPrimary,
          priority: Number(priority) || 100,
          autoFailoverEnabled: true,
          recoveryPolicy,
          staleThresholdSeconds: Number(staleThresholdSeconds) || 180,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setErrorMsg(json?.error ?? "Failed to register GPS device.");
        return;
      }

      setRevealedToken({
        deviceIdentifier: json.data.device.deviceIdentifier,
        token: json.data.rawToken,
      });
      setCopiedToken(false);
      setDeviceIdentifier("");
      setDeviceModel("");
      setShowRegisterForm(false);
      setStatusMsg(
        `Registered GPS device ${json.data.device.deviceIdentifier} on ${vehicleRegistrationNumber}.`,
      );
      await reloadVehicleDevices();
    });
  }

  function handleBindExisting(e: React.FormEvent) {
    e.preventDefault();
    if (!bindDeviceId) return;
    runAction(async () => {
      const res = await fetch(`/api/v1/transport/gps/devices/${bindDeviceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bind",
          vehicleId,
          setPrimary: bindSetPrimary,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setErrorMsg(json?.error ?? "Failed to bind GPS device.");
        return;
      }
      setShowBindForm(false);
      setStatusMsg("GPS device bound to vehicle.");
      await reloadVehicleDevices();
    });
  }

  function handleDevicePatch(
    deviceId: string,
    payload: Record<string, unknown>,
    successLabel: string,
  ) {
    runAction(async () => {
      const res = await fetch(`/api/v1/transport/gps/devices/${deviceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setErrorMsg(json?.error ?? "Device update failed.");
        return;
      }
      if (json.data?.rawToken && json.data?.device) {
        setRevealedToken({
          deviceIdentifier: json.data.device.deviceIdentifier,
          token: json.data.rawToken,
        });
        setCopiedToken(false);
      }
      setStatusMsg(successLabel);
      await reloadVehicleDevices();
    });
  }

  function handleManualOverride(deviceId: string) {
    const reason = overrideReasonInput.trim() || "Operator manual source selection";
    runAction(async () => {
      const res = await fetch("/api/v1/transport/gps/overrides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "setOverride",
          vehicleId,
          deviceId,
          reason,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setErrorMsg(json?.error ?? "Failed to set manual override.");
        return;
      }
      setOverrideReasonInput("");
      setStatusMsg("Manual GPS source override applied.");
      await reloadVehicleDevices();
    });
  }

  function handleClearOverride() {
    runAction(async () => {
      const res = await fetch(
        `/api/v1/transport/gps/overrides?vehicleId=${encodeURIComponent(vehicleId)}&reason=${encodeURIComponent("Operator cleared manual override")}`,
        { method: "DELETE" },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setErrorMsg(json?.error ?? "Failed to clear manual override.");
        return;
      }
      setStatusMsg("Manual source override cleared.");
      await reloadVehicleDevices();
    });
  }

  function handleApproveRecovery() {
    runAction(async () => {
      const res = await fetch("/api/v1/transport/gps/overrides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "approveRecovery",
          vehicleId,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setErrorMsg(json?.error ?? "Failed to approve primary recovery.");
        return;
      }
      setStatusMsg("Primary GPS source authority restored.");
      await reloadVehicleDevices();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            GPS Sources &amp; Failover ({vehicleRegistrationNumber})
          </h3>
          <p className="text-xs text-slate-500">
            Active source:{" "}
            <span className="font-medium text-slate-700">
              {activeSourceType ?? "None"}
            </span>
            {isFallbackActive ? " • Fallback active" : ""}
            {manualOverrideDeviceId ? " • Manual override active" : ""}
          </p>
        </div>

        {canManage ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShowRegisterForm((v) => !v);
                setShowBindForm(false);
              }}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              {showRegisterForm ? "Cancel" : "Register GPS Device"}
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !showBindForm;
                setShowBindForm(next);
                setShowRegisterForm(false);
                if (next) void loadUnboundDevices();
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {showBindForm ? "Cancel" : "Bind Existing"}
            </button>
          </div>
        ) : null}
      </div>

      {errorMsg ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
          {errorMsg}
        </p>
      ) : null}
      {statusMsg ? (
        <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {statusMsg}
        </p>
      ) : null}

      {primaryRecoveredPending && canOverride ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
          <div className="text-xs text-amber-900">
            <p className="font-semibold">Primary GPS source has recovered</p>
            <p>
              Manual recovery policy is enabled. Approve to switch official vehicle tracking back to the primary device.
            </p>
          </div>
          <button
            type="button"
            disabled={isPending}
            onClick={handleApproveRecovery}
            className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            Restore Primary Authority
          </button>
        </div>
      ) : null}

      {manualOverrideDeviceId ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3">
          <div className="text-xs text-indigo-900">
            <p className="font-semibold">Manual source override is active</p>
            <p>{manualOverrideReason ?? "Pinned to selected device by manager"}</p>
          </div>
          {canOverride ? (
            <button
              type="button"
              disabled={isPending}
              onClick={handleClearOverride}
              className="rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
            >
              Clear Override
            </button>
          ) : null}
        </div>
      ) : null}

      {revealedToken ? (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-950">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold">
              One-Time Ingestion Bearer Token ({revealedToken.deviceIdentifier})
            </p>
            <button
              type="button"
              onClick={() => setRevealedToken(null)}
              className="text-emerald-800 underline"
            >
              Dismiss
            </button>
          </div>
          <p className="mt-1 text-emerald-800">
            Copy this token now. VI-Fleet stores only a SHA-256 hash and will not show it again.
          </p>
          <div className="mt-2 flex items-center gap-2">
            <code className="flex-1 overflow-x-auto rounded border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900">
              {revealedToken.token}
            </code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(revealedToken.token);
                setCopiedToken(true);
              }}
              className="rounded bg-emerald-700 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-800"
            >
              {copiedToken ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      ) : null}

      {showRegisterForm && canManage ? (
        <form
          onSubmit={handleRegisterSubmit}
          className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="font-medium text-slate-700">Device Identifier *</span>
              <input
                required
                value={deviceIdentifier}
                onChange={(e) => setDeviceIdentifier(e.target.value)}
                placeholder="e.g. TEL-001 or MOVEET-SIM-01"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
              />
            </label>
            <label className="block">
              <span className="font-medium text-slate-700">Source Type *</span>
              <select
                value={sourceType}
                onChange={(e) =>
                  setSourceType(e.target.value as "HARDWARE" | "OEM" | "SIMULATOR")
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
              >
                <option value="HARDWARE">HARDWARE</option>
                <option value="OEM">OEM</option>
                <option value="SIMULATOR">SIMULATOR</option>
              </select>
            </label>
            <label className="block">
              <span className="font-medium text-slate-700">Model / Hardware</span>
              <input
                value={deviceModel}
                onChange={(e) => setDeviceModel(e.target.value)}
                placeholder="e.g. Teltonika FMB920"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
              />
            </label>
            <label className="block">
              <span className="font-medium text-slate-700">Recovery Policy</span>
              <select
                value={recoveryPolicy}
                onChange={(e) =>
                  setRecoveryPolicy(e.target.value as GPSSourceRecoveryPolicy)
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
              >
                <option value="MANUAL">MANUAL (require manager approval)</option>
                <option value="AUTO_AFTER_HEALTHY">AUTO_AFTER_HEALTHY</option>
              </select>
            </label>
            <label className="block">
              <span className="font-medium text-slate-700">Priority (lower = higher)</span>
              <input
                type="number"
                min={1}
                max={1000}
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
              />
            </label>
            <label className="block">
              <span className="font-medium text-slate-700">Stale Threshold (sec)</span>
              <input
                type="number"
                min={10}
                max={86400}
                value={staleThresholdSeconds}
                onChange={(e) => setStaleThresholdSeconds(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-slate-700">
            <input
              type="checkbox"
              checked={isPrimary}
              onChange={(e) => setIsPrimary(e.target.checked)}
            />
            <span>Set as Primary GPS source for {vehicleRegistrationNumber}</span>
          </label>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isPending}
              className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {isPending ? "Registering..." : "Create Device & Generate Token"}
            </button>
          </div>
        </form>
      ) : null}

      {showBindForm && canManage ? (
        <form
          onSubmit={handleBindExisting}
          className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs"
        >
          {unboundDevices.length === 0 ? (
            <p className="text-slate-600">
              No unbound GPS devices found in your organization. Register a new device instead.
            </p>
          ) : (
            <>
              <label className="block">
                <span className="font-medium text-slate-700">Select Unbound Device</span>
                <select
                  value={bindDeviceId}
                  onChange={(e) => setBindDeviceId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
                >
                  {unboundDevices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.deviceIdentifier} ({d.sourceType} • {d.status})
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={bindSetPrimary}
                  onChange={(e) => setBindSetPrimary(e.target.checked)}
                />
                <span>Promote to Primary GPS source on bind</span>
              </label>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                Bind Device
              </button>
            </>
          )}
        </form>
      ) : null}

      {devices.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
          No persistent GPS hardware, OEM telematics, or simulator devices bound to this vehicle.
          Driver smartphone tracking runs automatically during active IN_PROGRESS trips when permitted.
        </div>
      ) : (
        <div className="space-y-2.5">
          {devices.map((device) => {
            const isOfficial = activeGpsDeviceId === device.id;
            const isManualPinned = manualOverrideDeviceId === device.id;
            return (
              <div
                key={device.id}
                className={`rounded-xl border p-3 text-xs ${
                  isOfficial
                    ? "border-emerald-300 bg-emerald-50/40"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900">
                        {device.deviceIdentifier}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${SOURCE_TYPE_BADGE[device.sourceType]}`}
                      >
                        {device.sourceType}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${CONNECTION_BADGE[device.effectiveConnectionStatus] ?? CONNECTION_BADGE.UNKNOWN}`}
                      >
                        {device.effectiveConnectionStatus}
                      </span>
                      {device.isPrimary ? (
                        <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                          PRIMARY
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                          BACKUP (P{device.priority})
                        </span>
                      )}
                      {isOfficial ? (
                        <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-white">
                          OFFICIAL SOURCE
                        </span>
                      ) : null}
                      {isManualPinned ? (
                        <span className="rounded-full bg-indigo-700 px-2 py-0.5 text-[10px] font-semibold text-white">
                          OVERRIDDEN
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-slate-500">
                      Status: {device.status} • Token:{" "}
                      {device.authTokenPrefix ? `${device.authTokenPrefix}…` : "Issued"} •
                      Recovery: {device.recoveryPolicy} • Stale threshold:{" "}
                      {device.staleThresholdSeconds}s
                    </p>
                    <p className="mt-0.5 text-slate-500">
                      Last seen: {formatRelativeAge(device.lastSeenAt)} • Last pos:{" "}
                      {formatCoordinatePair(device.lastLatitude, device.lastLongitude)}
                    </p>
                  </div>
                </div>

                {(canManage || canOverride) ? (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
                    {canManage && !device.isPrimary && device.status === "ACTIVE" ? (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          handleDevicePatch(
                            device.id,
                            { action: "setPrimary" },
                            `Promoted ${device.deviceIdentifier} to Primary source.`,
                          )
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Set Primary
                      </button>
                    ) : null}
                    {canManage ? (
                      <>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            handleDevicePatch(
                              device.id,
                              {
                                action: "updateConfig",
                                status: (device.status === "ACTIVE"
                                  ? "INACTIVE"
                                  : "ACTIVE") as GPSDeviceStatus,
                              },
                              `Device ${device.deviceIdentifier} set to ${
                                device.status === "ACTIVE" ? "INACTIVE" : "ACTIVE"
                              }.`,
                            )
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {device.status === "ACTIVE" ? "Deactivate" : "Activate"}
                        </button>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            handleDevicePatch(
                              device.id,
                              { action: "rotateToken" },
                              `Rotated token for ${device.deviceIdentifier}.`,
                            )
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Rotate Token
                        </button>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            handleDevicePatch(
                              device.id,
                              { action: "unbind", reason: "Unbound from vehicle panel" },
                              `Unbound ${device.deviceIdentifier}.`,
                            )
                          }
                          className="rounded border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50"
                        >
                          Unbind
                        </button>
                      </>
                    ) : null}
                    {canOverride && device.status === "ACTIVE" && !isManualPinned ? (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleManualOverride(device.id)}
                        className="rounded border border-indigo-300 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-800 hover:bg-indigo-100"
                      >
                        Force Override
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {canOverride && devices.length > 0 ? (
        <div className="flex items-center gap-2 text-xs">
          <input
            value={overrideReasonInput}
            onChange={(e) => setOverrideReasonInput(e.target.value)}
            placeholder="Optional audit reason for manual override..."
            className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
          />
        </div>
      ) : null}

      {audits.length > 0 ? (
        <details className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
          <summary className="cursor-pointer font-semibold text-slate-800">
            Recent GPS Audit Trail ({audits.length})
          </summary>
          <ul className="mt-2 space-y-1.5">
            {audits.slice(0, 12).map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-1 last:border-b-0"
              >
                <div>
                  <span className="font-medium text-slate-900">{a.action}</span>
                  {a.deviceIdentifier ? (
                    <span className="text-slate-600"> ({a.deviceIdentifier})</span>
                  ) : null}
                  {a.reason ? (
                    <span className="text-slate-600"> — {a.reason}</span>
                  ) : null}
                </div>
                <span className="text-[11px] text-slate-500">
                  {a.actorLabel} • {formatRelativeAge(a.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
