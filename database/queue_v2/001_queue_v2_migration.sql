-- 001_queue_v2_migration.sql

CREATE SCHEMA IF NOT EXISTS queue_v2;

-- 1. Profiles (referenced by auth.users)
CREATE TABLE IF NOT EXISTS queue_v2.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT,
    email TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Streamer Configs
CREATE TABLE IF NOT EXISTS queue_v2.streamer_configs (
    user_id UUID PRIMARY KEY REFERENCES queue_v2.profiles(id) ON DELETE CASCADE,
    streamer_token_hash TEXT NOT NULL,
    webhook_secret_hash TEXT,
    settings JSONB DEFAULT '{}'::jsonb
);

-- 3. Players
CREATE TABLE IF NOT EXISTS queue_v2.players (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES queue_v2.profiles(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    game_id TEXT NOT NULL,
    membership TEXT DEFAULT 'REGULAR',
    status TEXT DEFAULT 'QUEUED',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Queue Entries
CREATE TABLE IF NOT EXISTS queue_v2.queue_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES queue_v2.profiles(id) ON DELETE CASCADE,
    player_id UUID NOT NULL REFERENCES queue_v2.players(id) ON DELETE CASCADE,
    position INT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('QUEUED', 'PLAYING', 'DONE', 'SKIPPED')),
    joined_at TIMESTAMPTZ DEFAULT NOW()
);

-- Constraint: Max 1 PLAYING per streamer
CREATE UNIQUE INDEX idx_one_playing_per_streamer
ON queue_v2.queue_entries (user_id)
WHERE status = 'PLAYING';

-- 5. Donations & Webhook Idempotency
CREATE TABLE IF NOT EXISTS queue_v2.donations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES queue_v2.profiles(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    external_id TEXT NOT NULL,
    amount NUMERIC NOT NULL,
    donor_name TEXT,
    status TEXT DEFAULT 'UNCLAIMED',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id, provider, external_id)
);

CREATE TABLE IF NOT EXISTS queue_v2.webhook_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES queue_v2.profiles(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    external_id TEXT NOT NULL,
    payload JSONB,
    processed BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id, provider, external_id)
);

-- 6. Activity Logs
CREATE TABLE IF NOT EXISTS queue_v2.activity_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES queue_v2.profiles(id) ON DELETE CASCADE,
    log_text TEXT NOT NULL,
    type TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- RLS Policies
ALTER TABLE queue_v2.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE queue_v2.streamer_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE queue_v2.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE queue_v2.queue_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE queue_v2.donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE queue_v2.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE queue_v2.activity_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owner access" ON queue_v2.profiles USING (id = auth.uid());
CREATE POLICY "Owner access" ON queue_v2.streamer_configs USING (user_id = auth.uid());
CREATE POLICY "Owner access" ON queue_v2.players USING (user_id = auth.uid());
CREATE POLICY "Owner access" ON queue_v2.queue_entries USING (user_id = auth.uid());
CREATE POLICY "Owner access" ON queue_v2.donations USING (user_id = auth.uid());
CREATE POLICY "Owner access" ON queue_v2.activity_logs USING (user_id = auth.uid());
-- webhook_events: Backend-only (no RLS for authenticated users, only service role)
-- Assuming backend uses service_role key to access

-- RPC Function Example (Atomic Queue Status)
CREATE OR REPLACE FUNCTION queue_v2.set_player_playing(p_user_id UUID, p_queue_id UUID)
RETURNS VOID AS $$
BEGIN
  -- Row level lock
  PERFORM 1 FROM queue_v2.streamer_configs WHERE user_id = p_user_id FOR UPDATE;

  UPDATE queue_v2.queue_entries
  SET status = 'DONE'
  WHERE user_id = p_user_id AND status = 'PLAYING';

  UPDATE queue_v2.queue_entries
  SET status = 'PLAYING'
  WHERE user_id = p_user_id AND id = p_queue_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
