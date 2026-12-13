# 09 — Physical Hardware GPS Integration

## Purpose

This guide explains how physical aftermarket GPS trackers operate in the field and how future protocol adapters will integrate them into VI-Fleet's existing `HARDWARE` ingestion pipeline.

> **Status Split:**  
> - **IMPLEMENTED**: `GPSDevice` (`sourceType: "HARDWARE"`), Bearer token auth, `POST /api/v1/gps/ingest`, unified pipeline, failover, audit trail, and live map.  
> - **FUTURE WORK**: Dedicated raw TCP/UDP/MQTT protocol listener/gateway service to translate vendor binary/ASCII packets (Teltonika, Queclink, Concox, Ruptela, etc.) into `POST /api/v1/gps/ingest`.

Diagram: [diagrams/hardware-integration.mmd](diagrams/hardware-integration.mmd)

---

## 1. How Physical Trackers Work

1. **GNSS Fix Acquisition**: An internal GNSS chip computes `latitude`, `longitude`, `speed`, `heading`, and `altitude` from satellite signals via either an internal ceramic patch antenna or an external roof/dashboard antenna.
2. **Cellular Transmission**: A SIM card (M2M / IoT data plan configured with the carrier APN) opens a **2G / 3G / 4G LTE (or LTE-M / NB-IoT)** cellular data link to transmit packets.
3. **Power, Backup Battery & Ignition Sense**:
   - Wired to vehicle battery `12V / 24V` constant power plus ground.
   - An **ignition wire (ACC / DIN1)** tells the tracker whether the engine is on (`ignitionStatus: true/false`), allowing adaptive reporting (e.g., 10s moving vs. 120s parked heartbeat).
   - An internal backup battery triggers power-cut tamper reporting and continues short-term tracking if the main battery disconnects.
4. **Offline Buffering**: When cellular signal drops in rural corridors (e.g., between Hossana and Hawassa), trackers store thousands of timestamped coordinates in flash memory and flush them chronologically upon reconnecting (`recordedAt` preserves the true fix time while `receivedAt` marks upload time).

---

## 2. Communication Protocols & Adapter Strategy

Physical trackers vary widely by vendor:

| Transport | Common Examples | Integration Approach |
| :--- | :--- | :--- |
| **HTTPS JSON (Direct)** | Programmable LTE telematics edge gateways | Configure the tracker to POST JSON + `Authorization: Bearer vf_gps_...` straight to `https://<host>/api/v1/gps/ingest`. |
| **Vendor Binary/ASCII over TCP or UDP** | Classic AVL trackers opening long-lived sockets by `IMEI` | **FUTURE WORK**: Deploy a lightweight stateless protocol gateway service (or Traccar/Flespi-style forwarder) that decodes the binary frame, maps `IMEI -> deviceToken`, and calls `POST /api/v1/gps/ingest` (batches up to `100` pings). |
| **MQTT Broker** | Cellular IoT trackers publishing telemetry topics | **FUTURE WORK**: MQTT subscriber adapter normalizes topic/payload -> `POST /api/v1/gps/ingest`. |

### Why Put Protocol Parsing Outside Core Next.js Routes?

- Next.js App Router handles HTTPS stateless requests well, whereas long-lived raw TCP sockets with custom framing and CRC checksums belong in an edge gateway service.
- Routing all parsed hardware messages through `POST /api/v1/gps/ingest` keeps VI-Fleet's validation, trip association, failover, and RBAC identical regardless of hardware vendor.

---

## 3. Onboarding Workflow for a Hardware Tracker

1. Register the tracker in VI-Fleet (`/transport/vehicles/<id>/edit` or `/transport/tracking`) with:
   - `sourceType: "HARDWARE"`
   - `deviceIdentifier`: Tracker's **IMEI** or hardware serial ID
   - `deviceModel`: Tracker model (e.g., vendor/model name)
2. Securely store the one-time Bearer token (`vf_gps_...`) in the device config or gateway secret store (keyed by IMEI).
3. Configure the tracker APN, server endpoint, and moving/stationary reporting cadence (recommended `10s` moving, `120s` stationary).
4. Keep `staleThresholdSeconds` matched to stationary heartbeat cadence (default `180s`, or `>= 300s` if parked heartbeats run every 5 minutes).

---

## Related Documentation

- [03 — GPS Device Management](03-gps-device-management.md)
- [04 — GPS Ingestion API](04-gps-ingestion-api.md)
- [12 — GPS Source Priority & Failover](12-gps-source-priority-and-failover.md)
