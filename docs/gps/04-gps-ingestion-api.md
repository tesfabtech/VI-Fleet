# 04 — GPS Ingestion API

## Purpose

This reference documents VI-Fleet's public device ingestion endpoint used by physical hardware gateways, OEM cloud adapters, the Moveet simulator bridge, and `scripts/gps-simulator.mjs`.

> **Status:** **IMPLEMENTED** at [app/api/v1/gps/ingest/route.ts](../../app/api/v1/gps/ingest/route.ts).  
> Smartphone tracking uses a separate driver-authenticated route ([app/api/v1/driver/tracking/locations/route.ts](../../app/api/v1/driver/tracking/locations/route.ts)) documented in [11 — Smartphone GPS Integration](11-smartphone-gps-integration.md).

---

## 1. Endpoint & Authentication

- **Method & Path**: `POST /api/v1/gps/ingest`
- **Authorization Header**: `Authorization: Bearer vf_gps_<token>`
- **Source Resolution**: `authenticatePersistentGpsDevice(rawToken)` hashes the Bearer token with SHA-256 and looks up a non-deleted `GPSDevice` (`status === "ACTIVE"`, bound to a non-deleted `Vehicle`, inside an `ACTIVE` organization, with `sourceType !== "SMARTPHONE"`).
- **Security Guarantee**: Client-supplied `organizationId`, `vehicleId`, `tripId`, `sourceId`, or `sourceType` fields in the request body are **never trusted** and are ignored; identity is resolved strictly from the Bearer token.

---

## 2. Request Body Schema

Supports either a **single ping object** OR a **batch** `{ "pings": [ ... ] }` with `1..100` items (`GPS_CONFIG.DEFAULT_MAX_BATCH_SIZE = 100`).

### Required Fields (Per Ping)

| Field | Type | Validation Rule |
| :--- | :--- | :--- |
| `latitude` | `number` | Finite WGS84 decimal degrees in `[-90, 90]` |
| `longitude` | `number` | Finite WGS84 decimal degrees in `[-180, 180]` |
| `timestamp` | `string` | Valid ISO 8601 date-time with explicit timezone (`Z` or `±HH:MM`); `<= 5 minutes` in the future; `>= now - 35 days` |

### Optional Fields (Per Ping)

Missing optional fields are stored as `null` — VI-Fleet never fabricates `0`.

| Field | Type | Validation Rule |
| :--- | :--- | :--- |
| `speedKmh` | `number \| null` | Finite number in `[0, 260]` |
| `headingDeg` | `number \| null` | Finite number in `[0, 360)` |
| `altitudeM` | `number \| null` | Finite number in `[-500, 15000]` |
| `accuracyM` | `number \| null` | Finite number in `[0, 100000]` |
| `odometerKm` | `number \| null` | Finite number in `[0, 9999999]` |
| `ignitionStatus` | `boolean \| null` | Boolean (`true` / `false`) |
| `externalEventId` | `string \| null` | Non-empty trimmed string `<= 150` chars (used for duplicate idempotency per device) |

---

## 3. Rate Limiting, Responses & Error Codes

- **Rate Limit**: `120` HTTP requests per `60,000` ms sliding window per authenticated `GPSDevice.id` ([lib/gps/rate-limit.ts](../../lib/gps/rate-limit.ts)). Exceeding returns `429` with `Retry-After` header.
- **Deduplication**: Duplicate `(gps_device_id, recorded_at)` or `(gps_device_id, idempotency_key)` inserts are silently deduplicated (`ON CONFLICT DO NOTHING`) and counted in `deduplicated`.

### HTTP Status Codes

| Status | Meaning | Example Response / Cause |
| :--- | :--- | :--- |
| `200 OK` | Batch processed (at least one ping accepted/deduplicated, or partial success) | `{ ok: true, data: { total, accepted, deduplicated, outOfOrder, rejected, results, sourceId, sourceType, vehicleId } }` |
| `400 Bad Request` | Malformed JSON, non-object body, empty `pings`, or batch > 100 | `{ ok: false, error: "...", code: "BAD_REQUEST" }` |
| `401 Unauthorized` | Missing, malformed, unknown, inactive, deleted, or unbound device Bearer token | `{ ok: false, error: "Invalid, inactive, or unbound GPS device token.", code: "UNAUTHORIZED" }` |
| `422 Unprocessable Entity` | Valid auth/JSON, but **all** pings in the request failed validation | `{ ok: true, data: { total: 1, accepted: 0, ..., rejected: 1, results: [{ index: 0, status: "rejected", reason: "..." }] } }` |
| `429 Too Many Requests` | Device exceeded 120 req/min | `{ ok: false, error: "GPS device rate limit exceeded.", code: "RATE_LIMITED" }` |

---

## 4. Working Examples

### PowerShell

```powershell
$headers = @{
  "Authorization" = "Bearer vf_gps_your-device-token"
  "Content-Type"  = "application/json"
}

$payload = @{
  latitude        = 9.0108
  longitude       = 38.7613
  timestamp       = (Get-Date).ToUniversalTime().ToString("o")
  speedKmh        = 42.5
  headingDeg      = 90
  ignitionStatus  = $true
  externalEventId = "demo-ping-001"
} | ConvertTo-Json

Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/v1/gps/ingest" -Headers $headers -Body $payload | ConvertTo-Json -Depth 5
```

### JavaScript (Node.js 24+)

```javascript
const response = await fetch("http://localhost:3000/api/v1/gps/ingest", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${process.env.GPS_SIMULATOR_TOKEN}`,
  },
  body: JSON.stringify({
    pings: [
      {
        latitude: 9.0108,
        longitude: 38.7613,
        timestamp: new Date().toISOString(),
        speedKmh: 38,
        headingDeg: 115,
        ignitionStatus: true,
      },
    ],
  }),
});

const result = await response.json();
console.log(response.status, result);
```

---

## Related Documentation

- [05 — GPS Data Processing & Storage](05-gps-data-processing-and-storage.md)
- [08 — Script-Based GPS Simulation](08-script-based-gps-simulation.md)
- [13 — GPS Security & Authentication](13-gps-security-and-authentication.md)
