-- Issue #87 Task 4.2: Durable Verification Report Distribution & Append-Only Delivery Attempts
-- In-app Alert channel ONLY. Forward-only additive migration; do NOT deploy without review.

-- Ensure alerts supports composite org-scoped foreign keys.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alerts_organization_id_id_key') THEN
    ALTER TABLE "alerts"
      ADD CONSTRAINT "alerts_organization_id_id_key" UNIQUE ("organization_id", "id");
  END IF;
END $$;

-- 1. Durable per-recipient verification report distribution records
CREATE TABLE IF NOT EXISTS "expenditure_report_distributions" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "report_id" UUID NOT NULL,
  "recipient_user_id" UUID NOT NULL,
  "recipient_name_snapshot" VARCHAR(200),
  "recipient_role_id" UUID NOT NULL,
  "recipient_role_name_snapshot" VARCHAR(150),
  "channel" "ReportDistributionChannel" NOT NULL DEFAULT 'IN_APP',
  "is_required" BOOLEAN NOT NULL DEFAULT true,
  "status" "ReportDistributionStatus" NOT NULL DEFAULT 'PENDING',
  "attempt_count" INTEGER NOT NULL DEFAULT 0,
  "max_attempts" INTEGER NOT NULL DEFAULT 5,
  "next_retry_at" TIMESTAMPTZ(6),
  "lease_until" TIMESTAMPTZ(6),
  "last_error" TEXT,
  "alert_id" UUID,
  "alert_idempotency_key" VARCHAR(255) NOT NULL,
  "delivered_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "expenditure_report_distributions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expenditure_report_distributions_org_id_key" UNIQUE ("organization_id", "id"),
  CONSTRAINT "exp_rep_dist_org_report_recipient_channel_key" UNIQUE ("organization_id", "report_id", "recipient_user_id", "channel"),
  CONSTRAINT "exp_rep_dist_org_alert_idem_key" UNIQUE ("organization_id", "alert_idempotency_key"),
  CONSTRAINT "exp_rep_dist_attempt_nonneg_chk" CHECK ("attempt_count" >= 0 AND "max_attempts" >= 1 AND "attempt_count" <= "max_attempts"),
  CONSTRAINT "exp_rep_dist_delivered_at_chk" CHECK (
    ("status" <> 'DELIVERED') OR ("delivered_at" IS NOT NULL AND "alert_id" IS NOT NULL)
  ),
  CONSTRAINT "exp_rep_dist_org_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exp_rep_dist_org_report_fkey"
    FOREIGN KEY ("organization_id", "report_id") REFERENCES "expenditure_verification_reports"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exp_rep_dist_org_recipient_fkey"
    FOREIGN KEY ("organization_id", "recipient_user_id") REFERENCES "users"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exp_rep_dist_org_role_fkey"
    FOREIGN KEY ("organization_id", "recipient_role_id") REFERENCES "organization_roles"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exp_rep_dist_org_alert_fkey"
    FOREIGN KEY ("organization_id", "alert_id") REFERENCES "alerts"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "expenditure_report_distributions_organization_id_status_next_retry_at_idx"
  ON "expenditure_report_distributions"("organization_id", "status", "next_retry_at");
CREATE INDEX IF NOT EXISTS "expenditure_report_distributions_status_lease_until_idx"
  ON "expenditure_report_distributions"("status", "lease_until");
CREATE INDEX IF NOT EXISTS "expenditure_report_distributions_organization_id_report_id_idx"
  ON "expenditure_report_distributions"("organization_id", "report_id");

-- 2. Append-only delivery attempt history
CREATE TABLE IF NOT EXISTS "expenditure_report_delivery_attempts" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "distribution_id" UUID NOT NULL,
  "attempt_number" INTEGER NOT NULL,
  "outcome" "ReportDeliveryAttemptOutcome" NOT NULL,
  "error_message" TEXT,
  "alert_id" UUID,
  "metadata" JSONB,
  "attempted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "expenditure_report_delivery_attempts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expenditure_report_delivery_attempts_org_id_key" UNIQUE ("organization_id", "id"),
  CONSTRAINT "exp_rep_att_org_dist_num_key" UNIQUE ("organization_id", "distribution_id", "attempt_number"),
  CONSTRAINT "exp_rep_att_number_positive_chk" CHECK ("attempt_number" >= 1),
  CONSTRAINT "exp_rep_att_org_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exp_rep_att_org_dist_fkey"
    FOREIGN KEY ("organization_id", "distribution_id") REFERENCES "expenditure_report_distributions"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exp_rep_att_org_alert_fkey"
    FOREIGN KEY ("organization_id", "alert_id") REFERENCES "alerts"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "expenditure_report_delivery_attempts_organization_id_distribution_id_idx"
  ON "expenditure_report_delivery_attempts"("organization_id", "distribution_id");
CREATE INDEX IF NOT EXISTS "expenditure_report_delivery_attempts_organization_id_attempted_at_idx"
  ON "expenditure_report_delivery_attempts"("organization_id", "attempted_at");

-- Database-level immutability for delivery attempt history
DROP TRIGGER IF EXISTS trg_exp_rep_delivery_attempts_immutable ON "expenditure_report_delivery_attempts";
CREATE TRIGGER trg_exp_rep_delivery_attempts_immutable
  BEFORE UPDATE OR DELETE ON "expenditure_report_delivery_attempts"
  FOR EACH ROW
  EXECUTE FUNCTION reject_immutable_row_mutation();
