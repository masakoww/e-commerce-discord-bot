-- ═══════════════════════════════════════════════════════════════════
-- JambiStore V3 — Full Database Schema (Merged)
-- Generated: 2026-03-04
-- Run this ONCE in Supabase SQL Editor on a fresh project
-- ═══════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────
-- 001: Core tables
-- ─────────────────────────────────────────────────────────────────

CREATE TABLE stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id TEXT UNIQUE NOT NULL,
  name TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE guild_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
  shop_parent_category_id TEXT,
  ticket_parent_category_id TEXT,
  user_panel_channel_id TEXT,
  log_channel_id TEXT,
  testimonial_channel_id TEXT DEFAULT NULL,
  staff_role_ids TEXT[] DEFAULT '{}',
  manager_role_ids TEXT[] DEFAULT '{}',
  owner_ids TEXT[] DEFAULT '{}',
  timezone TEXT DEFAULT 'Asia/Jakarta',
  -- Phase 2.9.1: separate parent categories
  request_parent_category_id TEXT DEFAULT NULL,
  guarantee_parent_category_id TEXT DEFAULT NULL,
  -- QR Codes (JSONB: {"qris": "https://...", "gopay": "https://..."})
  qr_codes JSONB DEFAULT '{}',
  UNIQUE(store_id)
);

COMMENT ON COLUMN guild_settings.manager_role_ids IS 'Discord role IDs: Manager access';
COMMENT ON COLUMN guild_settings.owner_ids IS 'Discord user IDs: Owner access';
COMMENT ON COLUMN guild_settings.staff_role_ids IS 'Discord role IDs: Staff access';
COMMENT ON COLUMN guild_settings.request_parent_category_id IS 'Discord category ID for custom ticket request channels';
COMMENT ON COLUMN guild_settings.guarantee_parent_category_id IS 'Discord category ID for guarantee claim channels';

CREATE TABLE categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  discord_channel_id TEXT,
  panel_message_id TEXT,
  sort_order INT DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  banner_url TEXT DEFAULT NULL,
  tos_text TEXT DEFAULT NULL,
  info_text TEXT DEFAULT NULL,
  panel_description TEXT DEFAULT NULL,
  panel_emoji TEXT DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID REFERENCES categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  image_url TEXT,
  emoji TEXT DEFAULT NULL,
  is_active BOOLEAN DEFAULT true,
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price_int INT NOT NULL,
  is_available BOOLEAN DEFAULT true,
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES stores(id),
  discord_user_id TEXT NOT NULL,
  discord_username TEXT,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending','completed','cancelled','open')),
  ticket_channel_id TEXT,
  short_code TEXT UNIQUE NOT NULL,
  summary_message_id TEXT,
  control_panel_message_id TEXT,
  total_int INT DEFAULT 0,
  -- Financials (set on completion)
  cost_int BIGINT DEFAULT NULL,
  final_sell_int BIGINT DEFAULT NULL,
  profit_int BIGINT DEFAULT NULL,
  -- Order type & payment
  type TEXT DEFAULT 'order',
  payment_method TEXT DEFAULT 'manual_qris',
  created_at TIMESTAMPTZ DEFAULT now(),
  completed_at TIMESTAMPTZ
);

COMMENT ON COLUMN orders.type IS 'order = standard buy flow, request = custom ticket request';
COMMENT ON COLUMN orders.payment_method IS 'Payment approach: manual_qris, etc.';

CREATE TABLE order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id),
  variant_id UUID REFERENCES variants(id),
  product_name TEXT NOT NULL,
  variant_name TEXT NOT NULL,
  qty INT NOT NULL DEFAULT 1,
  unit_price_int INT NOT NULL,
  override_unit_price_int INT,
  note TEXT
);

CREATE TABLE order_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
  staff_discord_user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  payload JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE affiliates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  discord_user_id TEXT NOT NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(store_id, code)
);

CREATE TABLE panel_registry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
  panel_type TEXT NOT NULL,
  ref_id UUID,
  channel_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────────
-- 005: Review requests (7-day auto-review lifecycle)
-- ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS review_requests (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id),
  user_id TEXT NOT NULL,
  store_id UUID NOT NULL REFERENCES stores(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'auto')),
  rating INT DEFAULT NULL CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  message TEXT DEFAULT NULL,
  due_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(order_id)
);

-- ─────────────────────────────────────────────────────────────────
-- 007: Dashboard command queue
-- ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS dashboard_commands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  command TEXT NOT NULL CHECK (command IN ('rebuild_panels', 'publish_announcement', 'create_category')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'done', 'error')),
  requested_by TEXT,
  nonce TEXT UNIQUE NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}',
  result JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

COMMENT ON TABLE dashboard_commands IS 'Queue for dashboard → bot out-of-band commands.';

-- ─────────────────────────────────────────────────────────────────
-- 008: Dashboard audit logs
-- ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS dashboard_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  before_json JSONB,
  after_json JSONB,
  store_id UUID REFERENCES stores(id) ON DELETE SET NULL,
  ip_hint TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────────
-- 009: Dashboard users
-- ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS dashboard_users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('owner', 'manager', 'staff')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by TEXT,
  last_login_at TIMESTAMPTZ
);

CREATE OR REPLACE FUNCTION trigger_set_dashboard_users_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS set_timestamp ON dashboard_users;
CREATE TRIGGER set_timestamp
BEFORE UPDATE ON dashboard_users
FOR EACH ROW
EXECUTE PROCEDURE trigger_set_dashboard_users_updated_at();

-- ─────────────────────────────────────────────────────────────────
-- 010: Dashboard users permissions & RLS
-- ─────────────────────────────────────────────────────────────────

GRANT SELECT ON dashboard_users TO anon;
GRANT SELECT ON dashboard_users TO authenticated;

ALTER TABLE dashboard_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own dashboard data" ON dashboard_users;
CREATE POLICY "Users can view their own dashboard data"
ON dashboard_users
FOR SELECT
TO authenticated
USING (auth.uid() = id);

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- ─────────────────────────────────────────────────────────────────
-- 011: Announcements
-- ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
  target_channel_id TEXT NOT NULL,
  title TEXT,
  description TEXT NOT NULL,
  color TEXT,
  image_url TEXT,
  thumbnail_url TEXT,
  footer TEXT,
  mention_mode TEXT DEFAULT 'none',
  payload JSONB NOT NULL DEFAULT '{}',
  message_id TEXT,
  message_link TEXT,
  actor_email TEXT,
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────────
-- 012: Giveaways
-- ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS giveaways (
  message_id TEXT PRIMARY KEY,
  store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
  channel_id TEXT NOT NULL,
  prize TEXT NOT NULL,
  winner_count INT DEFAULT 1,
  end_time BIGINT NOT NULL,
  is_active BOOLEAN DEFAULT true,
  required_winner_id TEXT,
  entrants JSONB DEFAULT '[]',
  winners JSONB DEFAULT '[]'
);

-- ─────────────────────────────────────────────────────────────────
-- Vouch Card: Reviews + Counters + Stats
-- ─────────────────────────────────────────────────────────────────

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

CREATE TABLE IF NOT EXISTS store_counters (
  store_id uuid PRIMARY KEY REFERENCES stores(id),
  vouch_counter bigint NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS store_stats (
  store_id uuid PRIMARY KEY REFERENCES stores(id),
  review_count bigint NOT NULL DEFAULT 0,
  review_sum bigint NOT NULL DEFAULT 0
);

-- ─────────────────────────────────────────────────────────────────
-- RPC: Atomic vouch counter increment
-- ─────────────────────────────────────────────────────────────────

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

-- ─────────────────────────────────────────────────────────────────
-- Indexes
-- ─────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_categories_store ON categories(store_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_variants_product ON variants(product_id);
CREATE INDEX IF NOT EXISTS idx_orders_store ON orders(store_id);
CREATE INDEX IF NOT EXISTS idx_orders_short_code ON orders(short_code);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(discord_user_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_order ON order_audit_logs(order_id);
CREATE INDEX IF NOT EXISTS idx_affiliates_store ON affiliates(store_id);
CREATE INDEX IF NOT EXISTS idx_affiliates_code ON affiliates(store_id, code);
CREATE INDEX IF NOT EXISTS idx_panel_registry_store ON panel_registry(store_id);
CREATE INDEX IF NOT EXISTS idx_review_requests_status_due ON review_requests(status, due_at);
CREATE INDEX IF NOT EXISTS idx_review_requests_user ON review_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_dashboard_commands_pending ON dashboard_commands (store_id, status, created_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_dashboard_audit_actor ON dashboard_audit_logs (actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dashboard_audit_target ON dashboard_audit_logs (target_type, target_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dashboard_audit_store ON dashboard_audit_logs (store_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dashboard_audit_action ON dashboard_audit_logs (action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_store_order ON reviews(store_id, order_id);
