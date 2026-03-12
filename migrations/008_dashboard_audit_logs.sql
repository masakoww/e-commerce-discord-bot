-- migrations/008_dashboard_audit_logs.sql
-- Phase D: Dashboard-level audit trail for all admin actions.
--
-- Separate from `order_audit_logs` (which is bot-side, Discord-actor based).
-- This table records actions taken by dashboard users (Supabase Auth users).
--
-- Rows are append-only (no UPDATE/DELETE from application layer).
-- Retention: no automatic expiry — purge manually or via pg_cron if needed.

CREATE TABLE IF NOT EXISTS dashboard_audit_logs (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Actor: the authenticated dashboard user who performed the action
  actor_id     TEXT        NOT NULL,   -- Supabase user UUID (user.id)
  actor_email  TEXT        NOT NULL,   -- user.email for human readability
  actor_role   TEXT        NOT NULL,   -- 'staff' | 'manager' | 'owner'

  -- What happened
  action       TEXT        NOT NULL,   -- e.g. 'settings.update', 'catalog.category.create'
  target_type  TEXT,                   -- 'category' | 'product' | 'variant' | 'settings' | 'rebuild'
  target_id    TEXT,                   -- UUID of the affected row (null for settings/rebuild)

  -- Snapshots (nullable — not always captured for creates/deletes)
  before_json  JSONB,                  -- state before change
  after_json   JSONB,                  -- state after change (or insert payload)

  -- Context
  store_id     UUID        REFERENCES stores(id) ON DELETE SET NULL,
  ip_hint      TEXT,                   -- optional: first 2 octets of X-Forwarded-For
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index for querying by actor or target
CREATE INDEX IF NOT EXISTS idx_dashboard_audit_actor
  ON dashboard_audit_logs (actor_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dashboard_audit_target
  ON dashboard_audit_logs (target_type, target_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dashboard_audit_store
  ON dashboard_audit_logs (store_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dashboard_audit_action
  ON dashboard_audit_logs (action, created_at DESC);

COMMENT ON TABLE dashboard_audit_logs IS
  'Append-only audit trail for all dashboard user actions. '
  'Written by API route handlers via lib/audit/log.ts.';
