-- 002_queue_v2_rollback.sql

DROP FUNCTION IF EXISTS queue_v2.set_player_playing(UUID, UUID);

DROP TABLE IF EXISTS queue_v2.activity_logs;
DROP TABLE IF EXISTS queue_v2.webhook_events;
DROP TABLE IF EXISTS queue_v2.donations;
DROP TABLE IF EXISTS queue_v2.queue_entries;
DROP TABLE IF EXISTS queue_v2.players;
DROP TABLE IF EXISTS queue_v2.streamer_configs;
DROP TABLE IF EXISTS queue_v2.profiles;

DROP SCHEMA IF EXISTS queue_v2;
