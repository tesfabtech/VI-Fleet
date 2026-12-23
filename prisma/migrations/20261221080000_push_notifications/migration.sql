-- CreateEnum
CREATE TYPE "PushDevicePlatform" AS ENUM ('ANDROID', 'IOS');

-- CreateEnum
CREATE TYPE "PushDeliveryStatus" AS ENUM ('PENDING', 'TICKET_ACCEPTED', 'DELIVERED', 'FAILED_RETRYABLE', 'FAILED_PERMANENT');

-- CreateTable: push_device_registrations
CREATE TABLE "push_device_registrations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "mobile_session_id" UUID,
    "expo_push_token" VARCHAR(255) NOT NULL,
    "platform" "PushDevicePlatform" NOT NULL,
    "device_name" VARCHAR(150),
    "app_version" VARCHAR(50),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_registered_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deactivated_at" TIMESTAMPTZ(6),
    "deactivation_reason" VARCHAR(100),
    "last_error" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_device_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable: push_deliveries
CREATE TABLE "push_deliveries" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "alert_id" UUID NOT NULL,
    "registration_id" UUID NOT NULL,
    "recipient_user_id" UUID NOT NULL,
    "status" "PushDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "expo_ticket_id" VARCHAR(255),
    "expo_error_code" VARCHAR(100),
    "last_error" VARCHAR(500),
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "next_retry_at" TIMESTAMPTZ(6),
    "sent_at" TIMESTAMPTZ(6),
    "receipt_checked_at" TIMESTAMPTZ(6),
    "delivered_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_deliveries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "push_deliveries_attempt_count_nonneg_chk" CHECK ("attempt_count" >= 0)
);

-- CreateIndex: push_device_registrations
CREATE UNIQUE INDEX "push_device_registrations_expo_push_token_key" ON "push_device_registrations"("expo_push_token");
CREATE INDEX "push_device_registrations_organization_id_user_id_is_active_idx" ON "push_device_registrations"("organization_id", "user_id", "is_active");
CREATE INDEX "push_device_registrations_user_id_is_active_idx" ON "push_device_registrations"("user_id", "is_active");
CREATE INDEX "push_device_registrations_mobile_session_id_idx" ON "push_device_registrations"("mobile_session_id");

-- CreateIndex: push_deliveries
CREATE UNIQUE INDEX "push_deliveries_alert_id_registration_id_key" ON "push_deliveries"("alert_id", "registration_id");
CREATE INDEX "push_deliveries_status_next_retry_at_idx" ON "push_deliveries"("status", "next_retry_at");
CREATE INDEX "push_deliveries_status_sent_at_idx" ON "push_deliveries"("status", "sent_at");
CREATE INDEX "push_deliveries_expo_ticket_id_idx" ON "push_deliveries"("expo_ticket_id");
CREATE INDEX "push_deliveries_organization_id_alert_id_idx" ON "push_deliveries"("organization_id", "alert_id");

-- AddForeignKey: push_device_registrations
ALTER TABLE "push_device_registrations"
    ADD CONSTRAINT "push_device_registrations_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "push_device_registrations"
    ADD CONSTRAINT "push_device_registrations_organization_id_user_id_fkey"
    FOREIGN KEY ("organization_id", "user_id") REFERENCES "users"("organization_id", "id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "push_device_registrations"
    ADD CONSTRAINT "push_device_registrations_mobile_session_id_fkey"
    FOREIGN KEY ("mobile_session_id") REFERENCES "mobile_auth_sessions"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey: push_deliveries
ALTER TABLE "push_deliveries"
    ADD CONSTRAINT "push_deliveries_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "push_deliveries"
    ADD CONSTRAINT "push_deliveries_alert_id_fkey"
    FOREIGN KEY ("alert_id") REFERENCES "alerts"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "push_deliveries"
    ADD CONSTRAINT "push_deliveries_registration_id_fkey"
    FOREIGN KEY ("registration_id") REFERENCES "push_device_registrations"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "push_deliveries"
    ADD CONSTRAINT "push_deliveries_recipient_user_id_fkey"
    FOREIGN KEY ("recipient_user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
