-- 004_queue_v2_test.sql

-- Test Idempotency for Webhook
INSERT INTO queue_v2.webhook_events (user_id, provider, external_id) 
VALUES ('<TEST_USER_ID>', 'sociabuzz', 'evt_123');
-- This should fail on second attempt:
-- INSERT INTO queue_v2.webhook_events (user_id, provider, external_id) 
-- VALUES ('<TEST_USER_ID>', 'sociabuzz', 'evt_123');

-- Test Set PLAYING Transaction
SELECT queue_v2.set_player_playing('<TEST_USER_ID>', '<TEST_QUEUE_ID>');
