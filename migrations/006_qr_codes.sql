-- ─────────────────────────────────────────────────────────────
-- 006_qr_codes.sql
-- Adds JSONB column for QR code storage in guild_settings.
-- Example value: {"qris": "https://...", "gopay": "https://..."}
-- ─────────────────────────────────────────────────────────────

ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS qr_codes JSONB DEFAULT '{}';
