ALTER TABLE "fuel_requests"
  ADD COLUMN "purchase_action_at" TIMESTAMPTZ(6),
  ADD COLUMN "purchase_action_by_id" UUID;

ALTER TABLE "fuel_requests"
  ADD CONSTRAINT "fuel_requests_purchase_action_by_fkey"
  FOREIGN KEY ("organization_id", "purchase_action_by_id")
  REFERENCES "drivers"("organization_id", "id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "fuel_requests_purchase_action_at_idx"
  ON "fuel_requests" ("purchase_action_at");
