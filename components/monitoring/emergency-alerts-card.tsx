"use client";

import Link from "next/link";

interface Event {
  id: string;
  vehicleId: string;
  vehicleName: string;
  licensePlate: string | null;
  eventType: string;
  severity: string;
  detectedAt: Date;
  reason: string | null;
}

interface EmergencyAlertsCardProps {
  events: Event[];
}

const emergencyEventTypes = ["GPS_DISCONNECTED", "SPEEDING", "GEOFENCE_VIOLATION"];

export function EmergencyAlertsCard({ events }: EmergencyAlertsCardProps) {
  // Filter for emergency/critical alerts only
  const emergencyAlerts = events.filter(
    (event) =>
      event.severity === "CRITICAL" ||
      event.severity === "HIGH" ||
      emergencyEventTypes.includes(event.eventType)
  );

  const formatTime = (date: Date) => {
    const now = new Date();
    const eventDate = new Date(date);
    const diff = Math.floor((now.getTime() - eventDate.getTime()) / 1000);

    if (diff < 60) return "Just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  };

  const getEventIcon = (eventType: string) => {
    switch (eventType) {
      case "GPS_DISCONNECTED":
        return (
          <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <line x1="1" y1="1" x2="23" y2="23" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M16.72 11.06A10.94 10.94 0 0119 12.55M5 12.55a10.94 10.94 0 015.17-2.39" />
          </svg>
        );
      case "SPEEDING":
        return (
          <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
            <polyline points="17 6 23 6 23 12" />
          </svg>
        );
      case "GEOFENCE_VIOLATION":
        return (
          <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 2a10 10 0 100 20 10 10 0 000-20z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6l4 2" />
          </svg>
        );
      default:
        return (
          <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        );
    }
  };

  const getEventLabel = (eventType: string) => {
    switch (eventType) {
      case "GPS_DISCONNECTED":
        return "GPS Offline";
      case "SPEEDING":
        return "Speed Alert";
      case "GEOFENCE_VIOLATION":
        return "Geofence Violation";
      case "PROLONGED_IDLE":
        return "Prolonged Idling";
      default:
        return "Critical Alert";
    }
  };

  return (
    <div className="emergency-alerts-card">
      {/* Header */}
      <div className="emergency-alerts-header">
        <div className="emergency-alerts-header-content">
          <div className="emergency-alerts-icon-wrapper">
            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <div>
            <h2 className="emergency-alerts-title">Emergency Alerts</h2>
            <p className="emergency-alerts-description">Critical vehicle alerts requiring attention</p>
          </div>
        </div>
      </div>

      {/* Alert List */}
      <div className="emergency-alerts-content">
        {emergencyAlerts.length === 0 ? (
          <div className="emergency-alerts-empty">
            <div className="emergency-alerts-empty-icon">
              <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <p className="emergency-alerts-empty-title">No emergency alerts</p>
            <p className="emergency-alerts-empty-subtitle">
              All vehicles are operating within normal parameters
            </p>
          </div>
        ) : (
          <div className="emergency-alerts-list">
            {emergencyAlerts.slice(0, 5).map((alert) => (
              <div key={alert.id} className="emergency-alert-item">
                <div className="emergency-alert-icon">
                  {getEventIcon(alert.eventType)}
                </div>

                <div className="emergency-alert-content">
                  <div className="emergency-alert-header-row">
                    <div className="emergency-alert-info">
                      <h3 className="emergency-alert-label">{getEventLabel(alert.eventType)}</h3>
                      <span className="emergency-alert-severity">{alert.severity}</span>
                    </div>
                    <span className="emergency-alert-time">{formatTime(alert.detectedAt)}</span>
                  </div>

                  <div className="emergency-alert-vehicle">
                    <span className="emergency-alert-vehicle-name">{alert.vehicleName}</span>
                    {alert.licensePlate && (
                      <span className="emergency-alert-vehicle-plate">• {alert.licensePlate}</span>
                    )}
                  </div>

                  {alert.reason && (
                    <p className="emergency-alert-reason">{alert.reason}</p>
                  )}

                  <Link
                    href={`/transport/vehicles/${alert.vehicleId}`}
                    className="emergency-alert-action"
                  >
                    View Details
                    <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
