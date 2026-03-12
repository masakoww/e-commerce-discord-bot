-- migrations/011_announcements.sql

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

-- We don't drop the constraint by name because it might not exist explicitly or may be random,
-- so we just update the constraint if possible, but actually since we are using PostgreSQL, we can do this:
DO $$
DECLARE
    con_name TEXT;
BEGIN
    SELECT constraint_name INTO con_name
    FROM information_schema.table_constraints
    WHERE table_name = 'dashboard_commands' AND constraint_type = 'CHECK' AND constraint_name LIKE '%command%';
    
    IF con_name IS NOT NULL THEN
        EXECUTE 'ALTER TABLE dashboard_commands DROP CONSTRAINT ' || con_name;
    END IF;
END $$;

ALTER TABLE dashboard_commands ADD CONSTRAINT dashboard_commands_command_check CHECK (command IN ('rebuild_panels', 'publish_announcement'));
