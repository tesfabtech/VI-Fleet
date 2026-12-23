-- Migration: 20261221000100_backfill_purchased_status
--
-- Promotes legacy APPROVED fuel requests that already have purchase_action_at set
-- to PURCHASED status.  These records were marked as completed by the old
-- completeDriverFuelRequest action, which wrote purchaseActionAt but never
-- advanced the status.
--
-- This is safe to run multiple times (WHERE guard prevents double-updates).

UPDATE fuel_requests
SET
  status = 'PURCHASED',
  updated_at = NOW()
WHERE
  status = 'APPROVED'
  AND purchase_action_at IS NOT NULL;
