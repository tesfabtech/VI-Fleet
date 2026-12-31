-- Issue #87 Task 3 — Batch 1: Database-level immutability & cross-domain integrity triggers
--
-- Exact immutability boundary:
--   - Draft parent reports (`fuel_purchase_reports` / `maintenance_cost_reports` in DRAFT/RETURNED)
--     and unbound draft attachments (`expenditure_evidence.revision_id IS NULL`) remain mutable.
--   - The moment a revision is inserted into `expenditure_report_revisions`, the revision row,
--     its normalized `maintenance_cost_report_parts` rows, any `expenditure_evidence` row bound
--     to it (`revision_id IS NOT NULL`), and any `expenditure_verification_decisions` row are
--     strictly immutable (UPDATE and DELETE rejected at the database level).
--   - Legacy evidence rows (`revision_id IS NULL`) remain completely unaffected.

CREATE OR REPLACE FUNCTION reject_immutable_row_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Rows in table "%" are immutable and cannot be %d.', TG_TABLE_NAME, lower(TG_OP)
    USING ERRCODE = '23514';
END;
$$;

-- 1. expenditure_report_revisions: block UPDATE and DELETE
DROP TRIGGER IF EXISTS trg_exp_report_revisions_immutable ON "expenditure_report_revisions";
CREATE TRIGGER trg_exp_report_revisions_immutable
  BEFORE UPDATE OR DELETE ON "expenditure_report_revisions"
  FOR EACH ROW
  EXECUTE FUNCTION reject_immutable_row_mutation();

-- 2. expenditure_verification_decisions: block UPDATE and DELETE
DROP TRIGGER IF EXISTS trg_exp_ver_decisions_immutable ON "expenditure_verification_decisions";
CREATE TRIGGER trg_exp_ver_decisions_immutable
  BEFORE UPDATE OR DELETE ON "expenditure_verification_decisions"
  FOR EACH ROW
  EXECUTE FUNCTION reject_immutable_row_mutation();

-- 3. maintenance_cost_report_parts: block UPDATE and DELETE
DROP TRIGGER IF EXISTS trg_maint_cost_parts_immutable ON "maintenance_cost_report_parts";
CREATE TRIGGER trg_maint_cost_parts_immutable
  BEFORE UPDATE OR DELETE ON "maintenance_cost_report_parts"
  FOR EACH ROW
  EXECUTE FUNCTION reject_immutable_row_mutation();

-- 4. maintenance_cost_report_parts: enforce referenced revision belongs to MAINTENANCE_COST_REPORT
CREATE OR REPLACE FUNCTION validate_maint_part_revision_domain()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  rev_domain "ExpenditureReportDomain";
BEGIN
  SELECT domain INTO rev_domain
  FROM "expenditure_report_revisions"
  WHERE id = NEW.revision_id
    AND organization_id = NEW.organization_id;

  IF rev_domain IS NULL THEN
    RAISE EXCEPTION 'Referenced revision "%" does not exist in organization "%".',
      NEW.revision_id, NEW.organization_id
      USING ERRCODE = '23503';
  END IF;

  IF rev_domain <> 'MAINTENANCE_COST_REPORT' THEN
    RAISE EXCEPTION 'Maintenance part item can only reference a MAINTENANCE_COST_REPORT revision (got "%").',
      rev_domain
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_maint_cost_parts_domain_chk ON "maintenance_cost_report_parts";
CREATE TRIGGER trg_maint_cost_parts_domain_chk
  BEFORE INSERT ON "maintenance_cost_report_parts"
  FOR EACH ROW
  EXECUTE FUNCTION validate_maint_part_revision_domain();

-- 5. expenditure_evidence: protect already-bound revision attachments and verify parent match on bind
CREATE OR REPLACE FUNCTION validate_expenditure_evidence_revision_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  rev_domain "ExpenditureReportDomain";
  rev_fuel_id UUID;
  rev_maint_id UUID;
BEGIN
  -- Once attached to a revision, the evidence row cannot be modified or deleted.
  IF TG_OP = 'DELETE' THEN
    IF OLD.revision_id IS NOT NULL THEN
      RAISE EXCEPTION 'Submitted revision evidence "%" is immutable and cannot be deleted.', OLD.id
        USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.revision_id IS NOT NULL THEN
    RAISE EXCEPTION 'Submitted revision evidence "%" is immutable and cannot be modified.', OLD.id
      USING ERRCODE = '23514';
  END IF;

  -- Legacy / draft evidence with no revision remains unrestricted.
  IF NEW.revision_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT domain, fuel_purchase_report_id, maintenance_cost_report_id
  INTO rev_domain, rev_fuel_id, rev_maint_id
  FROM "expenditure_report_revisions"
  WHERE id = NEW.revision_id
    AND organization_id = NEW.organization_id;

  IF rev_domain IS NULL THEN
    RAISE EXCEPTION 'Referenced revision "%" does not exist in organization "%".',
      NEW.revision_id, NEW.organization_id
      USING ERRCODE = '23503';
  END IF;

  IF rev_domain = 'FUEL_PURCHASE_REPORT' THEN
    IF NEW.entity_type <> 'fuel_purchase_report' OR NEW.entity_id::text <> rev_fuel_id::text THEN
      RAISE EXCEPTION 'Evidence entity (% / %) does not match Fuel revision parent (%).',
        NEW.entity_type, NEW.entity_id, rev_fuel_id
        USING ERRCODE = '23514';
    END IF;
  ELSIF rev_domain = 'MAINTENANCE_COST_REPORT' THEN
    IF NEW.entity_type <> 'maintenance_cost_report' OR NEW.entity_id::text <> rev_maint_id::text THEN
      RAISE EXCEPTION 'Evidence entity (% / %) does not match Maintenance revision parent (%).',
        NEW.entity_type, NEW.entity_id, rev_maint_id
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_expenditure_evidence_revision_integrity ON "expenditure_evidence";
CREATE TRIGGER trg_expenditure_evidence_revision_integrity
  BEFORE INSERT OR UPDATE OR DELETE ON "expenditure_evidence"
  FOR EACH ROW
  EXECUTE FUNCTION validate_expenditure_evidence_revision_integrity();
