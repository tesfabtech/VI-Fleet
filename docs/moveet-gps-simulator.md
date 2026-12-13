# Moveet Development GPS Simulator Integration

> [!NOTE]
> The complete Moveet integration handbook — including Addis Ababa Ethiopian OSM map setup, Windows Node 26/24 workflow (`npm.cmd`), WebSocket inspection, and troubleshooting — now lives in [docs/gps/07-gps-simulator-moveet.md](gps/07-gps-simulator-moveet.md). See also the full [VI-Fleet GPS Handbook](gps/README.md).

VI-Fleet keeps its telemetry ingestion pipeline completely GPS-provider independent.
The [Moveet](https://github.com/ivannovazzi/moveet) simulator runs externally in its own repository/runtime (Moveet requires Node.js 26+, whereas VI-Fleet runs on Node.js 24 LTS) and streams telemetry through the same authenticated HTTP API (`POST /api/v1/gps/ingest`) used by hardware and OEM trackers.

## 1. Prerequisites

1. A running VI-Fleet local server (`npm run dev` on `http://localhost:3000`).
2. An external checkout of Moveet running on Node.js 26+ (listening on `ws://localhost:5010`).
3. At least one vehicle in VI-Fleet with a registered GPS device of type **`SIMULATOR`**:
   - Open **`/transport/tracking`** or **`/transport/vehicles/<id>`** as a Transport Manager.
   - Click **Register GPS Device**, choose **`SIMULATOR`**, bind it to the target vehicle, and copy the one-time Bearer token (`vf_gps_...`).

> [!IMPORTANT]
> Never commit device tokens or local mapping files (`moveet-tokens.local.json`) to Git.

## 2. Configure Token Mapping

Create a local untracked JSON file `moveet-tokens.local.json` in your working directory (or pass `MOVEET_TOKEN_MAP_JSON`):

```json
{
  "veh-1": "vf_gps_<paste-one-time-token-for-vehicle-1>",
  "veh-2": "vf_gps_<paste-one-time-token-for-vehicle-2>"
}
```

Keys match either Moveet's simulated `vehicle.id` or `vehicle.name`.

## 3. Run the External Bridge

Using Node.js 24 built-in `WebSocket` and `fetch` (no additional npm packages needed):

```powershell
$env:MOVEET_WS_URL = "ws://localhost:5010"
$env:VI_FLEET_BASE_URL = "http://localhost:3000"
$env:MOVEET_TOKEN_MAP_PATH = ".\moveet-tokens.local.json"
node .\scripts\moveet-gps-bridge.mjs
```

Optional environment variables:

- `MOVEET_MIN_INTERVAL_MS` (default `2000`): Minimum milliseconds between forwarded pings per simulated vehicle.
- `MOVEET_TOKEN_MAP_JSON`: Inline JSON object overriding `MOVEET_TOKEN_MAP_PATH`.

## 4. Verifying End-to-End Flow

1. Start Moveet simulation (even with no active VI-Fleet trip). Watch `/transport/tracking` — vehicle markers appear live via SSE with `sourceType: SIMULATOR` and `activeTrip: null`.
2. Start a VI-Fleet trip assigned to that vehicle. Subsequent Moveet pings automatically receive `tripId` association inside VI-Fleet's core pipeline (`GPSLocation.tripId` and `VehicleTrackingState.activeTripId`).
3. Complete or cancel the trip. VI-Fleet finalizes `TripTrackingSummary`, stops associating new pings to the ended trip, and continues vehicle-level tracking cleanly.
