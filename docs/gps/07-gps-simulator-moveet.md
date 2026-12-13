# 07 — Moveet Simulator Integration (Ethiopian Road Network)

## Purpose

This guide documents how VI-Fleet integrates with the external **Moveet** fleet simulator (`ivannovazzi/moveet`), including the local Windows Node 26+ setup, our Addis Ababa OpenStreetMap road network configuration, the Moveet-to-VI-Fleet bridge, and startup/troubleshooting procedures.

> **Status:** **IMPLEMENTED** ([scripts/moveet-gps-bridge.mjs](../../scripts/moveet-gps-bridge.mjs)) + **EXTERNAL DEPENDENCY** (`C:\Users\Tesfa\moveet` running on Node.js 26+).

Diagram: [diagrams/moveet-integration.mmd](diagrams/moveet-integration.mmd)

---

## 1. Architecture & Separate Runtime Requirement

- **Moveet** (`C:\Users\Tesfa\moveet`) requires **Node.js `>= 26`** (currently `v26.14.0` at `C:\Tools\node26\node.exe`), runs its Express/WebSocket simulator on port **`5010`**, and its deck.gl/React UI on port **`5012`**.
- **VI-Fleet** (`C:\Users\Tesfa\vi-fleet`) runs on **Node.js 24 LTS** (`v24.18.0`) on port **`3000`**.
- Keeping Moveet in a separate directory and runtime avoids upgrading VI-Fleet's production Node runtime or adding simulator dependencies to VI-Fleet.
- [scripts/moveet-gps-bridge.mjs](../../scripts/moveet-gps-bridge.mjs) connects to Moveet's WebSocket using Node 24's native `WebSocket` and posts standard normalized GPS payloads to `POST /api/v1/gps/ingest` via `fetch`.

---

## 2. Prerequisites (Windows Local Environment)

- **Moveet repository**: `C:\Users\Tesfa\moveet`
- **Node.js 26+ for Moveet**: `C:\Tools\node26\` (`C:\Tools\node26\npm.cmd`, `C:\Tools\node26\node.exe`)
- **Node.js 24 LTS for VI-Fleet & Bridge**: `node` on PATH
- **Python & Visual Studio C++ Build Tools**: Required when installing native addons in Moveet on Windows (`better-sqlite3` used by `StateStore` in `apps/simulator`).
- **Registered `SIMULATOR` GPS Device in VI-Fleet**: Bound to the target vehicle with its one-time Bearer token (`vf_gps_...`).

> [!IMPORTANT]
> On Windows PowerShell, running `npm` directly when execution policy restricts `npm.ps1` can fail. Invoke **`& "C:\Tools\node26\npm.cmd"`** explicitly instead of `npm.ps1` rather than weakening execution policy.

---

## 3. Ethiopian Road Network Configuration (Addis Ababa)

Moveet stores road networks under `C:\Users\Tesfa\moveet\apps\simulator\data\maps\<map-id>\`:
- `network.geojson`: Road network GeoJSON (`LineString` ways with `@id` and OSM highway tags + `Point` controls/POIs).
- `meta.json`: `MapMeta` (id, label, bbox, feature/node counts).
- `state.json`: `{ "activeId": "<map-id>" }` persisting the active map across restarts.

### How Built-in `apps/network` Works & Why Overpass Was Used

Moveet's `@moveet/network` CLI (`apps/network/src/cli.ts`) uses `osmium-tool >= 1.14` (macOS/Linux native binary) to clip Geofabrik `.osm.pbf` extracts. Because `osmium-tool` is not installed natively on Windows, the Addis Ababa network (`id: "addis-ababa"`) was built directly from OpenStreetMap Overpass API (`https://overpass-api.de/api/interpreter`, central Addis Ababa bbox `[38.7189357, 8.9803927, 38.8108824, 9.04983]`) and then pruned and topology-validated using Moveet's own `@moveet/network` functions (`pruneNetwork` and `analyzeNetwork`):

- **Directory**: `C:\Users\Tesfa\moveet\apps\simulator\data\maps\addis-ababa\`
- **Topology Verified**: `8,164` features, `33,464` nodes, `6,650` road edges, `1` connected component (`100%`, `0` isolated nodes).
- **Active Map**: `C:\Users\Tesfa\moveet\apps\simulator\data\maps\state.json` set to `{ "activeId": "addis-ababa" }`.
- *(Note: The bundled `demo/` Nairobi map folder remains untouched if you ever switch back via `POST http://localhost:5010/maps/demo/activate` or the Moveet UI Maps switcher.)*

### Switching or Restarting Maps

- While Moveet is running, `POST http://localhost:5010/maps/addis-ababa/activate` hot-swaps the active road graph (`MapSwitcher`), respawning vehicles onto the new map's roads.
- Changing `state.json` on disk requires restarting `dev:sim` so `MapLibrary.initialize()` loads the updated `activeId`.

---

## 4. Exact Startup Procedure (4 Terminals)

Start services in this order:

### Terminal 1 — VI-Fleet Application (`:3000`)

```powershell
cd C:\Users\Tesfa\vi-fleet
npm run dev
```

### Terminal 2 — Moveet Simulator Backend (`:5010`)

```powershell
cd C:\Users\Tesfa\moveet
& "C:\Tools\node26\npm.cmd" run dev:sim
```

Verify active map on `:5010`:

```powershell
Invoke-RestMethod http://localhost:5010/maps/active
```

Confirm `"id": "addis-ababa"` and `"bbox"` near `[38.72, 8.98, 38.81, 9.05]`.

### Terminal 3 — Moveet UI (`:5012`, optional for visual control)

```powershell
cd C:\Users\Tesfa\moveet
& "C:\Tools\node26\npm.cmd" run dev:ui
```

Open `http://localhost:5012` and click **Start** to start vehicle movement, inspect vehicle names/IDs, or adjust fleet behavior. (Headlessly without the UI, you can also run `Invoke-RestMethod -Method Post -Uri http://localhost:5010/start -ContentType "application/json" -Body "{}"`.)

### Terminal 4 — VI-Fleet Moveet Bridge (`moveet-gps-bridge.mjs`)

1. Configure `C:\Users\Tesfa\vi-fleet\moveet-tokens.local.json` (gitignored, **never commit**). Keys match either a Moveet vehicle `id` or vehicle `name`:

   ```json
   {
     "moveet-vehicle-id": "vf_gps_your-secret-token"
   }
   ```

2. Run the bridge on Node 24:

   ```powershell
   cd C:\Users\Tesfa\vi-fleet
   $env:MOVEET_WS_URL = "ws://localhost:5010"
   $env:VI_FLEET_BASE_URL = "http://localhost:3000"
   $env:MOVEET_TOKEN_MAP_PATH = ".\moveet-tokens.local.json"
   $env:MOVEET_MIN_INTERVAL_MS = "2000"
   node .\scripts\moveet-gps-bridge.mjs
   ```

---

## 5. Bridge Environment Variables

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `MOVEET_WS_URL` | `ws://localhost:5010` | Moveet WebSocket broadcast URL |
| `VI_FLEET_BASE_URL` | `http://localhost:3000` | Target VI-Fleet server URL |
| `MOVEET_MIN_INTERVAL_MS` | `2000` | Minimum ms between forwarded pings per Moveet vehicle (prevents exceeding 120 req/min device limit) |
| `MOVEET_TOKEN_MAP_PATH` | `./moveet-tokens.local.json` | Path to local JSON mapping Moveet `id`/`name` -> `SIMULATOR` Bearer token |
| `MOVEET_TOKEN_MAP_JSON` | *(unset)* | Inline JSON string overriding `MOVEET_TOKEN_MAP_PATH` |

---

## 6. Shutdown & Troubleshooting

- Stop terminals cleanly with `Ctrl+C` in reverse order (bridge -> Moveet UI -> Moveet backend -> VI-Fleet).
- If `bridge` connects but forwards nothing, verify the keys in `moveet-tokens.local.json` match the exact `vehicle.id` or `vehicle.name` broadcast by Moveet on `ws://localhost:5010` (switching maps respawns Moveet vehicles with fresh IDs unless named consistently).

---

## Related Documentation

- [08 — Script-Based GPS Simulation](08-script-based-gps-simulation.md)
- [14 — GPS Testing & Troubleshooting](14-gps-testing-and-troubleshooting.md)
