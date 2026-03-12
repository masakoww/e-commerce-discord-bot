-- JambiStore V3 — Initial Schema
-- Run this in the Supabase SQL Editor

-- stores
CREATE TABLE stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id TEXT UNIQUE NOT NULL,
  name TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- guild_settings
CREATE TABLE guild_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
  shop_parent_category_id TEXT,
  ticket_parent_category_id TEXT,
  user_panel_channel_id TEXT,
  log_channel_id TEXT,
  staff_role_ids JSONB DEFAULT '[]',
  timezone TEXT DEFAULT 'Asia/Jakarta',
  UNIQUE(store_id)
);

-- categories
CREATE TABLE categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  discord_channel_id TEXT,
  panel_message_id TEXT,
  sort_order INT DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- products
CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID REFERENCES categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  image_url TEXT,
  is_active BOOLEAN DEFAULT true,
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- variants
CREATE TABLE variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price_int INT NOT NULL,
  is_available BOOLEAN DEFAULT true,
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- orders
CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES stores(id),
  discord_user_id TEXT NOT NULL,
  discord_username TEXT,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending','completed','cancelled')),
  ticket_channel_id TEXT,
  short_code TEXT UNIQUE NOT NULL,
  summary_message_id TEXT,
  control_panel_message_id TEXT,
  total_int INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  completed_at TIMESTAMPTZ
);

-- order_items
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

-- order_audit_logs
CREATE TABLE order_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
  staff_discord_user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  payload JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- affiliates
CREATE TABLE affiliates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  discord_user_id TEXT NOT NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(store_id, code)
);

-- panel_registry (tracks posted panel messages)
CREATE TABLE panel_registry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
  panel_type TEXT NOT NULL,
  ref_id UUID,
  channel_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Indexes for common queries
CREATE INDEX idx_categories_store ON categories(store_id);
CREATE INDEX idx_products_category ON products(category_id);
CREATE INDEX idx_variants_product ON variants(product_id);
CREATE INDEX idx_orders_store ON orders(store_id);
CREATE INDEX idx_orders_short_code ON orders(short_code);
CREATE INDEX idx_orders_user ON orders(discord_user_id);
CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_audit_logs_order ON order_audit_logs(order_id);
CREATE INDEX idx_affiliates_store ON affiliates(store_id);
CREATE INDEX idx_affiliates_code ON affiliates(store_id, code);
CREATE INDEX idx_panel_registry_store ON panel_registry(store_id);
