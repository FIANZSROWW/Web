-- ==============================================================================
-- FINAL SCHEMA: ANTRIAN 1V1 (ISOLATED SCHEMA: queue_v2)
-- ==============================================================================

CREATE SCHEMA IF NOT EXISTS queue_v2;

-- 1. FUNGSI GENERATOR ID
CREATE OR REPLACE FUNCTION queue_v2.generate_id(prefix TEXT) 
RETURNS TEXT AS $$
BEGIN RETURN prefix || '_' || substring(replace(gen_random_uuid()::text, '-', '') from 1 for 12); END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = queue_v2;

-- 2. TABEL
-- A. STREAMERS
CREATE TABLE queue_v2.streamers (
  id TEXT PRIMARY KEY DEFAULT queue_v2.generate_id('usr'),
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- B. STREAMER_SECRETS (Server-only)
CREATE TABLE queue_v2.streamer_secrets (
  streamer_id TEXT PRIMARY KEY REFERENCES queue_v2.streamers(id) ON DELETE CASCADE,
  obs_token_hash TEXT NOT NULL,
  webhook_key_hash TEXT UNIQUE NOT NULL,
  webhook_secret_encrypted BYTEA,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- C. WEBHOOK_EVENTS (Deduplikasi)
CREATE TABLE queue_v2.webhook_events (
  id TEXT PRIMARY KEY DEFAULT queue_v2.generate_id('wh'),
  streamer_id TEXT NOT NULL REFERENCES queue_v2.streamers(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  external_event_id TEXT NOT NULL,
  raw_payload JSONB NOT NULL,
  status TEXT DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSED', 'FAILED')),
  error_message TEXT,
  received_at TIMESTAMPTZ DEFAULT now(),
  processed_at TIMESTAMPTZ,
  UNIQUE (streamer_id, provider, external_event_id)
);

-- D. QUEUE_ENTRIES
CREATE TABLE queue_v2.queue_entries (
  id TEXT PRIMARY KEY DEFAULT queue_v2.generate_id('qe'),
  streamer_id TEXT NOT NULL REFERENCES queue_v2.streamers(id) ON DELETE CASCADE,
  player_name TEXT NOT NULL,
  player_id TEXT NOT NULL,
  game_id TEXT NOT NULL,
  status TEXT DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'PLAYING', 'DONE', 'SKIPPED')),
  position INT NOT NULL,
  source TEXT CHECK (source IN ('MANUAL', 'DONATION')),
  donation_event_id TEXT REFERENCES queue_v2.webhook_events(id),
  donation_snapshot JSONB,
  joined_at TIMESTAMPTZ DEFAULT now(),
  finished_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX idx_queue_active_pos ON queue_v2.queue_entries (streamer_id, position) WHERE status = 'QUEUED';

-- E. ACTIVITY_LOGS
CREATE TABLE queue_v2.activity_logs (
  id TEXT PRIMARY KEY DEFAULT queue_v2.generate_id('log'),
  streamer_id TEXT NOT NULL REFERENCES queue_v2.streamers(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  details JSONB,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. RLS POLICIES
ALTER TABLE queue_v2.streamers ENABLE ROW LEVEL SECURITY;
ALTER TABLE queue_v2.queue_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE queue_v2.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE queue_v2.activity_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owner access streamers" ON queue_v2.streamers FOR ALL USING (auth.uid() = auth_user_id) WITH CHECK (auth.uid() = auth_user_id);
CREATE POLICY "Owner access queue" ON queue_v2.queue_entries FOR ALL USING (streamer_id IN (SELECT id FROM queue_v2.streamers WHERE auth_user_id = auth.uid())) WITH CHECK (streamer_id IN (SELECT id FROM queue_v2.streamers WHERE auth_user_id = auth.uid()));
CREATE POLICY "Owner access webhooks" ON queue_v2.webhook_events FOR SELECT USING (streamer_id IN (SELECT id FROM queue_v2.streamers WHERE auth_user_id = auth.uid()));
CREATE POLICY "Owner access logs" ON queue_v2.activity_logs FOR SELECT USING (streamer_id IN (SELECT id FROM queue_v2.streamers WHERE auth_user_id = auth.uid()));

-- 4. RPC
CREATE OR REPLACE FUNCTION queue_v2.process_webhook_entry(p_streamer_id TEXT, p_provider TEXT, p_ext_id TEXT, p_payload JSONB) 
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = queue_v2 AS $$
DECLARE v_event_id TEXT; v_next_pos INT;
BEGIN
  PERFORM * FROM queue_v2.streamers WHERE id = p_streamer_id FOR UPDATE;
  
  INSERT INTO queue_v2.webhook_events (streamer_id, provider, external_event_id, raw_payload, status)
  VALUES (p_streamer_id, p_provider, p_ext_id, p_payload, 'PROCESSED') RETURNING id INTO v_event_id;
  
  SELECT COALESCE(MAX(position), 0) + 1 INTO v_next_pos FROM queue_v2.queue_entries WHERE streamer_id = p_streamer_id AND status = 'QUEUED';
  
  INSERT INTO queue_v2.queue_entries (streamer_id, player_name, player_id, game_id, position, source, donation_event_id, donation_snapshot)
  VALUES (p_streamer_id, (p_payload->>'name'), (p_payload->>'id'), (p_payload->>'game_id'), v_next_pos, 'DONATION', v_event_id, p_payload);
  
  UPDATE queue_v2.webhook_events SET status = 'PROCESSED', processed_at = now() WHERE id = v_event_id;
  RETURN 'SUCCESS';
EXCEPTION WHEN unique_violation THEN RETURN 'DUPLICATE';
WHEN OTHERS THEN RAISE EXCEPTION 'Webhook failed: %', SQLERRM;
END;
$$;

CREATE OR REPLACE FUNCTION queue_v2.get_public_overlay_data(p_token_raw TEXT, p_streamer_id TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = queue_v2 AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM queue_v2.streamer_secrets WHERE streamer_id = p_streamer_id AND obs_token_hash = crypt(p_token_raw, obs_token_hash)) THEN
    RETURN NULL;
  END IF;
  RETURN (SELECT jsonb_build_object('title', settings->>'title') FROM queue_v2.streamers WHERE id = p_streamer_id);
END;
$$;

-- 5. TRIGGER
CREATE OR REPLACE FUNCTION queue_v2.handle_new_user() RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO queue_v2.streamers (auth_user_id, name, email)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'name', 'Streamer'), COALESCE(NEW.email, ''));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = queue_v2;

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION queue_v2.handle_new_user();

-- 6. GRANT/REVOKE
REVOKE ALL ON ALL TABLES IN SCHEMA queue_v2 FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA queue_v2 FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA queue_v2 TO authenticated, anon, service_role;
GRANT SELECT, UPDATE ON queue_v2.streamers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON queue_v2.queue_entries TO authenticated;
GRANT SELECT ON queue_v2.webhook_events, queue_v2.activity_logs TO authenticated;

GRANT EXECUTE ON FUNCTION queue_v2.get_public_overlay_data(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION queue_v2.process_webhook_entry(TEXT, TEXT, TEXT, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION queue_v2.generate_id(TEXT) TO authenticated, service_role;
