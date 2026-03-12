-- ─────────────────────────────────────────────────────────────────
-- 003_phase1_1_settings.sql
-- Phase 1.1: Add manager_role_ids and owner_ids to guild_settings
-- Run in Supabase SQL Editor BEFORE deploying Phase 1.1 code
-- ─────────────────────────────────────────────────────────────────

-- Add manager_role_ids (text array for Discord role IDs)
ALTER TABLE guild_settings
  ADD COLUMN IF NOT EXISTS manager_role_ids TEXT[] DEFAULT '{}';

-- Add owner_ids (text array for Discord user IDs)
ALTER TABLE guild_settings
  ADD COLUMN IF NOT EXISTS owner_ids TEXT[] DEFAULT '{}';

-- Ensure staff_role_ids exists as array (may already exist)
-- If staff_role_ids is currently JSONB, this will need manual data migration
ALTER TABLE guild_settings
  ADD COLUMN IF NOT EXISTS staff_role_ids TEXT[] DEFAULT '{}';

-- Comment for documentation
COMMENT ON COLUMN guild_settings.manager_role_ids IS 'Discord role IDs that have Manager access (can manage products & categories)';
COMMENT ON COLUMN guild_settings.owner_ids IS 'Discord user IDs that have Owner access (full access)';
COMMENT ON COLUMN guild_settings.staff_role_ids IS 'Discord role IDs that have Staff access (can manage tickets)';
