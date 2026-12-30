-- Issue #87 Task 3: Fuel & Maintenance evidence submission, immutable revisions,
-- normalized parts, categorized attachments, and append-only verification decisions.
-- Forward-only additive migration; preserves all existing records and constraints.

-- 1. Parent report additions
ALTER TABLE "fuel_purchase_reports"
  ADD COLUMN IF NOT EXISTS "supplier_phone" VARCHAR(50),
  ADD COLUMN IF NOT EXISTS "current_revision_number" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "maintenance_cost_reports"
  ADD COLUMN IF NOT EXISTS "service_provider_phone" VARCHAR(50),
  ADD COLUMN IF NOT EXISTS "work_report" TEXT,
  ADD COLUMN IF NOT EXISTS "days_in_garage" INTEGER,
  ADD COLUMN IF NOT EXISTS "current_revision_number" INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mcr_days_in_garage_nonneg_chk') THEN
    ALTER TABLE "maintenance_cost_reports"
      ADD CONSTRAINT "mcr_days_in_garage_nonneg_chk"
      CHECK ("days_in_garage" IS NULL OR "days_in_garage" >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fpr_current_rev_nonneg_chk') THEN
    ALTER TABLE "fuel_purchase_reports"
      ADD CONSTRAINT "fpr_current_rev_nonneg_chk"
      CHECK ("current_revision_number" >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mcr_current_rev_nonneg_chk') THEN
    ALTER TABLE "maintenance_cost_reports"
      ADD CONSTRAINT "mcr_current_rev_nonneg_chk"
      CHECK ("current_revision_number" >= 0);
  END IF;
END $$;

-- 2. Immutable expenditure report revisions
CREATE TABLE IF NOT EXISTS "expenditure_report_revisions" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "domain" "ExpenditureReportDomain" NOT NULL,
  "fuel_purchase_report_id" UUID,
  "maintenance_cost_report_id" UUID,
  "revision_number" INTEGER NOT NULL,
  "payload_snapshot" JSONB NOT NULL,
  "idempotency_key" VARCHAR(255),
  "submitted_by_id" UUID NOT NULL,
  "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "expenditure_report_revisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expenditure_report_revisions_org_id_key" UNIQUE ("organization_id", "id"),
  CONSTRAINT "exp_rev_org_fuel_num_key" UNIQUE ("organization_id", "fuel_purchase_report_id", "revision_number"),
  CONSTRAINT "exp_rev_org_maint_num_key" UNIQUE ("organization_id", "maintenance_cost_report_id", "revision_number"),
  CONSTRAINT "exp_rev_org_idem_key" UNIQUE ("organization_id", "idempotency_key"),
  CONSTRAINT "exp_rev_number_positive_chk" CHECK ("revision_number" >= 1),
  CONSTRAINT "exp_rev_domain_parent_chk" CHECK (
    ("domain" = 'FUEL_PURCHASE_REPORT' AND "fuel_purchase_report_id" IS NOT NULL AND "maintenance_cost_report_id" IS NULL)
    OR ("domain" = 'MAINTENANCE_COST_REPORT' AND "maintenance_cost_report_id" IS NOT NULL AND "fuel_purchase_report_id" IS NULL)
  ),
  CONSTRAINT "exp_report_revisions_org_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exp_report_revisions_org_fuel_fkey"
    FOREIGN KEY ("organization_id", "fuel_purchase_report_id") REFERENCES "fuel_purchase_reports"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exp_report_revisions_org_maint_fkey"
    FOREIGN KEY ("organization_id", "maintenance_cost_report_id") REFERENCES "maintenance_cost_reports"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exp_report_revisions_org_submitted_by_fkey"
    FOREIGN KEY ("organization_id", "submitted_by_id") REFERENCES "users"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "expenditure_report_revisions_organization_id_domain_idx"
  ON "expenditure_report_revisions"("organization_id", "domain");
CREATE INDEX IF NOT EXISTS "expenditure_report_revisions_organization_id_submitted_at_idx"
  ON "expenditure_report_revisions"("organization_id", "submitted_at");

-- 3. Append-only verification decisions (at most 1 decision per revision)
CREATE TABLE IF NOT EXISTS "expenditure_verification_decisions" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "revision_id" UUID NOT NULL,
  "action" "ExpenditureVerificationAction" NOT NULL,
  "decided_by_id" UUID NOT NULL,
  "decided_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reason" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "expenditure_verification_decisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expenditure_verification_decisions_org_id_key" UNIQUE ("organization_id", "id"),
  CONSTRAINT "exp_ver_dec_org_revision_key" UNIQUE ("organization_id", "revision_id"),
  CONSTRAINT "exp_ver_dec_reason_chk" CHECK (
    "action" = 'VERIFY'
    OR ("reason" IS NOT NULL AND btrim("reason") <> '')
  ),
  CONSTRAINT "exp_ver_decisions_org_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exp_ver_decisions_org_revision_fkey"
    FOREIGN KEY ("organization_id", "revision_id") REFERENCES "expenditure_report_revisions"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exp_ver_decisions_org_decided_by_fkey"
    FOREIGN KEY ("organization_id", "decided_by_id") REFERENCES "users"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "expenditure_verification_decisions_organization_id_decided_at_idx"
  ON "expenditure_verification_decisions"("organization_id", "decided_at");

-- 4. Normalized maintenance parts tied to the exact immutable revision
CREATE TABLE IF NOT EXISTS "maintenance_cost_report_parts" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "revision_id" UUID NOT NULL,
  "part_name" VARCHAR(200) NOT NULL,
  "part_number" VARCHAR(100),
  "quantity" DECIMAL(10, 3) NOT NULL,
  "unit_price" DECIMAL(12, 2) NOT NULL,
  "total_price" DECIMAL(12, 2) NOT NULL,
  "notes" VARCHAR(500),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "maintenance_cost_report_parts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "maintenance_cost_report_parts_org_id_key" UNIQUE ("organization_id", "id"),
  CONSTRAINT "maint_cost_parts_quantity_pos_chk" CHECK ("quantity" > 0),
  CONSTRAINT "maint_cost_parts_unit_price_nonneg_chk" CHECK ("unit_price" >= 0),
  CONSTRAINT "maint_cost_parts_total_price_nonneg_chk" CHECK ("total_price" >= 0),
  CONSTRAINT "maint_cost_parts_org_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maint_cost_parts_org_revision_fkey"
    FOREIGN KEY ("organization_id", "revision_id") REFERENCES "expenditure_report_revisions"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "maintenance_cost_report_parts_organization_id_revision_id_idx"
  ON "maintenance_cost_report_parts"("organization_id", "revision_id");

-- 5. Extend expenditure_evidence with category and optional revision FK
ALTER TABLE "expenditure_evidence"
  ADD COLUMN IF NOT EXISTS "category" "ExpenditureEvidenceCategory" NOT NULL DEFAULT 'RECEIPT',
  ADD COLUMN IF NOT EXISTS "revision_id" UUID;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'expenditure_evidence_org_revision_fkey') THEN
    ALTER TABLE "expenditure_evidence"
      ADD CONSTRAINT "expenditure_evidence_org_revision_fkey"
      FOREIGN KEY ("organization_id", "revision_id")
      REFERENCES "expenditure_report_revisions"("organization_id", "id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "expenditure_evidence_organization_id_revision_id_idx"
  ON "expenditure_evidence"("organization_id", "revision_id");
