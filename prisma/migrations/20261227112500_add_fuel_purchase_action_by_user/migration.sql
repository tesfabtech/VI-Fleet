-- Phase 3 (Issue #81): Accurate actor attribution for fuel purchase confirmation
-- Adds nullable purchase_action_by_user_id referencing users(id).
-- Preserves existing purchase_action_by_id (drivers FK) for backward compatibility.

ALTER TABLE "fuel_requests"
  ADD COLUMN IF NOT EXISTS "purchase_action_by_user_id" UUID;

ALTER TABLE "fuel_requests"
  ADD CONSTRAINT "fuel_requests_purchase_action_by_user_id_fkey"
  FOREIGN KEY ("purchase_action_by_user_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "fuel_requests_purchase_action_by_user_id_idx"
  ON "fuel_requests" ("purchase_action_by_user_id");
