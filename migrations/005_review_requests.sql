-- ─────────────────────────────────────────────────────────────
-- 005_review_requests.sql
-- Tracks review requests after order completion.
-- Auto-reviews are generated after 7 days if user doesn't submit.
-- ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS review_requests (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  order_id    UUID NOT NULL REFERENCES orders(id),
  user_id     TEXT NOT NULL,
  store_id    UUID NOT NULL REFERENCES stores(id),
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'auto')),
  rating      INT DEFAULT NULL CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  message     TEXT DEFAULT NULL,
  due_at      TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(order_id)
);

CREATE INDEX IF NOT EXISTS idx_review_requests_status_due ON review_requests(status, due_at);
CREATE INDEX IF NOT EXISTS idx_review_requests_user ON review_requests(user_id);

-- Testimonial channel setting
ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS testimonial_channel_id TEXT DEFAULT NULL;

