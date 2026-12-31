-- Issue #87 Remediation: Official Immutable Approval Certificates
-- Forward-only additive migration. Do NOT deploy without explicit authorization.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ApprovalCertificateDomain') THEN
    CREATE TYPE "ApprovalCertificateDomain" AS ENUM ('FUEL_REQUEST', 'MAINTENANCE_REQUEST');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ApprovalCertificateMode') THEN
    CREATE TYPE "ApprovalCertificateMode" AS ENUM ('HUMAN_APPROVAL', 'OPTIONAL_STAGE_SKIPPED', 'AUTO_APPROVED');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "approval_certificates" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "domain" "ApprovalCertificateDomain" NOT NULL,
  "fuel_request_id" UUID,
  "maintenance_request_id" UUID,
  "workflow_instance_id" UUID NOT NULL,
  "workflow_cycle_id" UUID NOT NULL,
  "cycle_number" INTEGER NOT NULL,
  "version_number" INTEGER NOT NULL,
  "certificate_number" VARCHAR(80) NOT NULL,
  "approval_mode" "ApprovalCertificateMode" NOT NULL,
  "certificate_snapshot" JSONB NOT NULL,
  "issued_by_id" UUID,
  "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "approval_certificates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "approval_certificates_organization_id_id_key" UNIQUE ("organization_id", "id"),
  CONSTRAINT "approval_certs_org_cycle_key" UNIQUE ("organization_id", "workflow_cycle_id"),
  CONSTRAINT "approval_certs_org_number_key" UNIQUE ("organization_id", "certificate_number"),
  CONSTRAINT "approval_certs_org_fuel_version_key" UNIQUE ("organization_id", "fuel_request_id", "version_number"),
  CONSTRAINT "approval_certs_org_maint_version_key" UNIQUE ("organization_id", "maintenance_request_id", "version_number"),
  CONSTRAINT "approval_certs_positive_nums_chk" CHECK ("version_number" >= 1 AND "cycle_number" >= 1),
  CONSTRAINT "approval_certs_domain_target_chk" CHECK (
    ("domain" = 'FUEL_REQUEST' AND "fuel_request_id" IS NOT NULL AND "maintenance_request_id" IS NULL)
    OR ("domain" = 'MAINTENANCE_REQUEST' AND "maintenance_request_id" IS NOT NULL AND "fuel_request_id" IS NULL)
  ),
  CONSTRAINT "approval_certs_human_issuer_chk" CHECK (
    ("approval_mode" <> 'HUMAN_APPROVAL') OR ("issued_by_id" IS NOT NULL)
  ),
  CONSTRAINT "approval_certs_org_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "approval_certs_org_fuel_fkey"
    FOREIGN KEY ("organization_id", "fuel_request_id") REFERENCES "fuel_requests"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "approval_certs_org_maint_fkey"
    FOREIGN KEY ("organization_id", "maintenance_request_id") REFERENCES "maintenance_requests"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "approval_certs_org_instance_fkey"
    FOREIGN KEY ("organization_id", "workflow_instance_id") REFERENCES "approval_workflow_instances"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "approval_certs_org_cycle_fkey"
    FOREIGN KEY ("organization_id", "workflow_cycle_id") REFERENCES "approval_workflow_cycles"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "approval_certs_org_issued_by_fkey"
    FOREIGN KEY ("organization_id", "issued_by_id") REFERENCES "users"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "approval_certificates_organization_id_domain_idx"
  ON "approval_certificates"("organization_id", "domain");
CREATE INDEX IF NOT EXISTS "approval_certificates_organization_id_issued_at_idx"
  ON "approval_certificates"("organization_id", "issued_at");

CREATE OR REPLACE FUNCTION prevent_approval_certificate_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Approval certificates are immutable and cannot be updated or deleted.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_approval_certificates_immutable" ON "approval_certificates";
CREATE TRIGGER "trg_approval_certificates_immutable"
  BEFORE UPDATE OR DELETE ON "approval_certificates"
  FOR EACH ROW
  EXECUTE FUNCTION prevent_approval_certificate_mutation();
