# 11 — Smartphone GPS Integration

## Purpose

This guide documents how VI-Fleet currently handles **browser-based driver smartphone tracking** during active trips, its strict safety/security boundaries, its technical limitations on mobile browsers, and the future architecture for a native mobile app.

> **Status Split:**  
> - **IMPLEMENTED**: Server-side `SmartphoneTrackingSession`, `POST /api/v1/driver/tracking/locations`, `POST /api/v1/driver/tracking/heartbeat`, trip lifecycle open/close hooks, and [TripGpsTracker](../../components/driver/trip-gps-tracker.tsx) browser geolocation component.  
> - **PARTIALLY IMPLEMENTED / LIMITATION**: Relies on browser `navigator.geolocation.watchPosition` + `visibilitychange` + Screen Wake Lock — **does NOT support reliable background tracking when the mobile browser is closed or suspended by iOS/Android**.  
> - **FUTURE WORK**: Native Android/iOS mobile app (or wrapper with native foreground service / background location permissions).

Diagram: [diagrams/phone-gps-integration.mmd](diagrams/phone-gps-integration.mmd)

---

## 1. Implemented Browser Smartphone Tracking Behavior

1. **Driver UI ([components/driver/trip-gps-tracker.tsx](../../components/driver/trip-gps-tracker.tsx))**:
   - Activated on the driver's trip view when their assigned trip is `IN_PROGRESS`.
   - Uses `navigator.geolocation.watchPosition` (`enableHighAccuracy: true`, `maximumAge: 10000`, `timeout: 15000`) and throttles transmission (`MIN_TRANSMIT_INTERVAL_MS = 8000`).
   - Buffers up to `50` failed pings locally in `localStorage` (`vi-fleet-gps-buf:<tripId>`) during temporary network dropouts and flushes on reconnect.
   - Stops immediately when the server returns `409` / `401` / `403` (trip ended or reassigned), and **never blocks trip completion** if permission is denied or GPS is unavailable.
2. **Server Endpoints**:
   - `POST /api/v1/driver/tracking/locations`: Derives driver, active `IN_PROGRESS` trip, `vehicleId`, and `SmartphoneTrackingSession` strictly from the Auth.js session (`resolveDriverActiveTrackingSession()`). Rate limit: `60` req/min/driver, max `50` pings/request.
   - `POST /api/v1/driver/tracking/heartbeat`: Supports `HEARTBEAT`, `PAUSE`, `PERMISSION_DENIED`, and `STOP`.
3. **Strict Anti-Spoofing & Official Source Rules**:
   - Client-supplied `vehicleId`, `tripId`, `driverId`, or `organizationId` are never trusted.
   - Changing devices (`clientSessionKey`) safely marks the prior session `ENDED` (`SUPERSEDED_BY_NEW_DEVICE`) before opening a new active session.
   - `evaluateSourceAuthorityInTx()` enforces that `SMARTPHONE` **never becomes the official vehicle primary/backup source** on `VehicleTrackingState`; it records supplementary trip-scoped points in `gps_locations`.

---

## 2. Mobile Browser Limitations (Important)

- **Foreground / Background Constraints**: Android Chrome and iOS Safari throttle or suspend `watchPosition` and timers as soon as the screen locks or the user switches apps.
- **Permission & Accuracy**: High battery drain in high-accuracy mode; indoor/urban signal loss may fall back to coarse Wi-Fi/cell fixes (`accuracyM > 150` is filtered from official transitions).
- Because of these OS constraints, VI-Fleet explicitly warns drivers in the UI that browser tracking requires keeping the screen/page active, and treats smartphone GPS as **trip-scoped supplementary telemetry**.

---

## 3. Future Native Mobile App Architecture (**FUTURE WORK**)

When building a dedicated Android/iOS driver app:
- **Android**: Use `ACCESS_FINE_LOCATION` + `ACCESS_BACKGROUND_LOCATION` with a persistent **Foreground Service notification** while a trip is `IN_PROGRESS`, honoring battery optimization exemptions transparently.
- **iOS**: Use `CLLocationManager` (`allowsBackgroundLocationUpdates = true`, explicit `"Always"` or `"While Using"` consent flow with active location indicator).
- **Offline Storage & Sync**: Persist queued fixes in encrypted local SQLite/storage on the phone and batch-upload on connectivity restore using driver JWT/session auth into `/api/v1/driver/tracking/locations` (with `externalEventId` to keep retries idempotent).
- **Privacy & Consent**: Capture explicit driver tracking consent during onboarding and automatically terminate location collection the instant a trip transitions out of `IN_PROGRESS`.

---

## Related Documentation

- [02 — VI-Fleet GPS Architecture](02-vi-fleet-gps-architecture.md)
- [06 — Live Tracking & Trip Integration](06-live-tracking-and-trip-integration.md)
- [12 — GPS Source Priority & Failover](12-gps-source-priority-and-failover.md)
