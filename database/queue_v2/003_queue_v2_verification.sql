-- 003_queue_v2_verification.sql

-- Check tables
SELECT table_name FROM information_schema.tables WHERE table_schema = 'queue_v2';

-- Check RLS
SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'queue_v2';

-- Check indices
SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'queue_v2';
