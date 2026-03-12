-- migrations/013_phase29_orders_type.sql
-- Phase 2.9: Add order type and payment method to orders table.
-- type: 'order' (default, standard buy flow) or 'request' (custom ticket request)
-- payment_method: payment approach used
-- Also relax the status CHECK to allow 'open' for request tickets.

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'order';

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'manual_qris';

-- Relax status CHECK to allow 'open' for request tickets
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('pending', 'completed', 'cancelled', 'open'));

COMMENT ON COLUMN orders.type IS 'order = standard buy flow, request = custom ticket request';
COMMENT ON COLUMN orders.payment_method IS 'Payment approach: manual_qris, etc.';
