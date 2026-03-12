-- Phase 2.9.1: Add request and guarantee parent category settings
-- Run in Supabase SQL Editor

ALTER TABLE guild_settings
  ADD COLUMN IF NOT EXISTS request_parent_category_id TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS guarantee_parent_category_id TEXT DEFAULT NULL;

-- request_parent_category_id: Discord category ID for custom ticket request channels
-- guarantee_parent_category_id: Discord category ID for guarantee claim channels
-- If NULL, falls back to ticket_parent_category_id

COMMENT ON COLUMN guild_settings.request_parent_category_id IS 'Discord category ID for custom ticket request channels';
COMMENT ON COLUMN guild_settings.guarantee_parent_category_id IS 'Discord category ID for guarantee claim channels';
