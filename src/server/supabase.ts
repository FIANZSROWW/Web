import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config({ override: true });

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://zondbeazeoxrrsglefpz.supabase.co').trim();
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_PhT5QT7rBEm3eBs47Jn8Qg_VGqgFMdl').trim();

export const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_KEY, {
  db: { schema: 'queue_v2' },
  auth: { persistSession: false },
  global: {
    headers: {
      'Accept-Profile': 'queue_v2',
      'Content-Profile': 'queue_v2',
    },
  },
});

