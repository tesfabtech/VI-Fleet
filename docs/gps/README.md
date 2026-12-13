# VI-Fleet GPS Infrastructure & Integration Handbook

This handbook documents VI-Fleet's provider-independent GPS tracking infrastructure, live fleet map, trip integration, device management, security model, simulator tooling, and future hardware/OEM/mobile integration paths.

> [!NOTE]
> Every section distinguishes what is currently **IMPLEMENTED** in this repository from **PARTIALLY IMPLEMENTED**, **FUTURE WORK**, and **EXTERNAL DEPENDENCY** components.

## Documentation Map

| Guide | Topic | Status Highlights |
| :--- | :--- | :--- |
| [01 — GPS Fundamentals](01-gps-fundamentals.md) | GNSS coordinates, telemetry, drift, staleness, device vs vehicle position | Reference |
| [02 — VI-Fleet GPS Architecture](02-vi-fleet-gps-architecture.md) | End-to-end provider-independent pipeline, core services, RBAC boundaries | **IMPLEMENTED** |
| [03 — GPS Device Management](03-gps-device-management.md) | Registering, binding during vehicle create/edit, replacing, unassigning, audits | **IMPLEMENTED** |
| [04 — GPS Ingestion API](04-gps-ingestion-api.md) | `POST /api/v1/gps/ingest` request contract, validation, rate limits, examples | **IMPLEMENTED** |
| [05 — GPS Data Processing & Storage](05-gps-data-processing-and-storage.md) | Normalized processing, movement detection, Prisma models, 35d/70d retention | **IMPLEMENTED** |
| [06 — Live Tracking & Trip Integration](06-live-tracking-and-trip-integration.md) | SSE + polling fallback, MapLibre full screen, automatic `tripId` association | **IMPLEMENTED** |
| [07 — Moveet Simulator Integration](07-gps-simulator-moveet.md) | Node 26+ Moveet setup, Addis Ababa OSM map, Windows bridge (`moveet-gps-bridge.mjs`) | **IMPLEMENTED** / **EXTERNAL DEPENDENCY** |
| [08 — Script-Based GPS Simulation](08-script-based-gps-simulation.md) | Lightweight standalone CLI simulator (`scripts/gps-simulator.mjs`) | **IMPLEMENTED** |
| [09 — Physical Hardware GPS Integration](09-physical-hardware-gps.md) | Cellular GNSS trackers, IMEI, TCP/UDP/MQTT adapters into `/api/v1/gps/ingest` | **FUTURE WORK** (Adapter) / **IMPLEMENTED** (Core API) |
| [10 — OEM & Factory-Installed GPS](10-oem-and-factory-installed-gps.md) | Manufacturer cloud APIs, VIN mapping, webhook/polling OEM adapters | **FUTURE WORK** (Adapter) / **IMPLEMENTED** (Core API) |
| [11 — Smartphone GPS Integration](11-smartphone-gps-integration.md) | Driver browser tracking (`TripGpsTracker`) vs future native mobile background GPS | **PARTIALLY IMPLEMENTED** (Browser) / **FUTURE WORK** (Native App) |
| [12 — GPS Source Priority & Failover](12-gps-source-priority-and-failover.md) | Multi-source per vehicle, primary authority, auto-failover, recovery, override | **IMPLEMENTED** |
| [13 — GPS Security & Authentication](13-gps-security-and-authentication.md) | SHA-256 Bearer tokens, rotation, org isolation, secrets hygiene | **IMPLEMENTED** |
| [14 — GPS Testing & Troubleshooting](14-gps-testing-and-troubleshooting.md) | Step-by-step diagnostics for ingestion, auth, Moveet, bridge, stale status, maps | **IMPLEMENTED** |
| [15 — GPS Development Workflows](15-gps-development-workflows.md) | Local dev setup, tests, adding a new GPS provider adapter, safe migrations | **IMPLEMENTED** |

## Architecture Diagrams

All Mermaid sources live in [diagrams/](diagrams/):

1. [gps-system-architecture.mmd](diagrams/gps-system-architecture.mmd) — End-to-end VI-Fleet GPS ingestion, persistence, and live UI flow.
2. [moveet-integration.mmd](diagrams/moveet-integration.mmd) — Addis Ababa Moveet simulator -> WebSocket -> bridge -> VI-Fleet flow.
3. [script-gps-ingestion.mmd](diagrams/script-gps-ingestion.mmd) — Direct CLI script (`scripts/gps-simulator.mjs`) ingestion path.
4. [hardware-integration.mmd](diagrams/hardware-integration.mmd) — Future physical GPS tracker protocol gateway -> VI-Fleet ingestion API.
5. [oem-integration.mmd](diagrams/oem-integration.mmd) — Future factory OEM telematics cloud webhook/polling adapter.
6. [phone-gps-integration.mmd](diagrams/phone-gps-integration.mmd) — Current trip-scoped browser smartphone GPS lifecycle.
7. [gps-data-lifecycle.mmd](diagrams/gps-data-lifecycle.mmd) — Ping validation, movement classification, DB storage, and 35d/70d retention.
8. [gps-source-failover.mmd](diagrams/gps-source-failover.mmd) — Primary authority, automatic failover, manual override, and recovery states.

## Quick Start Reference

- **VI-Fleet alone**: `npm run dev` (Node.js 24 LTS, `http://localhost:3000`).
- **Lightweight script simulator**: Set `$env:GPS_SIMULATOR_TOKEN` and run `node .\scripts\gps-simulator.mjs`.
- **Moveet simulator (Addis Ababa OSM)**: Run `dev:sim` and `dev:ui` with `C:\Tools\node26\npm.cmd` in `C:\Users\Tesfa\moveet`, then run `node .\scripts\moveet-gps-bridge.mjs` in `C:\Users\Tesfa\vi-fleet`.
- **Legacy Moveet quick note**: See [../moveet-gps-simulator.md](../moveet-gps-simulator.md) (consolidated in [07-gps-simulator-moveet.md](07-gps-simulator-moveet.md)).
