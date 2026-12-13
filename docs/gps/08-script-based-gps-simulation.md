# 08 — Script-Based GPS Simulation

## Purpose

This guide documents VI-Fleet's lightweight standalone CLI simulator ([scripts/gps-simulator.mjs](../../scripts/gps-simulator.mjs)) for sending controlled GPS telemetry directly to `POST /api/v1/gps/ingest` without starting Moveet or adding dependencies.

> **Status:** **IMPLEMENTED** ([scripts/gps-simulator.mjs](../../scripts/gps-simulator.mjs)).

Diagram: [diagrams/script-gps-ingestion.mmd](diagrams/script-gps-ingestion.mmd)

---

## 1. Comparison: Script Simulator vs. Moveet vs. Physical Hardware

| Dimension | `scripts/gps-simulator.mjs` | Moveet (`C:\Users\Tesfa\moveet`) | Physical Hardware Tracker |
| :--- | :--- | :--- | :--- |
| **Runtime** | Node.js 24 LTS (built-in `fetch`) | Node.js 26+ + UI/SQLite + bridge | Embedded MCU + GNSS + SIM card |
| **Movement realism** | Fixed point, dead-reckoning (`--move`), or explicit `--route` waypoints | Multi-vehicle A\* road routing on Addis Ababa OSM roads | Real physical vehicle motion |
| **Setup time** | Immediate (1 command) | Multi-terminal setup | Physical installation & cellular APN |
| **Ingestion contract** | Exact `POST /api/v1/gps/ingest` Bearer JSON | Exact `POST /api/v1/gps/ingest` via bridge | Same `POST /api/v1/gps/ingest` (or future adapter) |
| **Best used for** | Deterministic QA, failover tests, specific coordinates, trip boundaries | Fleet visual traffic demos, continuous road routes | Production telematics |

---

## 2. Step-by-Step Usage

### Step 1: Register a Simulator GPS Device

In VI-Fleet (`/transport/tracking` or `/transport/vehicles/<id>` -> **Register GPS Device**), create an `ACTIVE` device with source type `SIMULATOR` bound to your test vehicle, and copy the one-time Bearer token (`vf_gps_...`).

### Step 2: Configure Environment Variables (Never Commit Tokens)

```powershell
$env:VI_FLEET_BASE_URL = "http://localhost:3000"
$env:GPS_SIMULATOR_TOKEN = "vf_gps_<paste-your-local-token>"
```

### Step 3: Start VI-Fleet

```powershell
npm run dev
```

### Step 4: Run the Simulator Script

Run with the built-in Addis Ababa route (10 pings by default, 2s apart):


you could run only the below and check the /transport/tracking  screen to see the live tracking while the script runs


```powershell
node .\scripts\gps-simulator.mjs --lat 9.0192 --lng 38.7525 --speed 35 --heading 90 --count 20 --interval 2000 --move
```











```powershell
node .\scripts\gps-simulator.mjs
```

Send fixed or dead-reckoning moving coordinates:

```powershell
node .\scripts\gps-simulator.mjs `
  --lat 9.0108 `
  --lng 38.7613 `
  --speed 35 `
  --heading 90 `
  --interval 2000 `
  --move `
  --count 5
```

Send a custom coordinate sequence continuously:

```powershell
node .\scripts\gps-simulator.mjs `
  --route "9.0108,38.7613;9.0141,38.7675;9.0205,38.7632;9.0238,38.7614" `
  --speed 42 `
  --interval 2000 `
  --continuous
```

Load a JSON array of waypoints (`[[lat, lng], ...]` or `[{ "lat": ..., "lng": ... }]`):

```powershell
node .\scripts\gps-simulator.mjs --route-file .\my-route.local.json --continuous
```

### Step 5: Observe & Stop Safely

- Watch terminal output: every ping reports real HTTP status and accepted/deduplicated/trip association results (`FAILED` / `REJECTED` on HTTP `401`/`422`/`429`/network errors — never fake success).
- Open `http://localhost:3000/transport/tracking` to watch SSE live marker movement.
- Press `Ctrl+C` (or send `SIGTERM`) for graceful shutdown with summary counts (`Delivered=..., Failed=...`).

---

## 3. CLI Options Reference

Run `node .\scripts\gps-simulator.mjs --help`:

- `--url <baseUrl>`: VI-Fleet URL (env `VI_FLEET_BASE_URL`, default `http://localhost:3000`)
- `--token <token>`: Bearer device token (env `GPS_SIMULATOR_TOKEN`; masked in logs)
- `--lat <number>`, `--lng <number>` (or `--lon`): WGS84 coordinates
- `--speed <kmh>`: Speed `0..260` (default `35`)
- `--heading <deg>`: Compass heading `[0, 360)` (computed automatically along `--route` when omitted)
- `--accuracy <meters>`, `--altitude <meters>`, `--ignition <true|false>`: Optional telemetry
- `--interval <ms>`: Cadence in ms (default `2000`, minimum `250`)
- `--count <n>`: Number of pings (`default: 10`; `0` for unlimited when `--continuous`)
- `--continuous`: Keep looping until `Ctrl+C` / `SIGTERM`
- `--move`: Advance `--lat`/`--lng` along `--heading` at `--speed` each tick
- `--route "<lat,lng;...>"` / `--route-file <path>`: Multi-waypoint route

---

## Related Documentation

- [04 — GPS Ingestion API](04-gps-ingestion-api.md)
- [07 — Moveet Simulator Integration](07-gps-simulator-moveet.md)
- [14 — GPS Testing & Troubleshooting](14-gps-testing-and-troubleshooting.md)
