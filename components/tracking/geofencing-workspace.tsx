"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import type {
  GeoJsonPolygonGeometry,
  GeoJsonPosition,
} from "@/lib/geofences/geometry";
import type {
  GeofenceDTO,
  GeofencePurposeValue,
  GeofenceVehicleSelectorItem,
  PaginatedGeofenceEventsResult,
} from "@/lib/geofences/types";
import GeofenceEditorPanel from "./geofence-editor-panel";
import GeofenceEventsPanel from "./geofence-events-panel";
import GeofenceListPanel from "./geofence-list-panel";
import LiveFleetMap, { type GeofenceDrawingState } from "./live-fleet-map";

interface GeofencingWorkspaceProps {
  organizationName: string;
  initialGeofences: GeofenceDTO[];
  initialVehicles: GeofenceVehicleSelectorItem[];
  initialEvents: PaginatedGeofenceEventsResult;
  initialTab?: "zones" | "events";
  initialSelectedGeofenceId?: string | null;
  initialEventVehicleId?: string | null;
  canManage: boolean;
  canViewReports?: boolean;
}

export default function GeofencingWorkspace({
  organizationName,
  initialGeofences,
  initialVehicles,
  initialEvents,
  initialTab = "zones",
  initialSelectedGeofenceId = null,
  initialEventVehicleId = null,
  canManage,
  canViewReports = false,
}: GeofencingWorkspaceProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"zones" | "events">(initialTab);
  const [geofences, setGeofences] = useState<GeofenceDTO[]>(initialGeofences);
  const [vehicles, setVehicles] =
    useState<GeofenceVehicleSelectorItem[]>(initialVehicles);
  const [selectedGeofenceId, setSelectedGeofenceId] = useState<string | null>(
    initialSelectedGeofenceId,
  );
  const [focusGeofenceSequence, setFocusGeofenceSequence] = useState(() =>
    initialSelectedGeofenceId ? 1 : 0,
  );
  const [eventsRefreshTrigger, setEventsRefreshTrigger] = useState(0);

  const [drawSession, setDrawSession] = useState<{
    mode: "create" | "edit";
    targetGeofence: GeofenceDTO | null;
    vertices: GeoJsonPosition[];
    previewGeometry: GeoJsonPolygonGeometry | null;
    purpose: GeofencePurposeValue;
  } | null>(null);

  const refreshGeofences = useCallback(async () => {
    try {
      const res = await fetch(
        "/api/v1/transport/geofences?includeVehicles=1",
        { cache: "no-store" },
      );
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        data?: {
          geofences?: GeofenceDTO[];
          vehicles?: GeofenceVehicleSelectorItem[];
        };
      } | null;

      if (res.ok && json?.ok && Array.isArray(json.data?.geofences)) {
        setGeofences(json.data.geofences);
        if (Array.isArray(json.data.vehicles)) {
          setVehicles(json.data.vehicles);
        }
        setEventsRefreshTrigger((n) => n + 1);
      }
    } catch {
      // Transient network errors tolerated cleanly
    }
  }, []);

  const stats = useMemo(() => {
    const active = geofences.filter((g) => g.status === "ACTIVE").length;
    const restricted = geofences.filter(
      (g) => g.purpose === "RESTRICTED" && g.status === "ACTIVE",
    ).length;
    const totalEvents = geofences.reduce((acc, g) => acc + g.eventCount, 0);
    return {
      total: geofences.length,
      active,
      restricted,
      totalEvents,
    };
  }, [geofences]);

  function startCreateSession() {
    if (!canManage) return;
    setActiveTab("zones");
    setDrawSession({
      mode: "create",
      targetGeofence: null,
      vertices: [],
      previewGeometry: null,
      purpose: "OPERATIONAL",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function startEditSession(gf: GeofenceDTO) {
    if (!canManage) return;
    setActiveTab("zones");
    setSelectedGeofenceId(gf.id);
    setFocusGeofenceSequence((n) => n + 1);
    const outer = gf.geometry.coordinates[0] ?? [];
    const vertices = outer.length >= 2 ? outer.slice(0, -1) : outer;
    setDrawSession({
      mode: "edit",
      targetGeofence: gf,
      vertices,
      previewGeometry: gf.geometry.coordinates.length > 1 ? gf.geometry : null,
      purpose: gf.purpose,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <main className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-sky-700">
            Geofencing & Zone Enforcement
          </p>
          <h1 className="mt-0.5 text-2xl font-bold text-slate-950">
            Operational & Restricted Geofences
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage boundary polygons, No-Entry/No-Exit vehicle enforcement rules, and violation history for{" "}
            <span className="font-medium text-slate-800">{organizationName}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/transport/tracking"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Live Tracking Map
          </Link>
          <button
            type="button"
            onClick={() => void refreshGeofences()}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
          {canManage ? (
            <button
              type="button"
              onClick={startCreateSession}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              + Draw New Geofence
            </button>
          ) : null}
        </div>
      </header>

      {/* Summary metrics */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Total Geofences</p>
          <p className="mt-1 text-xl font-bold text-slate-950">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Active Zones</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">
            {stats.active}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Active Restricted</p>
          <p className="mt-1 text-xl font-bold text-red-700">
            {stats.restricted}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Recorded Events</p>
          <p className="mt-1 text-xl font-bold text-sky-700">
            {stats.totalEvents}
          </p>
        </div>
      </section>

      {/* Interactive Map Canvas + Optional Side-by-Side Polygon Editor */}
      <section
        className={`grid gap-4 ${drawSession ? "lg:grid-cols-12" : "grid-cols-1"}`}
      >
        <div className={drawSession ? "lg:col-span-7" : "col-span-1"}>
          <div className={drawSession ? "h-[580px] w-full" : "h-[460px] w-full"}>
            <LiveFleetMap
              vehicles={[]}
              selectedVehicleId={null}
              onSelectVehicle={() => undefined}
              geofences={geofences}
              showGeofences={true}
              showVehicleLegend={false}
              selectedGeofenceId={selectedGeofenceId}
              onSelectGeofence={(gId) => {
                setSelectedGeofenceId(gId);
                setActiveTab("zones");
              }}
              focusGeofenceSequence={focusGeofenceSequence}
              drawingState={
                drawSession
                  ? ({
                      active: true,
                      vertices: drawSession.vertices,
                      previewGeometry: drawSession.previewGeometry,
                      purpose: drawSession.purpose,
                      onChangeVertices: (nextVertices) =>
                        setDrawSession((prev) =>
                          prev
                            ? {
                                ...prev,
                                vertices: nextVertices,
                                previewGeometry: null,
                              }
                            : null,
                        ),
                    } satisfies GeofenceDrawingState)
                  : null
              }
            />
          </div>
        </div>

        {drawSession ? (
          <div className="h-[580px] lg:col-span-5">
            <GeofenceEditorPanel
              key={drawSession.targetGeofence?.id ?? "new-geofence"}
              mode={drawSession.mode}
              initialGeofence={drawSession.targetGeofence}
              vehicles={vehicles}
              drawVertices={drawSession.vertices}
              previewGeometry={drawSession.previewGeometry}
              drawPurpose={drawSession.purpose}
              onChangeDrawPurpose={(purpose) =>
                setDrawSession((prev) => (prev ? { ...prev, purpose } : null))
              }
              onChangeDrawGeometry={(vertices, previewGeometry) =>
                setDrawSession((prev) =>
                  prev ? { ...prev, vertices, previewGeometry } : null,
                )
              }
              onCancel={() => setDrawSession(null)}
              onSaved={(saved) => {
                setDrawSession(null);
                setSelectedGeofenceId(saved.id);
                setFocusGeofenceSequence((n) => n + 1);
                setActiveTab("zones");
                void refreshGeofences();
              }}
            />
          </div>
        ) : null}
      </section>

      {/* Sub-navigation Tabs: Zones List vs Event History */}
      <nav
        aria-label="Geofencing workspace views"
        className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2 text-xs font-semibold"
      >
        <button
          type="button"
          onClick={() => setActiveTab("zones")}
          className={`rounded-lg px-3 py-1.5 transition ${
            activeTab === "zones"
              ? "bg-slate-900 text-white"
              : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Geofence Zones ({geofences.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("events")}
          className={`rounded-lg px-3 py-1.5 transition ${
            activeTab === "events"
              ? "bg-slate-900 text-white"
              : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Event & Violation History ({initialEvents.totalCount})
        </button>
      </nav>

      {activeTab === "zones" ? (
        <GeofenceListPanel
          geofences={geofences}
          selectedGeofenceId={selectedGeofenceId}
          canManage={canManage}
          onSelectGeofence={(gId) => setSelectedGeofenceId(gId)}
          onFocusGeofence={(gId) => {
            setSelectedGeofenceId(gId);
            setFocusGeofenceSequence((n) => n + 1);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onStartCreate={startCreateSession}
          onStartEdit={startEditSession}
          onRefreshGeofences={refreshGeofences}
        />
      ) : (
        <GeofenceEventsPanel
          initialData={initialEvents}
          geofences={geofences}
          vehicles={vehicles}
          initialGeofenceId={initialSelectedGeofenceId ?? "ALL"}
          initialVehicleId={initialEventVehicleId ?? "ALL"}
          refreshTrigger={eventsRefreshTrigger}
          canViewReports={canViewReports}
          onFocusVehicle={(vId) => {
            router.push(`/transport/tracking?vehicleId=${encodeURIComponent(vId)}`);
          }}
          onFocusGeofence={(gId) => {
            setSelectedGeofenceId(gId);
            setFocusGeofenceSequence((n) => n + 1);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}
    </main>
  );
}
