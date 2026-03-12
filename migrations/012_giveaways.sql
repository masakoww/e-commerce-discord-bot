-- migrations/012_giveaways.sql
CREATE TABLE IF NOT EXISTS giveaways (
  message_id TEXT PRIMARY KEY,
  store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
  channel_id TEXT NOT NULL,
  prize TEXT NOT NULL,
  winner_count INT DEFAULT 1,
  end_time BIGINT NOT NULL,
  is_active BOOLEAN DEFAULT true,
  required_winner_id TEXT,
  entrants JSONB DEFAULT '[]',
  winners JSONB DEFAULT '[]'
);
