# Queue V2 Database Migration

## Instructions

1.  Open Supabase SQL Editor.
2.  Run `001_queue_v2_migration.sql` to create schema, tables, and policies.
3.  Run `003_queue_v2_verification.sql` to verify deployment.
4.  Run `004_queue_v2_test.sql` (after replacing `<TEST_USER_ID>` and `<TEST_QUEUE_ID>`) to test functionality.
5.  If something goes wrong, run `002_queue_v2_rollback.sql`.
