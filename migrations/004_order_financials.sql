-- ─────────────────────────────────────────────────────────────
-- 004_order_financials.sql
-- Adds cost, final sell, and profit columns to orders table.
-- Also adds banner_url to categories table.
-- ─────────────────────────────────────────────────────────────

-- Financial columns for order completion
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cost_int        BIGINT DEFAULT NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS final_sell_int  BIGINT DEFAULT NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS profit_int      BIGINT DEFAULT NULL;

-- Banner image URL for category panels
ALTER TABLE categories ADD COLUMN IF NOT EXISTS banner_url TEXT DEFAULT NULL;
