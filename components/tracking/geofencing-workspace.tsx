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
    <main className="geofencing-page-container">
      <div className="geofencing-page-spacing">
        <header className="geofencing-page-header">
          <div className="geofencing-header-content">
            <p className="geofencing-page-eyebrow">
              Geofencing & Zone Enforcement
            </p>
            <h1 className="geofencing-page-title">
              Operational & Restricted Geofences
            </h1>
            <p className="geofencing-page-subtitle">
              Manage boundary polygons, No-Entry/No-Exit vehicle enforcement rules, and violation history for{" "}
              <span className="geofencing-org-name">{organizationName}</span>.
            </p>
          </div>

          <div className="geofencing-header-actions">
            <Link
              href="/transport/tracking"
              className="geofencing-secondary-btn"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
              </svg>
              Live Tracking Map
            </Link>
            <button
              type="button"
              onClick={() => void refreshGeofences()}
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
                onClick={startCreateSession}
                className="geofencing-primary-btn"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                </svg>
                Draw New Geofence
              </button>
            ) : null}
          </div>
        </header>

        {/* Interactive Map Canvas + Optional Side-by-Side Polygon Editor */}
        <section className="geofencing-side-panel">
          <div className="geofencing-panel-header">
            <div>
              <h2 className="geofencing-panel-title">Geofence Boundary Map</h2>
              <p className="geofencing-panel-description">
                Interactive map showing all operational and restricted zones with drawing tools for boundary management
              </p>
            </div>
          </div>

          <div
            className={`grid gap-4 ${drawSession ? "lg:grid-cols-12" : "grid-cols-1"}`}
          >
            <div className={drawSession ? "lg:col-span-7" : "col-span-1"}>
              <div className={`geofencing-map-container ${drawSession ? "h-[580px]" : "h-[460px]"}`}>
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
          </div>
        </section>

      {/* Sub-navigation Tabs: Zones List vs Event History */}
      <nav
        aria-label="Geofencing workspace views"
        className="geofencing-tabs-container"
      >
        <button
          type="button"
          onClick={() => setActiveTab("zones")}
          className={`geofencing-tab-btn ${
            activeTab === "zones" ? "geofencing-tab-btn-active" : ""
          }`}
        >
          Geofence Zones ({geofences.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("events")}
          className={`geofencing-tab-btn ${
            activeTab === "events" ? "geofencing-tab-btn-active" : ""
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
      </div>
    </main>
  );
}
