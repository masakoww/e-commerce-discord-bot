-- migrations/007_dashboard_commands.sql
-- Phase C: Supabase-based rebuild command queue.
-- Replaces the public-port HTTP bridge for dashboard → bot triggering.
--
-- Flow:
--   1. Dashboard inserts a row with status='pending'.
--   2. Bot polls every 15 seconds; picks up pending rows.
--   3. Bot executes the command, then upserts status='done'|'error' + result JSON.
--   4. Dashboard polls GET /api/trigger/rebuild/status?id=<id> to read the result.
--
-- Security: Only the service role key can insert/update this table.
-- RLS is OFF (service role bypasses it); no anon access is possible.

CREATE TABLE IF NOT EXISTS dashboard_commands (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id     UUID        NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  command      TEXT        NOT NULL CHECK (command IN ('rebuild_panels')),
  status       TEXT        NOT NULL DEFAULT 'pending'
                           CHECK (status IN ('pending', 'running', 'done', 'error')),
  requested_by TEXT,                        -- dashboard user email
  nonce        TEXT        UNIQUE NOT NULL, -- UUID v4 — prevents duplicate execution
  payload      JSONB       NOT NULL DEFAULT '{}',
  result       JSONB,                       -- set by bot on completion
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at   TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

-- The bot polls for pending commands by store + created_at order.
CREATE INDEX IF NOT EXISTS idx_dashboard_commands_pending
  ON dashboard_commands (store_id, status, created_at)
  WHERE status = 'pending';

-- Expire old commands automatically (Supabase pg_cron optional, or bot cleans up).
-- Commands older than 1 hour are considered stale.
COMMENT ON TABLE dashboard_commands IS
  'Queue for dashboard → bot out-of-band commands (e.g. panel rebuild). '
  'Bot polls this table and writes results back.';
