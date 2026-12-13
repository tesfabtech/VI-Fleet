# 10 — OEM and Factory-Installed GPS Integration

## Purpose

This guide explains how vehicles equipped with factory-installed telematics control units (TCUs) integrate into VI-Fleet's `OEM` source architecture.

> **Status Split:**  
> - **IMPLEMENTED**: `GPSSourceType.OEM` enum, `GPSDevice` registration with `sourceType: "OEM"`, Vehicle `VIN` field (`Vehicle.vin`), `POST /api/v1/gps/ingest`, failover, and live tracking UI.  
> - **FUTURE WORK**: Manufacturer-specific cloud API clients (webhooks, OAuth2 token refresh, scheduled polling adapters per OEM such as Toyota/Hino/Ford/Hyundai/Geotab/cloud telematics).

Diagram: [diagrams/oem-integration.mmd](diagrams/oem-integration.mmd)

---

## 1. Factory OEM Telematics vs. Aftermarket Hardware

| Aspect | Factory OEM Telematics (`OEM`) | Aftermarket Tracker (`HARDWARE`) |
| :--- | :--- | :--- |
| **Installation** | Built into vehicle factory electronics | Installed post-purchase by technician |
| **Vehicle Identity** | Manufacturer **VIN** (`Vehicle.vin`) | Tracker **IMEI / Serial** |
| **Network Link** | Streams directly to **Manufacturer Cloud** | Connects to our gateway or `/api/v1/gps/ingest` |
| **Access Model** | Commercial OEM API subscription / fleet portal | SIM data plan owned by fleet operator |
| **Vehicle Diagnostics** | Often includes factory odometer (`odometerKm`) & ignition | Depends on wiring / CAN bus adapter |

---

## 2. Proposed Adapter Architecture (**FUTURE WORK**)

Rather than polluting VI-Fleet's core pipeline with manufacturer schemas, each OEM integrates as an external/boundary adapter:

1. **Webhook Receiver (Push OEMs)** or **Polling Worker (Pull OEMs)**:
   - Authenticates to the manufacturer cloud (OAuth2 client credentials / API key / mTLS).
   - Verifies webhook signatures before accepting events.
   - Respects manufacturer API rate limits and backoff rules.
2. **VIN-to-`GPSDevice` Resolution**:
   - Registers one `GPSDevice` in VI-Fleet per vehicle (`sourceType: "OEM"`, `deviceIdentifier` e.g. `OEM-VIN-<vin>`, `deviceModel` e.g. manufacturer platform).
   - Stores the VI-Fleet `vf_gps_...` Bearer token securely inside the OEM adapter vault keyed by OEM vehicle ID / VIN.
3. **Normalization -> Unified Ingestion**:
   - Maps manufacturer JSON (`lat`, `lon`, `ts`, `speed`, `heading`, `odometer`, `ignition`) into `NormalizedGPSPing`.
   - Calls `POST /api/v1/gps/ingest` with the registered `OEM` device Bearer token.

---

## 3. Combining OEM + Physical Hardware on One Vehicle

Because VI-Fleet supports multiple `GPSDevice` bindings per vehicle:
- You can bind a factory `OEM` device as **Primary** (`isPrimary: true`, `priority: 10`) and an aftermarket `HARDWARE` tracker as **Backup** (`isPrimary: false`, `priority: 50`, `autoFailoverEnabled: true`), or vice versa.
- If an OEM subscription lapses or manufacturer cloud lags beyond `staleThresholdSeconds`, VI-Fleet fails over cleanly to the backup source without altering trip logic.

---

## Related Documentation

- [02 — VI-Fleet GPS Architecture](02-vi-fleet-gps-architecture.md)
- [04 — GPS Ingestion API](04-gps-ingestion-api.md)
- [12 — GPS Source Priority & Failover](12-gps-source-priority-and-failover.md)
