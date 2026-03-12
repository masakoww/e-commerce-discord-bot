-- migrations/009_dashboard_users.sql
-- Phase 2.1: Staff User Management source of truth

CREATE TABLE IF NOT EXISTS dashboard_users (
  id           UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email        TEXT        UNIQUE NOT NULL,
  role         TEXT        NOT NULL DEFAULT 'staff' CHECK (role IN ('owner', 'manager', 'staff')),
  is_active    BOOLEAN     NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by   TEXT,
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

-- Add policy to allow reading for authenticated users (or restrict via RLS, since we use Service Role for management)
-- For now, default RLS is open or disabled based on other tables.
