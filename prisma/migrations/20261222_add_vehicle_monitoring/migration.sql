-- ============================================================
-- Vehicle Monitoring and Event Detection
-- Part of GPS Monitoring Feature (Issues #2, #13 extension)
-- ============================================================

-- ============================================================
-- ENUMS
-- ============================================================

CREATE TYPE "VehicleEventType" AS ENUM (
  'PROLONGED_IDLE',
  'UNUSUAL_STOP',
  'EXTENDED_INACTIVITY',
  'SPEED_THRESHOLD_VIOLATION',
  'GPS_OFFLINE_ALERT'
);

CREATE TYPE "VehicleEventStatus" AS ENUM (
  'ACTIVE',
  'RESOLVED',
  'DISMISSED',
  'ESCALATED'
);

-- ============================================================
-- ORGANIZATION_MONITORING_CONFIG
-- Organization-level monitoring thresholds
-- ============================================================

CREATE TABLE "organization_monitoring_configs" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL UNIQUE,
  
  -- Idle Detection
  "prolonged_idle_threshold_minutes" INTEGER NOT NULL DEFAULT 15,
  "max_idle_before_stop_minutes" INTEGER NOT NULL DEFAULT 5,
  "idle_continuity_window_minutes" INTEGER NOT NULL DEFAULT 10,
  "max_idle_duration_before_inactive_hours" INTEGER NOT NULL DEFAULT 2,
  
  -- Inactivity Detection
  "inactive_threshold_hours" INTEGER NOT NULL DEFAULT 24,
  
  -- Stop Detection
  "stop_duration_threshold_minutes" INTEGER NOT NULL DEFAULT 10,
  "unusual_stop_duration_minutes" INTEGER NOT NULL DEFAULT 60,
  
  -- Offline Alerting
  "offline_alert_threshold_minutes" INTEGER NOT NULL DEFAULT 30,
  
  -- State Classification
  "min_data_duration_for_state_minutes" INTEGER NOT NULL DEFAULT 5,
  
  -- Speed Events (optional, disabled by default)
  "speed_threshold_kmh" INTEGER,
  "speed_violation_duration_seconds" INTEGER NOT NULL DEFAULT 10,
  
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  
  CONSTRAINT "fk_monitoring_config_organization"
    FOREIGN KEY ("organization_id")
    REFERENCES "organizations"("id")
    ON DELETE RESTRICT
);

CREATE INDEX "idx_monitoring_configs_org" ON "organization_monitoring_configs"("organization_id");

-- ============================================================
-- VEHICLE_EVENTS
-- Monitoring events (prolonged idle, unusual stops, etc.)
-- ============================================================

CREATE TABLE "vehicle_events" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "vehicle_id" UUID NOT NULL,
  
  "event_type" "VehicleEventType" NOT NULL,
  "status" "VehicleEventStatus" NOT NULL DEFAULT 'ACTIVE',
  
  -- Timestamps
  "started_at" TIMESTAMPTZ(6) NOT NULL,
  "detected_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "ended_at" TIMESTAMPTZ(6),
  "acknowledged_at" TIMESTAMPTZ(6),
  "acknowledged_by_id" UUID,
  "dismissed_at" TIMESTAMPTZ(6),
  "dismissed_by_id" UUID,
  "dismissed_reason" TEXT,
  
  -- Location Context
  "start_latitude" DECIMAL(10, 7),
  "start_longitude" DECIMAL(10, 7),
  "end_latitude" DECIMAL(10, 7),
  "end_longitude" DECIMAL(10, 7),
  
  -- Event Measurements
  "duration_minutes" INTEGER,
  "max_idle_minutes" INTEGER,
  "max_speed_kmh" DECIMAL(10, 2),
  "threshold_used" JSONB,
  
  -- Associations
  "trip_id" UUID,
  "gps_device_id" UUID,
  "source_type" "GPSSourceType",
  
  -- Evidence
  "evidence_summary" TEXT,
  "metadata" JSONB,
  
  -- Alert Integration (optional link to Alert system)
  "alert_id" UUID,
  
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  
  CONSTRAINT "fk_vehicle_events_organization"
    FOREIGN KEY ("organization_id")
    REFERENCES "organizations"("id")
    ON DELETE RESTRICT,
    
  CONSTRAINT "fk_vehicle_events_vehicle"
    FOREIGN KEY ("organization_id", "vehicle_id")
    REFERENCES "vehicles"("organization_id", "id")
    ON DELETE RESTRICT,
    
  CONSTRAINT "fk_vehicle_events_trip"
    FOREIGN KEY ("organization_id", "trip_id")
    REFERENCES "trips"("organization_id", "id")
    ON DELETE SET NULL,
    
  CONSTRAINT "fk_vehicle_events_gps_device"
    FOREIGN KEY ("organization_id", "gps_device_id")
    REFERENCES "gps_devices"("organization_id", "id")
    ON DELETE SET NULL,
    
  CONSTRAINT "fk_vehicle_events_alert"
    FOREIGN KEY ("alert_id")
    REFERENCES "alerts"("id")
    ON DELETE SET NULL,
    
  CONSTRAINT "fk_vehicle_events_acknowledged_by"
    FOREIGN KEY ("organization_id", "acknowledged_by_id")
    REFERENCES "users"("organization_id", "id")
    ON DELETE SET NULL,
    
  CONSTRAINT "fk_vehicle_events_dismissed_by"
    FOREIGN KEY ("organization_id", "dismissed_by_id")
    REFERENCES "users"("organization_id", "id")
    ON DELETE SET NULL
);

-- Indexes for efficient queries
CREATE UNIQUE INDEX "idx_vehicle_events_org_id" ON "vehicle_events"("organization_id", "id");
CREATE INDEX "idx_vehicle_events_vehicle_started" ON "vehicle_events"("organization_id", "vehicle_id", "started_at" DESC);
CREATE INDEX "idx_vehicle_events_type_status" ON "vehicle_events"("organization_id", "event_type", "status");
CREATE INDEX "idx_vehicle_events_status_detected" ON "vehicle_events"("status", "detected_at" DESC);
CREATE INDEX "idx_vehicle_events_trip" ON "vehicle_events"("organization_id", "trip_id") WHERE "trip_id" IS NOT NULL;

-- Index for active event deduplication (critical for performance)
CREATE INDEX "idx_vehicle_events_active_dedup" ON "vehicle_events"("organization_id", "vehicle_id", "event_type", "status") WHERE "status" = 'ACTIVE';

-- ============================================================
-- Add Organization relation to schema
-- (Add after migration, manually update schema.prisma)
-- ============================================================
