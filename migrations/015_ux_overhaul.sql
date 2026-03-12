-- ─────────────────────────────────────────────────────────────────
-- 015_ux_overhaul.sql — Product emoji + Category panel fields
-- Run in Supabase SQL Editor
-- ─────────────────────────────────────────────────────────────────

-- Product emoji (Discord custom emoji string, e.g. "<:spotify:123456>")
ALTER TABLE products ADD COLUMN IF NOT EXISTS emoji TEXT DEFAULT NULL;

-- Category panel customization
ALTER TABLE categories ADD COLUMN IF NOT EXISTS tos_text TEXT DEFAULT NULL;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS info_text TEXT DEFAULT NULL;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS panel_description TEXT DEFAULT NULL;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS panel_emoji TEXT DEFAULT NULL;
