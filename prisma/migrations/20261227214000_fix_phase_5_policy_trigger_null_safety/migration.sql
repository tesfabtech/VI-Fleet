-- Migration: 20261227214000_fix_phase_5_policy_trigger_null_safety
-- Issue #81 Phase 5 Corrective Migration: Fail-closed NULL-safe trigger checks.
--
-- Fixes PostgreSQL three-valued-logic bug where:
--   current_setting('vifleet.allow_canonical_baseline_change', true) = 'on'
-- evaluates to NULL when the setting is absent, causing `IF NOT v_allow_change`
-- to evaluate to NULL (falsy) and fail OPEN.
--
-- Uses COALESCE(..., FALSE) and `IS NOT TRUE` on BOTH:
--   1. trg_validate_built_in_role_default_permission()
--   2. trg_validate_built_in_role_permission_policy()
--
-- Idempotent and safe for both already-migrated disposable/staging environments
-- and fresh deployments.

CREATE OR REPLACE FUNCTION trg_validate_built_in_role_default_permission()
RETURNS TRIGGER AS $$
DECLARE
  v_is_platform_only BOOLEAN;
  v_allow_change BOOLEAN;
BEGIN
  v_allow_change := COALESCE(
    current_setting('vifleet.allow_canonical_baseline_change', true) = 'on',
    FALSE
  );

  IF TG_OP = 'DELETE' THEN
    IF v_allow_change IS NOT TRUE THEN
      RAISE EXCEPTION 'Built-in role canonical defaults cannot be deleted outside a controlled migration';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF v_allow_change IS NOT TRUE THEN
      RAISE EXCEPTION 'Built-in role canonical defaults cannot be modified outside a controlled migration';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF v_allow_change IS NOT TRUE THEN
      RAISE EXCEPTION 'Built-in role canonical defaults cannot be inserted outside a controlled migration';
    END IF;
  END IF;

  SELECT is_platform_only INTO v_is_platform_only
  FROM permissions
  WHERE id = NEW.permission_id;

  IF v_is_platform_only IS NULL THEN
    RAISE EXCEPTION 'Permission % does not exist in catalog', NEW.permission_id;
  END IF;

  IF v_is_platform_only IS TRUE THEN
    RAISE EXCEPTION 'Platform-only permissions cannot be added to built-in role defaults';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION trg_validate_built_in_role_permission_policy()
RETURNS TRIGGER AS $$
DECLARE
  v_is_platform_only BOOLEAN;
  v_allow_change BOOLEAN;
BEGIN
  v_allow_change := COALESCE(
    current_setting('vifleet.allow_canonical_baseline_change', true) = 'on',
    FALSE
  );

  IF TG_OP IN ('INSERT', 'UPDATE', 'DELETE') AND v_allow_change IS NOT TRUE THEN
    RAISE EXCEPTION 'Built-in role permission policies cannot be modified outside a controlled migration';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  SELECT is_platform_only INTO v_is_platform_only
  FROM permissions
  WHERE id = NEW.permission_id;

  IF v_is_platform_only IS NULL THEN
    RAISE EXCEPTION 'Permission % does not exist in catalog', NEW.permission_id;
  END IF;

  IF v_is_platform_only IS TRUE THEN
    RAISE EXCEPTION 'Platform-only permissions cannot be added to built-in role policies';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
