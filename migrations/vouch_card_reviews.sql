-- ─────────────────────────────────────────────────────────────────
-- Vouch Card Review System — Migration
-- Run this in Supabase SQL Editor
-- ─────────────────────────────────────────────────────────────────

-- Reviews table (stores posted reviews with vouch numbers)
CREATE TABLE IF NOT EXISTS reviews (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  store_id uuid NOT NULL REFERENCES stores(id),
  order_id uuid NOT NULL,
  buyer_id text NOT NULL,
  buyer_username_snapshot text,
  staff_id text,
  product_name text NOT NULL,
  variant_name text,
  qty int,
  rating int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  vouch_number bigint NOT NULL,
  is_auto boolean NOT NULL DEFAULT false,
  created_at timestamptz DEFAULT now(),
  UNIQUE (store_id, order_id)
);

-- Global vouch counter per store (monotonic, never reused)
CREATE TABLE IF NOT EXISTS store_counters (
  store_id uuid PRIMARY KEY REFERENCES stores(id),
  vouch_counter bigint NOT NULL DEFAULT 0
);

-- Rating aggregates per store
CREATE TABLE IF NOT EXISTS store_stats (
  store_id uuid PRIMARY KEY REFERENCES stores(id),
  review_count bigint NOT NULL DEFAULT 0,
  review_sum bigint NOT NULL DEFAULT 0
);

-- Index for fast lookup
CREATE INDEX IF NOT EXISTS idx_reviews_store_order ON reviews(store_id, order_id);

-- Atomic counter increment function (used by reviewRepo)
CREATE OR REPLACE FUNCTION increment_vouch_counter(p_store_id uuid)
RETURNS bigint
LANGUAGE plpgsql
AS $$
DECLARE
  new_val bigint;
BEGIN
  INSERT INTO store_counters (store_id, vouch_counter)
  VALUES (p_store_id, 1)
  ON CONFLICT (store_id)
  DO UPDATE SET vouch_counter = store_counters.vouch_counter + 1
  RETURNING vouch_counter INTO new_val;
  RETURN new_val;
END;
$$;
