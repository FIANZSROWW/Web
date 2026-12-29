import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

dotenv.config({ override: true });

import { db } from './src/server/db';
import { sociabuzzService } from './src/server/sociabuzz';
import {
  extractQueueAccountId,
  getSociabuzzQueue,
  isAllowedQueueUrl,
  type SociabuzzQueueEntry,
} from './src/server/sociabuzzQueue';
import { realtimeHub } from './src/server/realtime';
import type { UserProfile, OverlaySettings, OverlayCustomColors } from './src/types/queue';
import { DEFAULT_OVERLAY_COLORS } from './src/types/queue';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const app = express();

const SUPABASE_URL = (
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  'https://zondbeazeoxrrsglefpz.supabase.co'
).trim();

const SUPABASE_KEY = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_PhT5QT7rBEm3eBs47Jn8Qg_VGqgFMdl'
).trim();

// Diagnostik: tampilkan jenis key Supabase yang dipakai server (tanpa membocorkan isinya).
function describeSupabaseKey(): string {
  const names = ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_KEY', 'SUPABASE_ANON_KEY', 'VITE_SUPABASE_ANON_KEY'];
  const used = names.find((n) => (process.env[n] || '').trim()) || 'nilai-bawaan-kode (env tidak terisi)';
  let role = 'tidak diketahui';
  if (SUPABASE_KEY.startsWith('sb_secret_')) role = 'secret (setara service_role)';
  else if (SUPABASE_KEY.startsWith('sb_publishable_')) role = 'publishable (BUKAN service_role)';
  else {
    try {
      const payload = JSON.parse(Buffer.from(SUPABASE_KEY.split('.')[1], 'base64url').toString());
      role = String(payload.role || role);
    } catch {
      /* ignore */
    }
  }
  return `env=${used} | role=${role}`;
}
console.log('[SUPABASE_KEY_INFO]', describeSupabaseKey());

function getSupabaseHost(): string {
  try {
    const raw = SUPABASE_URL || '';
    const normalized = raw.startsWith('http') ? raw : `https://${raw}`;
    return new URL(normalized).hostname;
  } catch {
    return 'unknown';
  }
}

function isUUID(val?: string): boolean {
  return Boolean(
    val &&
      typeof val === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim())
  );
}

function sanitizeLogMessage(msg: unknown): string {
  const str = typeof msg === 'string' ? msg : JSON.stringify(msg);
  return str.replace(/([a-zA-Z0-9_\-]{20,})/g, (match) => {
    if (
      match.startsWith('sb_') ||
      match.startsWith('ey') ||
      match.startsWith('1v1_') ||
      match.startsWith('sess_') ||
      match.startsWith('tok_')
    ) {
      return match.slice(0, 7) + '***';
    }
    return match;
  });
}

// Global server Supabase clients configured to schema queue_v2
const supabaseServer = createClient(SUPABASE_URL, SUPABASE_KEY, {
  db: { schema: 'queue_v2' },
  auth: { persistSession: false },
});

// Server-only admin client using SUPABASE_SERVICE_ROLE_KEY if configured in server environment
const supabaseAdmin = process.env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      db: { schema: 'queue_v2' },
      auth: { persistSession: false },
    })
  : supabaseServer;

/* ==========================================================================
   KREDENSIAL AWET + SNAPSHOT ANTREAN (Supabase queue_v2)
   ========================================================================== */

// Hash SHA-256 -> format bytea hex yang dikenali PostgREST.
function sha256Bytea(value: string): string {
  return '\\x' + crypto.createHash('sha256').update(value.trim()).digest('hex');
}

// Simpan hash token overlay / webhook key ke queue_v2.streamer_secrets (lewat RPC),
// lalu simpan nilai aslinya di streamers.settings supaya dashboard bisa menampilkannya lagi.
async function persistStreamerCredentials(
  authUserId: string,
  creds: { streamer_token?: string; webhook_key?: string },
  userClient?: any
): Promise<{ ok: boolean; error?: string }> {
  try {
    if (creds.streamer_token) {
      const { error } = await supabaseAdmin.rpc('set_overlay_token_hash', {
        p_auth_user_id: authUserId,
        p_token_hash: sha256Bytea(creds.streamer_token),
      });
      if (error) return { ok: false, error: `set_overlay_token_hash: ${error.message}` };
    }
    if (creds.webhook_key) {
      const { error } = await supabaseAdmin.rpc('set_webhook_credentials', {
        p_auth_user_id: authUserId,
        p_webhook_key_hash: sha256Bytea(creds.webhook_key),
        p_secret_enc: null,
      });
      if (error) return { ok: false, error: `set_webhook_credentials: ${error.message}` };
    }

    const reader = userClient || supabaseAdmin;
    const { data: row, error: rowErr } = await reader
      .from('streamers')
      .select('display_name, overlay_title, settings')
      .eq('id', authUserId)
      .maybeSingle();
    if (rowErr || !row) {
      return { ok: false, error: `baca streamers: ${rowErr?.message || 'baris tidak ditemukan'}` };
    }

    const merged: Record<string, unknown> =
      row.settings && typeof row.settings === 'object' ? { ...row.settings } : {};
    if (creds.streamer_token) merged.streamer_token = creds.streamer_token;
    if (creds.webhook_key) merged.webhook_key = creds.webhook_key;

    let saved = false;
    let lastErr = '';
    if (userClient) {
      const { error } = await userClient.rpc('update_my_settings', {
        p_display_name: row.display_name,
        p_overlay_title: row.overlay_title,
        p_settings: merged,
      });
      if (!error) saved = true;
      else lastErr = error.message;
    }
    if (!saved) {
      const { error } = await supabaseAdmin
        .from('streamers')
        .update({ settings: merged, updated_at: new Date().toISOString() })
        .eq('id', authUserId);
      if (!error) saved = true;
      else lastErr = error.message;
    }
    return saved ? { ok: true } : { ok: false, error: `simpan settings: ${lastErr}` };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e) };
  }
}

// Ambil antrean + donasi dari queue_v2.queue_entries untuk dashboard.
async function fetchSupabaseQueueSnapshot(
  client: any,
  streamerId: string,
  settings: { vip_min_donation?: number; vvip_min_donation?: number; sociabuzz_queue_url?: string }
): Promise<{ queue: any[]; donations: any[]; stats: any } | null> {
  try {
    const cols =
      'id, webhook_event_id, player_name, game_id, source, status, queue_position, donation_amount, donation_message, created_at, updated_at';

    const activeRes = await client
      .from('queue_entries')
      .select(cols)
      .eq('streamer_id', streamerId)
      .in('status', ['WAITING', 'PLAYING'])
      .order('queue_position', { ascending: true });
    if (activeRes.error) throw activeRes.error;

    const recentRes = await client
      .from('queue_entries')
      .select(cols)
      .eq('streamer_id', streamerId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (recentRes.error) throw recentRes.error;

    const vip = Number(settings.vip_min_donation ?? 25000);
    const vvip = Number(settings.vvip_min_donation ?? 50000);
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);

    const toItem = (qe: any) => {
      const amount = Number(qe.donation_amount) || 0;
      const membership = amount >= vvip && amount > 0 ? 'VVIP' : amount >= vip && amount > 0 ? 'VIP' : 'REGULAR';
      const status = qe.status === 'WAITING' ? 'QUEUED' : qe.status;
      return {
        id: qe.id,
        player_id: qe.id,
        position: qe.queue_position ?? 0,
        status,
        joined_at: qe.created_at,
        player: {
          id: qe.id,
          name: qe.player_name,
          game_id: qe.game_id || '-',
          membership,
          status,
          created_at: qe.created_at,
          updated_at: qe.updated_at,
        },
      };
    };

    let queue = (activeRes.data || []).map(toItem);

    // Gabungkan antrean dari leaderboard Sociabuzz (urutan Sociabuzz didahulukan)
    const lbUrl = resolveQueueLeaderboardUrl(settings as any);
    const lbEntries = lbUrl ? await getSociabuzzQueue(lbUrl) : null;
    if (lbEntries) {
      pruneHiddenQueueEntries(streamerId, settings as any, lbEntries, client);
      const sbIds = new Set(lbEntries.map((e) => e.game_id));
      const visible = applyHiddenQueueFilter(lbEntries, settings as any);
      const ordering = orderSociabuzzEntries(visible, settings as any);
      persistTierSince(streamerId, ordering.changes, ordering.stale, client);
      const sbItems = sociabuzzEntriesToQueueItems(ordering.ordered, settings as any, 'QUEUED');
      const rest = queue.filter((it: any) => !sbIds.has(String(it.player.game_id)));
      queue = [...sbItems, ...rest].map((it: any, i: number) => ({ ...it, position: i + 1 }));
    }
    const recent: any[] = recentRes.data || [];
    const donationRows = recent.filter((r) => r.source === 'DONATION');

    const donations = donationRows.slice(0, 20).map((r) => ({
      id: r.id,
      external_donation_id: r.webhook_event_id || r.id,
      donor_name: r.player_name,
      amount: Number(r.donation_amount) || 0,
      message: r.donation_message || '',
      status: 'CLAIMED',
      created_at: r.created_at,
    }));

    const doneToday = recent.filter(
      (r) => r.status === 'DONE' && new Date(r.updated_at) >= startOfDay
    ).length;
    const donationsToday = donationRows
      .filter((r) => new Date(r.created_at) >= startOfDay)
      .reduce((sum, r) => sum + (Number(r.donation_amount) || 0), 0);

    const playing = queue.find((q) => q.status === 'PLAYING') || null;
    const next = queue.find((q) => q.status === 'QUEUED') || null;

    return {
      queue,
      donations,
      stats: {
        total_queued: queue.filter((q) => q.status === 'QUEUED').length,
        currently_playing: playing,
        done_today: doneToday,
        total_donations_today: donationsToday,
        next_player: next,
      },
    };
  } catch (e: any) {
    console.warn('[Supabase Queue Snapshot Notice]', sanitizeLogMessage(e?.message || e));
    return null;
  }
}

// Ambil log event webhook dari queue_v2.webhook_events untuk menu "Sociabuzz Webhook".
async function fetchSupabaseWebhookEvents(client: any, streamerId: string): Promise<any[] | null> {
  try {
    const { data, error } = await client
      .from('webhook_events')
      .select('id, provider, external_event_id, status, failure_reason, payload_snapshot, created_at')
      .eq('streamer_id', streamerId)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) throw error;
    return (data || []).map((ev: any) => {
      const body: Record<string, unknown> =
        ev.payload_snapshot && typeof ev.payload_snapshot === 'object' ? ev.payload_snapshot : {};
      const parsed = sociabuzzService.parsePayload(body);
      return {
        id: ev.id,
        provider: 'sociabuzz',
        external_event_id: ev.external_event_id,
        payload: {
          body,
          extracted: {
            donor_name: parsed.donorName,
            amount: parsed.amount,
            message: parsed.message,
            game_id: parsed.gameId,
          },
        },
        processed: ev.status === 'PROCESSED',
        error: ev.failure_reason || undefined,
        created_at: ev.created_at,
      };
    });
  } catch (e: any) {
    console.warn('[Supabase Webhook Events Notice]', sanitizeLogMessage(e?.message || e));
    return null;
  }
}

// URL leaderboard antrean Sociabuzz milik streamer (berbeda untuk tiap streamer).
// Diisi otomatis dari webhook pertama (lihat autoSetQueueLeaderboardUrl) atau manual di Pengaturan.
function resolveQueueLeaderboardUrl(settings?: Record<string, any> | null): string {
  return settings && typeof settings.sociabuzz_queue_url === 'string' ? settings.sociabuzz_queue_url.trim() : '';
}

// Webhook Sociabuzz membawa ID akun kreator di field `id` (sama di setiap donasi).
// Dari ID itu link leaderboard antrean disusun dan disimpan sekali jika belum ada.
async function autoSetQueueLeaderboardUrl(streamerId: string, rawAccountId: unknown): Promise<void> {
  try {
    const accountId = String(rawAccountId ?? '').trim();
    if (!/^\d{4,20}$/.test(accountId)) return;

    const { data: row, error } = await supabaseAdmin
      .from('streamers')
      .select('settings')
      .eq('id', streamerId)
      .maybeSingle();
    if (error || !row) return;

    const current: Record<string, unknown> =
      row.settings && typeof row.settings === 'object' ? { ...row.settings } : {};
    if (typeof current.sociabuzz_queue_url === 'string' && current.sociabuzz_queue_url.trim()) return;

    current.sociabuzz_queue_url = `https://sociabuzz.com/pro/tribe/queueleaderboard/${accountId}`;
    const { error: upErr } = await supabaseAdmin
      .from('streamers')
      .update({ settings: current, updated_at: new Date().toISOString() })
      .eq('id', streamerId);
    if (upErr) console.warn('[Auto Queue URL Notice]', sanitizeLogMessage(upErr.message));
  } catch (e: any) {
    console.warn('[Auto Queue URL Notice]', sanitizeLogMessage(e?.message || e));
  }
}

// Ubah entri leaderboard Sociabuzz menjadi item antrean (format sama dengan antrean lain).
function sociabuzzEntriesToQueueItems(
  entries: SociabuzzQueueEntry[],
  settings: Record<string, any> | null | undefined,
  status: 'WAITING' | 'QUEUED'
) {
  const vip = Number(settings?.vip_min_donation ?? 25000);
  const vvip = Number(settings?.vvip_min_donation ?? 50000);
  const nowIso = new Date().toISOString();
  return entries.map((e, i) => {
    const membership = e.amount > 0 && e.amount >= vvip ? 'VVIP' : e.amount > 0 && e.amount >= vip ? 'VIP' : 'REGULAR';
    const id = `sb-${e.game_id}`;
    return {
      id,
      player_id: id,
      position: i + 1,
      status,
      joined_at: nowIso,
      amount: e.amount,
      player: {
        id,
        name: e.name,
        game_id: e.game_id,
        membership,
        status,
        created_at: nowIso,
        updated_at: nowIso,
      },
    };
  });
}

// Gabungkan patch ke streamers.settings (baca -> gabung -> simpan).
async function mergeStreamerSettings(
  authUserId: string,
  patch: Record<string, unknown> | ((current: Record<string, any>) => Record<string, unknown>),
  userClient?: any
): Promise<{ ok: boolean; error?: string }> {
  try {
    const reader = userClient || supabaseAdmin;
    const { data: row, error: rowErr } = await reader
      .from('streamers')
      .select('display_name, overlay_title, settings')
      .eq('id', authUserId)
      .maybeSingle();
    if (rowErr || !row) {
      return { ok: false, error: `baca streamers: ${rowErr?.message || 'baris tidak ditemukan'}` };
    }
    const current: Record<string, any> =
      row.settings && typeof row.settings === 'object' ? { ...row.settings } : {};
    const patchObj = typeof patch === 'function' ? patch(current) : patch;
    const merged: Record<string, unknown> = { ...current, ...patchObj };

    let saved = false;
    let lastErr = '';
    if (userClient) {
      const { error } = await userClient.rpc('update_my_settings', {
        p_display_name: row.display_name,
        p_overlay_title: row.overlay_title,
        p_settings: merged,
      });
      if (!error) saved = true;
      else lastErr = error.message;
    }
    if (!saved) {
      const { error } = await supabaseAdmin
        .from('streamers')
        .update({ settings: merged, updated_at: new Date().toISOString() })
        .eq('id', authUserId);
      if (!error) saved = true;
      else lastErr = error.message;
    }
    return saved ? { ok: true } : { ok: false, error: lastErr };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e) };
  }
}

// Entri leaderboard Sociabuzz yang "dihapus" di dashboard disembunyikan dari overlay & dashboard.
// Disimpan sebagai { [id game]: total nominal saat disembunyikan }. Muncul lagi jika total berubah.
function applyHiddenQueueFilter(
  entries: SociabuzzQueueEntry[],
  settings: Record<string, any> | null | undefined
): SociabuzzQueueEntry[] {
  const hidden = settings?.hidden_queue_entries;
  if (!hidden || typeof hidden !== 'object') return entries;
  return entries.filter((e) => hidden[e.game_id] === undefined || Number(hidden[e.game_id]) !== e.amount);
}

// Buang catatan sembunyi untuk ID yang sudah tidak ada di leaderboard (mis. sudah "Selesai" di Sociabuzz).
function pruneHiddenQueueEntries(
  authUserId: string,
  settings: Record<string, any> | null | undefined,
  lbEntries: SociabuzzQueueEntry[],
  userClient?: any
): void {
  const hidden = settings?.hidden_queue_entries;
  if (!hidden || typeof hidden !== 'object') return;
  const present = new Set(lbEntries.map((e) => e.game_id));
  const next: Record<string, number> = {};
  let changed = false;
  for (const [gameId, amount] of Object.entries(hidden)) {
    if (present.has(gameId)) next[gameId] = Number(amount);
    else changed = true;
  }
  if (changed) void mergeStreamerSettings(authUserId, { hidden_queue_entries: next }, userClient);
}

// Urutan antrean Sociabuzz: VVIP dulu, lalu VIP, lalu reguler. Dalam tingkat yang sama, yang lebih dulu
// MENCAPAI tingkat itu didahulukan (waktunya disimpan di settings.queue_tier_since). Contoh: B donasi
// VIP lebih dulu daripada A yang baru naik ke VIP, maka B di atas A; VVIP selalu di atas semua VIP.
// Tingkat dihitung dari total nominal per ID (satu-satunya data nominal dari Sociabuzz).
type TierSinceRecord = { rank: number; since: number };

function orderSociabuzzEntries(
  entries: SociabuzzQueueEntry[],
  settings: Record<string, any> | null | undefined,
  nowMs: number = Date.now()
): { ordered: SociabuzzQueueEntry[]; changes: Record<string, TierSinceRecord>; stale: string[] } {
  const vip = Number(settings?.vip_min_donation ?? 25000);
  const vvip = Number(settings?.vvip_min_donation ?? 50000);
  const stored: Record<string, any> =
    settings?.queue_tier_since && typeof settings.queue_tier_since === 'object' ? settings.queue_tier_since : {};
  const rankOf = (amount: number) => (amount > 0 && amount >= vvip ? 0 : amount > 0 && amount >= vip ? 1 : 2);

  const changes: Record<string, TierSinceRecord> = {};
  const decorated = entries.map((e, idx) => {
    const rank = rankOf(e.amount);
    const rec = stored[e.game_id];
    let since = Number(rec?.since);
    if (!rec || Number(rec.rank) !== rank || !Number.isFinite(since) || since <= 0) {
      since = nowMs; // baru muncul atau baru naik/turun tingkat
      changes[e.game_id] = { rank, since: nowMs };
    }
    return { e, idx, since, rank };
  });
  decorated.sort((a, b) => a.rank - b.rank || a.since - b.since || a.idx - b.idx);

  const present = new Set(entries.map((e) => e.game_id));
  const stale = Object.keys(stored).filter((k) => !present.has(k));
  return { ordered: decorated.map((d) => d.e), changes, stale };
}

// Simpan waktu mencapai tingkat (dan buang ID yang sudah tidak ada di antrean).
function persistTierSince(
  authUserId: string,
  changes: Record<string, TierSinceRecord>,
  stale: string[],
  userClient?: any
): void {
  if (Object.keys(changes).length === 0 && stale.length === 0) return;
  void mergeStreamerSettings(
    authUserId,
    (cur) => {
      const existing: Record<string, TierSinceRecord> =
        cur.queue_tier_since && typeof cur.queue_tier_since === 'object' ? { ...cur.queue_tier_since } : {};
      for (const k of stale) delete existing[k];
      for (const [k, v] of Object.entries(changes)) {
        const prev = existing[k];
        existing[k] = prev && prev.rank === v.rank ? { rank: v.rank, since: Math.min(prev.since, v.since) } : v;
      }
      return { queue_tier_since: existing };
    },
    userClient
  );
}

// Sembunyikan satu entri leaderboard Sociabuzz (id item: "sb-<id game>").
async function hideSociabuzzQueueEntry(
  authUserId: string,
  entryId: string,
  userClient?: any
): Promise<{ ok: boolean; error?: string }> {
  const gameId = entryId.replace(/^sb-/, '');
  const { data: row, error } = await supabaseAdmin.from('streamers').select('settings').eq('id', authUserId).maybeSingle();
  if (error || !row) return { ok: false, error: error?.message || 'Pengaturan streamer tidak ditemukan' };

  const settings: Record<string, any> = row.settings && typeof row.settings === 'object' ? row.settings : {};
  const lbUrl = resolveQueueLeaderboardUrl(settings);
  const entries = lbUrl ? await getSociabuzzQueue(lbUrl) : null;
  if (!entries) return { ok: false, error: 'Antrean Sociabuzz tidak bisa dibaca saat ini' };

  const entry = entries.find((e) => e.game_id === gameId);
  if (!entry) return { ok: true }; // sudah tidak ada di Sociabuzz

  const hidden = { ...(settings.hidden_queue_entries && typeof settings.hidden_queue_entries === 'object' ? settings.hidden_queue_entries : {}) };
  hidden[gameId] = entry.amount;
  return mergeStreamerSettings(authUserId, { hidden_queue_entries: hidden }, userClient);
}

function getSupabaseClient(sessionToken?: string, supaAuthHeader?: string) {
  // Only forward actual Supabase JWT access tokens (starting with eyJ)
  const candidateJwt =
    (supaAuthHeader && supaAuthHeader.startsWith('eyJ') ? supaAuthHeader : undefined) ||
    (sessionToken && sessionToken.startsWith('eyJ') ? sessionToken : undefined);

  const authHeaders: Record<string, string> = {
    'Accept-Profile': 'queue_v2',
    'Content-Profile': 'queue_v2',
  };

  if (candidateJwt) {
    authHeaders['Authorization'] = `Bearer ${candidateJwt}`;
  } else if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    authHeaders['Authorization'] = `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`;
  }

  const clientKey = process.env.SUPABASE_SERVICE_ROLE_KEY || SUPABASE_KEY;

  return createClient(SUPABASE_URL, clientKey, {
    db: { schema: 'queue_v2' },
    auth: { persistSession: false },
    global: {
      headers: authHeaders,
    },
  });
}

// Editable settings whitelist for streamers (STRICTLY EXCLUDES streamer_token, webhook_key, webhook_secret)
const OVERLAY_SETTINGS_COLUMNS = new Set([
  'title',
  'theme',
  'font_size',
  'max_visible_players',
  'animation',
  'opacity',
  'card_size',
  'spacing',
  'sociabuzz_url',
  'sociabuzz_queue_url',
  'min_donation',
  'vip_min_donation',
  'vvip_min_donation',
  'max_queue_limit',
  'sound_alert',
  'allow_free_queue',
  'live_badge_text',
  'hide_playing_in_overlay',
  'panel_width',
  'show_id',
  'show_vip_badge',
  'show_live_badge',
  'border_radius',
  'enable_animation',
  'allow_promotion',
  'custom_colors',
  'animation_speed',
  'dashboard_ui_theme',
]);

// Protected credential columns that can NEVER be overwritten via general settings update
const PROTECTED_CREDENTIAL_COLUMNS = new Set([
  'streamer_token',
  'webhook_key',
  'webhook_secret',
  'id',
  'user_id',
  'created_at',
]);

// Middlewares
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Simple in-memory rate-limiter for join requests
const joinRateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = joinRateLimitMap.get(ip);
  if (!entry || entry.resetAt < now) {
    joinRateLimitMap.set(ip, { count: 1, resetAt: now + 60000 });
    return true;
  }
  if (entry.count >= 20) {
    return false;
  }
  entry.count++;
  return true;
}

// User Authentication Middleware (Strict Multi-Tenant Isolation)
export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  supabaseJwt?: string;
  supabaseClient?: SupabaseClient | any;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers['authorization'];
  let bearerToken = '';
  if (authHeader && authHeader.startsWith('Bearer ')) {
    bearerToken = authHeader.slice(7).trim();
  }
  const customSessionToken = (
    (req.headers['x-session-token'] as string) ||
    (req.query.session_token as string) ||
    ''
  ).trim();

  let user: UserProfile | null = null;
  let validatedJwt: string | undefined = undefined;

  // 1. Primary path: Check if Bearer token is a real Supabase Auth JWT (starts with eyJ...)
  if (bearerToken && bearerToken.startsWith('eyJ')) {
    try {
      const { data, error } = await supabaseServer.auth.getUser(bearerToken);
      if (!error && data?.user) {
        validatedJwt = bearerToken;
        user = db.getUserByAuthId(data.user.id);
        if (!user) {
          const syncResult = db.findOrCreateSupabaseUser({
            auth_user_id: data.user.id,
            email: data.user.email || '',
            name:
              data.user.user_metadata?.full_name ||
              data.user.user_metadata?.name ||
              data.user.email?.split('@')[0],
            avatar_url:
              data.user.user_metadata?.avatar_url || data.user.user_metadata?.picture,
          });
          user = syncResult.user;
        }
      } else if (error) {
        console.warn('[requireAuth] Bearer JWT validation failed:', error.message);
      }
    } catch (e) {
      console.warn('[requireAuth] Bearer JWT validation exception:', e);
    }
  }

  // 2. Secondary path: If not authenticated via Bearer JWT, check customSessionToken or bearerToken if it starts with sess_
  if (!user) {
    const candidateSessionToken = customSessionToken || (bearerToken.startsWith('sess_') ? bearerToken : '');
    if (candidateSessionToken) {
      user = db.getUserBySession(candidateSessionToken);
    }
  }

  const supaAuthHeader = ((req.headers['x-supabase-auth'] as string) || '').trim();
  if (supaAuthHeader.startsWith('eyJ')) {
    try {
      const { data, error } = await supabaseServer.auth.getUser(supaAuthHeader);
      if (!error && data?.user) {
        validatedJwt = supaAuthHeader;
        if (!user) {
          user = db.getUserByAuthId(data.user.id);
          if (!user) {
            const syncResult = db.findOrCreateSupabaseUser({
              auth_user_id: data.user.id,
              email: data.user.email || '',
              name:
                data.user.user_metadata?.full_name ||
                data.user.user_metadata?.name ||
                data.user.email?.split('@')[0],
              avatar_url:
                data.user.user_metadata?.avatar_url || data.user.user_metadata?.picture,
            });
            user = syncResult.user;
          }
        } else if (!user.auth_user_id) {
          user.auth_user_id = data.user.id;
        }
      }
    } catch (e) {
      console.warn('[requireAuth] Fallback JWT validation notice:', e);
    }
  }

  if (!user) {
    res.status(401).json({
      error:
        'Akses ditolak: Sesi login telah berakhir atau tidak valid. Silakan login kembali dengan akun Google/Email Anda.',
    });
    return;
  }

  req.user = user;
  req.supabaseJwt = validatedJwt;
  req.supabaseClient = getSupabaseClient(validatedJwt);
  next();
}

/* ==========================================================================
   AUTHENTICATION ROUTES (SUPABASE GOOGLE OAUTH & SESSIONS)
   ========================================================================== */

// 1. Supabase Session Sync (Cryptographically verifies Supabase user before creating session)
app.post('/api/auth/session', async (req, res) => {
  const authHeader = req.headers['authorization'];
  let accessToken = '';

  if (authHeader && authHeader.startsWith('Bearer ')) {
    accessToken = authHeader.slice(7).trim();
  } else if (req.body.access_token) {
    accessToken = String(req.body.access_token).trim();
  }

  let verifiedAuthUserId: string | null = null;
  let verifiedEmail: string | null = null;
  let verifiedName: string | undefined = undefined;
  let verifiedAvatarUrl: string | undefined = undefined;

  // Cryptographically verify the session token with Supabase Auth
  if (accessToken && accessToken.startsWith('eyJ')) {
    try {
      const { data, error } = await supabaseServer.auth.getUser(accessToken);
      if (error || !data?.user) {
        console.warn('[Auth Session] Supabase token verification failed:', error?.message);
        res.status(401).json({ error: 'Token autentikasi Supabase tidak valid atau telah kadaluarsa.' });
        return;
      }
      verifiedAuthUserId = data.user.id;
      verifiedEmail = data.user.email || null;
      verifiedName =
        data.user.user_metadata?.full_name ||
        data.user.user_metadata?.name ||
        verifiedEmail?.split('@')[0];
      verifiedAvatarUrl =
        data.user.user_metadata?.avatar_url || data.user.user_metadata?.picture;
    } catch (e) {
      console.error('[Auth Session] Exception validating token:', e);
      res.status(401).json({ error: 'Gagal memverifikasi sesi autentikasi dengan Supabase.' });
      return;
    }
  } else {
    // Missing or invalid bearer token format
    res.status(401).json({
      error: 'Akses ditolak: Token autentikasi Supabase (Bearer JWT) yang valid wajib disertakan.',
    });
    return;
  }

  if (!verifiedAuthUserId || !verifiedEmail) {
    res.status(400).json({ error: 'Data identitas pengguna Supabase tidak lengkap.' });
    return;
  }

  const result = db.findOrCreateSupabaseUser({
    auth_user_id: verifiedAuthUserId,
    email: verifiedEmail,
    name: req.body.name?.trim() || verifiedName,
    avatar_url: req.body.avatar_url || verifiedAvatarUrl,
  });

  res.json({
    success: true,
    user: result.user,
    sessionToken: result.token,
    isNew: result.isNew,
    settings: db.getSettings(result.user.id),
  });
});

// 3. Get current authenticated user profile & settings
app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  res.json({
    user,
    settings: db.getSettings(user.id),
  });
});

// 4. Logout
app.post('/api/auth/logout', (req, res) => {
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    db.destroySession(authHeader.slice(7).trim());
  }
  res.json({ success: true, message: 'Berhasil keluar.' });
});

/* ==========================================================================
   PLATFORM ADMIN & PROMOTION ROUTES
   ========================================================================== */

// Get Platform Analytics (Admin only)
app.get('/api/admin/platform/analytics', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.user?.role !== 'admin') {
    res.status(403).json({ error: 'Akses ditolak: Hanya Administrator Platform yang diizinkan.' });
    return;
  }
  res.json({
    analytics: db.getPlatformAnalytics(),
    users: db.getAllUsers().map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      created_at: u.created_at,
    })),
  });
});

// Get Platform Promotion
app.get('/api/admin/platform/promotion', requireAuth, (_req, res) => {
  res.json({ promotion: db.getPlatformPromotion() });
});

// Update Platform Promotion (Admin only)
app.post('/api/admin/platform/promotion', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.user?.role !== 'admin') {
    res.status(403).json({ error: 'Akses ditolak: Hanya Administrator Platform yang dapat mengubah promosi.' });
    return;
  }
  const updated = db.updatePlatformPromotion(req.body);
  realtimeHub.broadcastQueueChange('all', 'platform_promotion_updated');
  res.json({ success: true, promotion: updated });
});

// Public Platform Promotion endpoint
app.get('/api/public/platform/promotion', (_req, res) => {
  res.json({ promotion: db.getPlatformPromotion() });
});

/* ==========================================================================
   PUBLIC OVERLAY & REALTIME ROUTES
   ========================================================================== */

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// Realtime SSE stream (Supports OBS overlay token or authenticated streamer userId)
app.get('/api/realtime', (req, res) => {
  // Vercel serverless tidak cocok untuk koneksi SSE panjang dan data init-nya berasal dari memori lokal.
  // 204 menyuruh EventSource berhenti menyambung ulang; dashboard dan overlay memakai polling.
  if (process.env.VERCEL) {
    res.status(204).end();
    return;
  }
  const token = req.query.token as string | undefined;
  const sessionToken = (req.query.session_token as string) || (req.headers['authorization']?.replace('Bearer ', ''));
  const user = sessionToken ? db.getUserBySession(sessionToken) : null;
  const isAdmin = Boolean(user);
  const clientId = 'client-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);

  realtimeHub.addClient(clientId, res, token, user?.id, isAdmin);
});

// Helper to return ONLY public presentation properties for OBS Overlay
function sanitizePublicOverlaySettings(raw: Partial<OverlaySettings>, streamerName?: string) {
  const customColors =
    raw && typeof raw.custom_colors === 'object' && raw.custom_colors !== null
      ? raw.custom_colors
      : {};

  return {
    title: raw?.title || 'ANTRIAN SELANJUTNYA',
    theme: raw?.theme || 'obsidian',
    font_size: raw?.font_size || 'medium',
    max_visible_players: raw?.max_visible_players ?? 5,
    animation: raw?.animation || 'smooth',
    opacity: raw?.opacity ?? 96,
    card_size: raw?.card_size || 'normal',
    spacing: raw?.spacing ?? 8,
    sociabuzz_url: raw?.sociabuzz_url || 'https://sociabuzz.com',
    min_donation: raw?.min_donation ?? 10000,
    vip_min_donation: raw?.vip_min_donation ?? 25000,
    vvip_min_donation: raw?.vvip_min_donation ?? 50000,
    max_queue_limit: raw?.max_queue_limit ?? 50,
    sound_alert: raw?.sound_alert !== false,
    allow_free_queue: Boolean(raw?.allow_free_queue),
    live_badge_text: raw?.live_badge_text || 'LIVE',
    hide_playing_in_overlay: raw?.hide_playing_in_overlay ?? true,
    panel_width: raw?.panel_width ?? 440,
    show_id: raw?.show_id !== false,
    show_vip_badge: raw?.show_vip_badge !== false,
    show_live_badge: raw?.show_live_badge !== false,
    border_radius: raw?.border_radius ?? 22,
    enable_animation: raw?.enable_animation !== false,
    allow_promotion: raw?.allow_promotion ?? true,
    animation_speed: raw?.animation_speed || 'normal',
    dashboard_ui_theme: raw?.dashboard_ui_theme || 'neobrutalism',
    streamer_name: streamerName || raw?.streamer_name,
    custom_colors: {
      ...DEFAULT_OVERLAY_COLORS,
      ...customColors,
    },
  };
}

// Get public overlay configuration and active queue (User-Specific by Token)
app.get('/api/public/overlay/:token', async (req, res) => {
  const { token } = req.params;

  // Jalur utama: validasi token lewat hash di Supabase (queue_v2.get_public_overlay)
  try {
    const { data: pub, error: pubErr } = await supabaseAdmin.rpc('get_public_overlay', {
      p_token_hash: sha256Bytea(token),
    });
    if (pubErr) {
      console.warn('[Public Overlay RPC Notice]', sanitizeLogMessage(pubErr.message));
    } else if (pub) {
      const theme = (pub.overlay_theme && typeof pub.overlay_theme === 'object') ? pub.overlay_theme : {};
      const safeSettings = sanitizePublicOverlaySettings(
        { ...theme, title: pub.overlay_title || theme.title },
        pub.display_name
      );
      const nowIso = new Date().toISOString();
      const rpcItems = (Array.isArray(pub.players) ? pub.players : []).map((pl: any) => ({
        id: pl.id,
        player_id: pl.id,
        position: pl.queue_position ?? 1,
        status: pl.status,
        joined_at: nowIso,
        player: {
          id: pl.id,
          name: pl.player_name,
          game_id: pl.game_id || '-',
          membership: pl.source === 'DONATION' ? 'VIP' : 'REGULAR',
          status: pl.status,
          created_at: nowIso,
          updated_at: nowIso,
        },
      }));

      // Antrean dari leaderboard Sociabuzz (urutan Sociabuzz) lalu pemain manual dari database
      let queue: any[] = rpcItems;
      const lbUrl = resolveQueueLeaderboardUrl(theme);
      const lbEntries = lbUrl ? await getSociabuzzQueue(lbUrl, { fresh: req.query.fresh === '1' }) : null;
      if (lbEntries) {
        const sbIds = new Set(lbEntries.map((e) => e.game_id));
        const visible = applyHiddenQueueFilter(lbEntries, theme);
        const ordering = orderSociabuzzEntries(visible, theme);
        if (Object.keys(ordering.changes).length > 0 || ordering.stale.length > 0) {
          try {
            const { data: sec } = await supabaseAdmin
              .from('streamer_secrets')
              .select('streamer_id')
              .eq('obs_token_hash', sha256Bytea(token))
              .maybeSingle();
            if (sec?.streamer_id) persistTierSince(String(sec.streamer_id), ordering.changes, ordering.stale);
          } catch {
            /* urutan tetap konsisten dari data yang ada; simpan dicoba lagi di polling berikutnya */
          }
        }
        const sbItems = sociabuzzEntriesToQueueItems(ordering.ordered, theme, 'WAITING');
        const rest = rpcItems.filter((it: any) => !sbIds.has(String(it.player.game_id)));
        queue = [...sbItems, ...rest].map((it: any, i: number) => ({ ...it, position: i + 1 }));
      }
      const platformPromo = db.getPlatformPromotion();
      res.json({
        settings: safeSettings,
        sociabuzz_account_id: lbUrl ? extractQueueAccountId(lbUrl) : null,
        queue,
        promotion: safeSettings.allow_promotion && platformPromo.enabled ? platformPromo : null,
      });
      return;
    }
  } catch (e: any) {
    console.warn('[Public Overlay RPC Exception]', sanitizeLogMessage(e?.message || e));
  }

  let targetUserId: string | null = null;
  let streamerName: string | undefined = undefined;

  // 1. Resolve target user ID from token
  targetUserId = db.getUserIdByOverlayToken(token);

  if (!targetUserId && supabaseAdmin) {
    try {
      const { data: stRows } = await supabaseAdmin
        .from('streamers')
        .select('id, display_name, overlay_title, settings');

      if (stRows) {
        for (const row of stRows) {
          const s = row.settings as any;
          if (s && (s.streamer_token === token || s.webhook_key === token)) {
            targetUserId = row.id;
            break;
          }
        }
      }
    } catch (e) {
      console.warn('[Overlay Token Supabase Resolution Notice]', e);
    }
  }

  if (!targetUserId) {
    res.status(404).json({ error: 'Overlay tidak ditemukan atau link sudah dicabut/kadaluarsa.' });
    return;
  }

  // 2. Fetch settings and streamer name from Supabase (queue_v2.streamers) or local cache
  let supaSettings: Record<string, unknown> | null = null;
  if (supabaseAdmin) {
    try {
      let { data: stRow, error: stErr } = await supabaseAdmin
        .from('streamers')
        .select('id, display_name, overlay_title, settings')
        .eq('id', targetUserId)
        .maybeSingle();

      if (stRow) {
        const rawJson = (typeof stRow.settings === 'object' && stRow.settings !== null) ? (stRow.settings as Record<string, unknown>) : {};
        supaSettings = {
          ...rawJson,
          title: stRow.overlay_title || rawJson.title,
          streamer_name: stRow.display_name || rawJson.streamer_name,
        };
        if (stRow.display_name) {
          streamerName = stRow.display_name;
        }
      }
    } catch (e) {
      console.warn('[SSE Streamers Lookup Notice]', e);
    }
  }

  const localSettings = db.getSettings(targetUserId);
  const combinedSettings = {
    ...localSettings,
    ...(supaSettings || {}),
  };

  const safeSettings = sanitizePublicOverlaySettings(combinedSettings, streamerName || localSettings.streamer_name);

  // 3. Get queue from queue_entries
  let queueToReturn: unknown[] = [];
  if (supabaseAdmin) {
    try {
      const { data: activeQueue } = await supabaseAdmin
        .from('queue_entries')
        .select('id, streamer_id, player_name, game_id, note, source, status, queue_position, donation_amount, donation_currency, donation_message, created_at, updated_at')
        .eq('streamer_id', targetUserId)
        .in('status', ['QUEUED', 'PLAYING', 'WAITING'])
        .order('queue_position', { ascending: true });

      if (activeQueue && activeQueue.length > 0) {
        queueToReturn = activeQueue.map((qe: any) => ({
          id: qe.id,
          player_id: qe.id,
          position: qe.queue_position ?? 1,
          status: qe.status,
          joined_at: qe.created_at,
          player: {
            id: qe.id,
            name: qe.player_name,
            game_id: qe.game_id || '-',
            membership: qe.donation_amount && Number(qe.donation_amount) > 0 ? 'VIP' : 'REGULAR',
            status: qe.status,
            created_at: qe.created_at,
            updated_at: qe.updated_at,
          },
        }));
      }
    } catch (e) {
      console.warn('[Queue Entries Query Notice]', e);
    }
  }

  if (queueToReturn.length === 0) {
    queueToReturn = db.getActiveQueue(targetUserId);
  }

  const platformPromo = db.getPlatformPromotion();

  res.json({
    settings: safeSettings,
    queue: queueToReturn,
    promotion: safeSettings.allow_promotion && platformPromo.enabled ? platformPromo : null,
  });
});

// Viewer Join Queue (Routed to specific streamer by token)
app.post('/api/public/join', (req, res) => {
  const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';

  if (!checkRateLimit(clientIp)) {
    res.status(429).json({ error: 'Terlalu banyak permintaan. Silakan tunggu 1 menit.' });
    return;
  }

  const { name, game_id, donation_id, streamer_token } = req.body;

  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    res.status(400).json({ error: 'Nama player wajib diisi.' });
    return;
  }
  if (!game_id || typeof game_id !== 'string' || game_id.trim().length === 0) {
    res.status(400).json({ error: 'ID Game wajib diisi.' });
    return;
  }

  // Determine target streamer by token
  const targetToken = streamer_token;
  if (!targetToken) {
    res.status(400).json({ error: 'Token streamer diperlukan untuk bergabung ke antrian.' });
    return;
  }

  const targetUserId = db.getUserIdByOverlayToken(targetToken);
  if (!targetUserId) {
    res.status(404).json({ error: 'Streamer tidak ditemukan atau token overlay sudah tidak aktif.' });
    return;
  }

  // Sanitize
  const cleanName = name.replace(/[<>&"']/g, '').trim().slice(0, 30);
  const cleanGameId = game_id.replace(/[<>&"']/g, '').trim().slice(0, 30);
  const cleanDonationId = donation_id ? String(donation_id).replace(/[<>&"']/g, '').trim().slice(0, 40) : undefined;

  const result = db.addPlayerToQueue(targetUserId, {
    name: cleanName,
    game_id: cleanGameId,
    donation_id: cleanDonationId,
  });

  if (!result.success) {
    res.status(400).json({ error: result.message });
    return;
  }

  // Realtime update isolated to this streamer
  realtimeHub.broadcastQueueChange(targetUserId, 'viewer_join');

  res.json({
    success: true,
    message: result.message,
    queueItem: result.queueItem,
  });
});

// Check queue status by player ID or game ID
app.get('/api/public/status/:id', (req, res) => {
  const { id } = req.params;
  const streamerToken = req.query.token as string | undefined;
  if (!streamerToken) {
    res.status(400).json({ error: 'Token streamer diperlukan' });
    return;
  }

  const userId = db.getUserIdByOverlayToken(streamerToken);
  if (!userId) {
    res.status(404).json({ error: 'Streamer tidak ditemukan' });
    return;
  }

  const activeQueue = db.getActiveQueue(userId);
  const found = activeQueue.find(
    (q) => q.player_id === id || q.player.game_id.toLowerCase() === id.toLowerCase()
  );

  if (!found) {
    res.status(404).json({ error: 'Player tidak ditemukan dalam antrian aktif' });
    return;
  }

  res.json({ item: found });
});

/* ==========================================================================
   SOCIABUZZ WEBHOOK ENDPOINTS
   ========================================================================== */

// Dedicated streamer webhook path: /api/webhooks/sociabuzz/:streamerKey
// Or general: /api/webhooks/sociabuzz?key=...
async function handleSociabuzzWebhook(req: Request, res: Response): Promise<void> {
  const streamerKey = (
    req.params.streamerKey ||
    (req.query.key as string) ||
    (req.query.token as string) ||
    (req.headers['x-sociabuzz-token'] as string) ||
    (req.headers['x-streamer-key'] as string) ||
    ''
  ).trim();

  if (!streamerKey) {
    res.status(404).json({ error: 'Streamer tidak ditemukan atau Webhook key/token tidak valid.' });
    return;
  }

  const payload: Record<string, unknown> =
    req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const keyHash = sha256Bytea(streamerKey);

  // 1. Cari streamer lewat hash webhook key (queue_v2.streamer_secrets)
  let streamerId: string | null = null;
  try {
    const { data, error } = await supabaseAdmin
      .from('streamer_secrets')
      .select('streamer_id')
      .eq('webhook_key_hash', keyHash)
      .maybeSingle();
    if (error) console.warn('[Sociabuzz Webhook] lookup key:', sanitizeLogMessage(error.message));
    if (data?.streamer_id) streamerId = String(data.streamer_id);
  } catch (e: any) {
    console.warn('[Sociabuzz Webhook] lookup key exception:', sanitizeLogMessage(e?.message || e));
  }

  // Cadangan: ID streamer boleh dikirim di URL (/webhooks/sociabuzz/:streamerId/:streamerKey)
  if (!streamerId && isUUID(req.params.streamerId)) {
    streamerId = req.params.streamerId.trim();
  }

  if (!streamerId) {
    res.status(404).json({ error: 'Streamer tidak ditemukan atau Webhook key/token tidak valid.' });
    return;
  }

  // 2. Urai payload; catat payload asli (email disamarkan) untuk debugging
  const parsed = sociabuzzService.parsePayload(payload);
  try {
    const safe = JSON.parse(JSON.stringify(payload), (k, v) => (/e-?mail/i.test(k) ? '***' : v));
    console.log('[SOCIABUZZ_PAYLOAD]', JSON.stringify(safe));
  } catch {
    /* ignore */
  }

  await autoSetQueueLeaderboardUrl(streamerId, payload.id);

  console.log(
    '[SOCIABUZZ_PARSED]',
    JSON.stringify({ id: parsed.externalId, donor: parsed.donorName, amount: parsed.amount, gameId: parsed.gameId || null })
  );

  // 3. Aturan: ID game di kolom "Masuk antrean" kosong => TIDAK masuk antrean/overlay
  if (!parsed.gameId) {
    try {
      const safeBody = JSON.parse(JSON.stringify(payload), (k, v) => (/e-?mail/i.test(k) ? '***' : v));
      const { error: evErr } = await supabaseAdmin.from('webhook_events').upsert(
        {
          streamer_id: streamerId,
          provider: 'sociabuzz',
          external_event_id: parsed.externalId,
          status: 'PROCESSED',
          payload_snapshot: safeBody,
          processed_at: new Date().toISOString(),
        },
        { onConflict: 'streamer_id,provider,external_event_id', ignoreDuplicates: true }
      );
      if (evErr) console.warn('[Sociabuzz Webhook] catat event tanpa ID:', sanitizeLogMessage(evErr.message));
    } catch (e: any) {
      console.warn('[Sociabuzz Webhook] catat event tanpa ID exception:', sanitizeLogMessage(e?.message || e));
    }
    res.status(200).json({
      status: 'success',
      queueCreated: false,
      note: 'Donasi diterima tanpa ID game, tidak dimasukkan ke antrean.',
    });
    return;
  }

  // 4. Masukkan ke antrean lewat RPC (idempotent per external_event_id)
  const { data: result, error } = await supabaseAdmin.rpc('process_donation_webhook', {
    p_streamer_id: streamerId,
    p_provider: 'sociabuzz',
    p_external_event_id: parsed.externalId,
    p_webhook_key_hash: keyHash,
    p_player_name: parsed.donorName,
    p_game_id: parsed.gameId,
    p_donation_amount: parsed.amount,
    p_donation_currency: parsed.currency,
    p_donation_message: parsed.message,
    p_payload: payload,
  });

  if (error) {
    console.error('[Sociabuzz Webhook] process_donation_webhook error:', sanitizeLogMessage(error.message));
    res.status(500).json({ error: 'Gagal memproses donasi.' });
    return;
  }

  switch (result) {
    case 'processed':
      res.status(200).json({ status: 'success', queueCreated: true });
      return;
    case 'duplicate':
      res.status(200).json({ status: 'ignored_duplicate', queueCreated: false });
      return;
    case 'unauthorized':
      res.status(401).json({ error: 'Webhook key tidak valid.' });
      return;
    default:
      res.status(200).json({ status: 'failed', queueCreated: false });
  }
}

app.post('/api/webhooks/sociabuzz', handleSociabuzzWebhook);
app.post('/api/webhooks/sociabuzz/:streamerKey', handleSociabuzzWebhook);
app.post('/api/webhooks/sociabuzz/:streamerId/:streamerKey', handleSociabuzzWebhook);

/* ==========================================================================
   STREAMER PROTECTED DASHBOARD ROUTES (USER DATA ISOLATION)
   ========================================================================== */

// Full Dashboard data for logged in streamer (Supabase as primary source of truth)
app.get('/api/admin/dashboard', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const authUserId = req.user!.auth_user_id;
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);

  let supaSettings: Record<string, unknown> | null = null;
  let streamerName: string | undefined = undefined;

  try {
    const candidateIds = Array.from(new Set([authUserId, userId].filter(Boolean) as string[]));
    let streamerRow: {
      id?: string;
      display_name?: string;
      overlay_title?: string;
      settings?: Record<string, unknown>;
    } | null = null;

    for (const searchId of candidateIds) {
      try {
        const qv2Client = typeof client?.schema === 'function' ? client.schema('queue_v2') : client;
        const qv2Query = qv2Client
          .from('streamers')
          .select('id, display_name, overlay_title, settings');

        const { data, error } = isUUID(searchId)
          ? await qv2Query.eq('id', searchId).maybeSingle()
          : await qv2Query.eq('id', searchId).maybeSingle();

        if (data) {
          streamerRow = data;
          break;
        }

        if (error && (error.code === 'PGRST106' || error.message?.includes('Invalid schema'))) {
          const pubQuery = client
            .from('streamers')
            .select('id, display_name, overlay_title, settings');

          const { data: pubData } = isUUID(searchId)
            ? await pubQuery.eq('id', searchId).maybeSingle()
            : await pubQuery.eq('id', searchId).maybeSingle();

          if (pubData) {
            streamerRow = pubData;
            break;
          }
        }
      } catch (e: any) {
        console.warn('[Supabase Dashboard Streamers Query Notice]', sanitizeLogMessage(e?.message || e));
      }
    }

    if (streamerRow) {
      const sJson = (typeof streamerRow.settings === 'object' && streamerRow.settings !== null)
        ? (streamerRow.settings as Record<string, unknown>)
        : {};

      supaSettings = {
        ...sJson,
        title: streamerRow.overlay_title || sJson.title,
        streamer_name: streamerRow.display_name || sJson.streamer_name,
      };

      if (streamerRow.display_name) {
        streamerName = streamerRow.display_name;
      }
    }
  } catch (err) {
    console.warn('[Supabase Dashboard Fetch Notice]', err);
  }

  // Local settings as baseline / fallback
  const localSettings = db.getSettings(userId);
  const supaColors = (supaSettings && typeof supaSettings.custom_colors === 'object' && supaSettings.custom_colors !== null)
    ? (supaSettings.custom_colors as OverlayCustomColors)
    : (localSettings.custom_colors || {});

  const mergedSettings: OverlaySettings = {
    ...localSettings,
    ...(supaSettings || {}),
    title: (supaSettings?.title as string) || (supaSettings?.overlay_title as string) || localSettings.title || 'ANTRIAN BY1',
    streamer_name: streamerName || (supaSettings?.streamer_name as string) || localSettings.streamer_name || req.user?.name,
    min_donation: typeof supaSettings?.min_donation === 'number' ? supaSettings.min_donation : (Number(supaSettings?.min_donation) || localSettings.min_donation || 10000),
    sociabuzz_url: (supaSettings?.sociabuzz_url as string) || localSettings.sociabuzz_url || 'https://sociabuzz.com',
    animation_speed: (supaSettings?.animation_speed as 'slow' | 'normal' | 'fast') || localSettings.animation_speed || 'normal',
    dashboard_ui_theme: (supaSettings?.dashboard_ui_theme as 'neobrutalism' | 'dark') || localSettings.dashboard_ui_theme || 'neobrutalism',
    custom_colors: {
      ...DEFAULT_OVERLAY_COLORS,
      ...supaColors,
    },
  };

  // Kredensial awet: pastikan token overlay + webhook key tersimpan di Supabase
  let credentialSync: { ok: boolean; error?: string } | null = null;
  if (supaSettings && authUserId) {
    const supaTok = typeof supaSettings.streamer_token === 'string' ? supaSettings.streamer_token : '';
    const supaKey = typeof supaSettings.webhook_key === 'string' ? supaSettings.webhook_key : '';
    const useTok = supaTok || ((localSettings as any).streamer_token as string) || '';
    const useKey = supaKey || ((localSettings as any).webhook_key as string) || '';
    (mergedSettings as any).streamer_token = useTok;
    (mergedSettings as any).webhook_key = useKey;

    if ((!supaTok && useTok) || (!supaKey && useKey)) {
      credentialSync = await persistStreamerCredentials(
        authUserId,
        {
          streamer_token: supaTok ? undefined : useTok,
          webhook_key: supaKey ? undefined : useKey,
        },
        client
      );
      if (!credentialSync.ok) {
        console.warn('[Credential Sync Notice]', sanitizeLogMessage(credentialSync.error || ''));
      }
    }
  }

  // Sync Supabase settings to local cache
  if (supaSettings) {
    db.updateSettings(userId, mergedSettings);
  }

  // Antrean & donasi dari Supabase (queue_v2.queue_entries); cadangan: data lokal
  const snapshot = authUserId ? await fetchSupabaseQueueSnapshot(client, authUserId, mergedSettings) : null;

  res.json({
    user: req.user,
    settings: mergedSettings,
    queue: snapshot ? snapshot.queue : db.getActiveQueue(userId),
    donations: snapshot ? snapshot.donations : db.getDonations(userId),
    stats: snapshot ? snapshot.stats : db.getStats(userId),
    logs: db.getActivityLogs(userId, 20),
    webhook_events: (authUserId ? await fetchSupabaseWebhookEvents(supabaseAdmin, authUserId) : null) ?? db.getWebhookEvents(userId, 20),
    credential_sync: credentialSync,
  });
});

// Next Match (Current -> DONE, Next -> PLAYING)
app.post('/api/admin/queue/next', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);
  
  try {
    // 1. Find current PLAYING
    const { data: currentPlaying } = await client
      .from('queue_entries')
      .select('id')
      .eq('streamer_id', userId)
      .eq('status', 'PLAYING')
      .maybeSingle();

    // 2. Find next QUEUED
    const { data: nextQueued } = await client
      .from('queue_entries')
      .select('id')
      .eq('streamer_id', userId)
      .eq('status', 'QUEUED')
      .order('queue_position', { ascending: true })
      .maybeSingle();

    // 3. Perform RPC calls if available
    if (currentPlaying) {
      await client.rpc('set_player_status', { p_entry_id: currentPlaying.id, p_status: 'DONE' });
    }
    if (nextQueued) {
      await client.rpc('set_player_status', { p_entry_id: nextQueued.id, p_status: 'PLAYING' });
    }
  } catch (err) {
    console.warn('[Queue Next RPC Notice]', err);
  }

  db.nextMatch(userId);
  realtimeHub.broadcastQueueChange(userId, 'next_match');
  res.json({ success: true, queue: db.getActiveQueue(userId) });
});

// Set specific to PLAYING
app.post('/api/admin/queue/play', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const { queue_id } = req.body;
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);
  try {
    await client.rpc('set_player_status', { p_entry_id: queue_id, p_status: 'PLAYING' });
  } catch (err) {
    console.warn('[Queue Play RPC Notice]', err);
  }
  db.setPlaying(userId, queue_id);
  realtimeHub.broadcastQueueChange(userId, 'player_playing');
  res.json({ success: true, queue: db.getActiveQueue(userId) });
});

// Set specific to DONE
app.post('/api/admin/queue/done', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const { queue_id } = req.body;
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);
  if (typeof queue_id === 'string' && queue_id.startsWith('sb-') && req.user!.auth_user_id) {
    const hidden = await hideSociabuzzQueueEntry(req.user!.auth_user_id, queue_id, client);
    if (!hidden.ok) {
      res.status(500).json({ error: `Gagal memproses entri: ${hidden.error || 'unknown'}` });
      return;
    }
    res.json({ success: true, hidden: true, queue: db.getActiveQueue(userId) });
    return;
  }
  try {
    await client.rpc('set_player_status', { p_entry_id: queue_id, p_status: 'DONE' });
  } catch (err) {
    console.warn('[Queue Done RPC Notice]', err);
  }
  db.setDone(userId, queue_id);
  realtimeHub.broadcastQueueChange(userId, 'player_done');
  res.json({ success: true, queue: db.getActiveQueue(userId) });
});

// Skip player
app.post('/api/admin/queue/skip', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const { queue_id } = req.body;
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);
  if (typeof queue_id === 'string' && queue_id.startsWith('sb-') && req.user!.auth_user_id) {
    const hidden = await hideSociabuzzQueueEntry(req.user!.auth_user_id, queue_id, client);
    if (!hidden.ok) {
      res.status(500).json({ error: `Gagal memproses entri: ${hidden.error || 'unknown'}` });
      return;
    }
    res.json({ success: true, hidden: true, queue: db.getActiveQueue(userId) });
    return;
  }
  try {
    await client.rpc('set_player_status', { p_entry_id: queue_id, p_status: 'SKIPPED' });
  } catch (err) {
    console.warn('[Queue Skip RPC Notice]', err);
  }
  db.skipPlayer(userId, queue_id);
  realtimeHub.broadcastQueueChange(userId, 'player_skipped');
  res.json({ success: true, queue: db.getActiveQueue(userId) });
});

// Remove player
app.post('/api/admin/queue/remove', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const authUserId = req.user!.auth_user_id;
  const targetId = String(req.body.queue_id || req.body.id || req.body.player_id || '');
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);

  // Entri dari antrean Sociabuzz: disembunyikan dari overlay & dashboard
  if (targetId.startsWith('sb-')) {
    if (!authUserId) {
      res.status(400).json({ error: 'Akun Supabase tidak ditemukan untuk sesi ini.' });
      return;
    }
    const hidden = await hideSociabuzzQueueEntry(authUserId, targetId, client);
    if (!hidden.ok) {
      res.status(500).json({ error: `Gagal menyembunyikan entri: ${hidden.error || 'unknown'}` });
      return;
    }
    res.json({ success: true, hidden: true, queue: db.getActiveQueue(userId) });
    return;
  }

  const { error } = await client.rpc('delete_player', { p_entry_id: targetId });
  if (error) {
    console.warn('[Queue Remove RPC Notice]', sanitizeLogMessage(error.message));
    res.status(500).json({ error: `Gagal menghapus player: ${error.message}` });
    return;
  }
  db.removePlayer(userId, targetId);
  realtimeHub.broadcastQueueChange(userId, 'player_removed');
  res.json({ success: true, queue: db.getActiveQueue(userId) });
});

// Edit player
app.post('/api/admin/queue/edit', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const { player_id, name, game_id, note } = req.body;
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);
  try {
    await client.rpc('update_player', { p_entry_id: player_id, p_player_name: name, p_game_id: game_id, p_note: note });
  } catch (err) {
    console.warn('[Queue Edit RPC Notice]', err);
  }
  db.editPlayer(userId, player_id, { name, game_id });
  realtimeHub.broadcastQueueChange(userId, 'player_edited');
  res.json({ success: true, queue: db.getActiveQueue(userId) });
});

// Move position
app.post('/api/admin/queue/move', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const { queue_id, direction } = req.body;
  const success = db.movePosition(userId, queue_id, direction);
  if (success) {
    realtimeHub.broadcastQueueChange(userId, 'queue_reordered');
    res.json({ success: true, queue: db.getActiveQueue(userId) });
  } else {
    res.status(400).json({ error: 'Gagal memindahkan posisi' });
  }
});

// Manual add player
app.post('/api/admin/queue/manual-add', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const { name, game_id, note } = req.body;
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);
  try {
    await client.rpc('add_player', { p_player_name: name, p_game_id: game_id, p_note: note });
  } catch (err) {
    console.warn('[Queue Add RPC Notice]', err);
  }
  const result = db.addPlayerToQueue(userId, { name, game_id, membership: 'REGULAR' });
  realtimeHub.broadcastQueueChange(userId, 'player_manually_added');
  res.json({ success: true, queueItem: result.queueItem, queue: db.getActiveQueue(userId) });
});

// Update Settings (Uses RPC update_my_settings and queue_v2.streamers schema)
app.post('/api/admin/settings', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    // 1. Strict tenant isolation: use authenticated session identity only
    const userId = req.user?.id || 'usr_unknown';
    const authUserId = req.user?.auth_user_id;
    const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);

    const localExisting = db.getSettings(userId) || ({} as OverlaySettings);
    const body = typeof req.body === 'object' && req.body !== null ? req.body : {};

    // Extract display_name and overlay_title
    const displayName = typeof body.streamer_name === 'string' && body.streamer_name.trim()
      ? body.streamer_name.trim()
      : (req.user?.name || 'Streamer');

    const overlayTitle = typeof body.title === 'string' && body.title.trim()
      ? body.title.trim()
      : (typeof body.overlay_title === 'string' && body.overlay_title.trim()
        ? body.overlay_title.trim()
        : (localExisting.title || 'ANTRIAN BY1'));

    // 2. Prepare consistent JSONB structure for streamers.settings
    const minDonation = typeof body.min_donation !== 'undefined'
      ? Number(body.min_donation)
      : (localExisting.min_donation ?? 10000);

    const sociabuzzUrl = typeof body.sociabuzz_url === 'string' && body.sociabuzz_url.trim()
      ? body.sociabuzz_url.trim()
      : (localExisting.sociabuzz_url || 'https://sociabuzz.com');

    const safeLocalExisting: Record<string, unknown> = {
      ...(typeof localExisting === 'object' && localExisting !== null ? localExisting : {}),
    };
    for (const protectedKey of PROTECTED_CREDENTIAL_COLUMNS) {
      delete safeLocalExisting[protectedKey];
    }
    delete safeLocalExisting.updated_at;

    const settingsJson: Record<string, unknown> = {
      ...safeLocalExisting,
      title: overlayTitle,
      min_donation: minDonation,
      sociabuzz_url: sociabuzzUrl,
    };

    // Whitelist and map allowed overlay settings from request body
    for (const [key, value] of Object.entries(body)) {
      if (PROTECTED_CREDENTIAL_COLUMNS.has(key)) {
        continue;
      }
      if (OVERLAY_SETTINGS_COLUMNS.has(key)) {
        if (key === 'title') {
          settingsJson.title = overlayTitle;
        } else if (key === 'min_donation') {
          settingsJson.min_donation = minDonation;
        } else if (key === 'sociabuzz_url') {
          settingsJson.sociabuzz_url = sociabuzzUrl;
        } else if (key === 'sociabuzz_queue_url') {
          const v = typeof value === 'string' ? value.trim() : '';
          if (v === '' || isAllowedQueueUrl(v)) settingsJson.sociabuzz_queue_url = v;
        } else if (key === 'custom_colors') {
          if (typeof value === 'object' && value !== null) {
            settingsJson.custom_colors = value;
          }
        } else if (key === 'animation_speed') {
          settingsJson.animation_speed = String(value);
        } else if (key === 'dashboard_ui_theme') {
          settingsJson.dashboard_ui_theme = String(value);
        } else {
          settingsJson[key] = value;
        }
      }
    }

    // update_my_settings mengganti seluruh settings: pertahankan kredensial yang sudah tersimpan
    try {
      const credSource = client || supabaseAdmin;
      const { data: credRow } = await credSource
        .from('streamers')
        .select('settings')
        .eq('id', authUserId || userId)
        .maybeSingle();
      const stored: Record<string, unknown> =
        credRow?.settings && typeof credRow.settings === 'object' ? credRow.settings : {};
      for (const k of ['streamer_token', 'webhook_key']) {
        if (typeof stored[k] === 'string' && stored[k]) settingsJson[k] = stored[k];
      }
      if (settingsJson.sociabuzz_queue_url === undefined && typeof stored.sociabuzz_queue_url === 'string') {
        settingsJson.sociabuzz_queue_url = stored.sociabuzz_queue_url;
      }
      if (stored.hidden_queue_entries && typeof stored.hidden_queue_entries === 'object') {
        settingsJson.hidden_queue_entries = stored.hidden_queue_entries;
      }
      if (stored.queue_tier_since && typeof stored.queue_tier_since === 'object') {
        settingsJson.queue_tier_since = stored.queue_tier_since;
      }
    } catch (e: any) {
      console.warn('[Settings Keep Credentials Notice]', sanitizeLogMessage(e?.message || e));
    }

    // 3. Call RPC queue_v2.update_my_settings(p_display_name, p_overlay_title, p_settings)
    let rpcSuccess = false;
    let rpcError: string | null = null;
    const supabaseHost = getSupabaseHost();

    try {
      const qv2Client = typeof client?.schema === 'function' ? client.schema('queue_v2') : client;
      const { data: rpcData, error: rpcErr } = await qv2Client.rpc('update_my_settings', {
        p_display_name: displayName,
        p_overlay_title: overlayTitle,
        p_settings: settingsJson,
      });

      if (!rpcErr) {
        rpcSuccess = true;
      } else {
        if (rpcErr.code === 'PGRST106' || rpcErr.message?.includes('Invalid schema') || rpcErr.code === 'PGRST202') {
          const { error: pubErr } = await client.rpc('update_my_settings', {
            p_display_name: displayName,
            p_overlay_title: overlayTitle,
            p_settings: settingsJson,
          });
          if (!pubErr) {
            rpcSuccess = true;
          } else {
            rpcError = pubErr.message;
          }
        } else {
          rpcError = rpcErr.message;
        }
      }
    } catch (err: any) {
      rpcError = err?.message || 'RPC invocation failed';
    }

    // Fallback: direct update on streamers table if RPC is not deployed
    if (!rpcSuccess && client) {
      const streamerTargetIds = Array.from(new Set([authUserId, userId].filter(Boolean) as string[]));
      for (const targetId of streamerTargetIds) {
        try {
          const qv2Client = typeof client.schema === 'function' ? client.schema('queue_v2') : client;
          const query = qv2Client.from('streamers').update({
            display_name: displayName,
            overlay_title: overlayTitle,
            settings: settingsJson,
            updated_at: new Date().toISOString(),
          });

          const { data: stUpd, error: stErr } = isUUID(targetId)
            ? await query.eq('id', targetId).select('id')
            : await query.eq('id', targetId).select('id');

          if (!stErr && stUpd && stUpd.length > 0) {
            rpcSuccess = true;
            rpcError = null;
            break;
          }

          if (stErr && (stErr.code === 'PGRST106' || stErr.message?.includes('Invalid schema'))) {
            const pubQuery = client.from('streamers').update({
              display_name: displayName,
              overlay_title: overlayTitle,
              settings: settingsJson,
              updated_at: new Date().toISOString(),
            });
            const { data: pubUpd, error: pubErr } = isUUID(targetId)
              ? await pubQuery.eq('id', targetId).select('id')
              : await pubQuery.eq('id', targetId).select('id');

            if (!pubErr && pubUpd && pubUpd.length > 0) {
              rpcSuccess = true;
              rpcError = null;
              break;
            }
          }
        } catch (e: any) {
          console.warn('[Direct streamers update notice]', sanitizeLogMessage(e?.message || e));
        }
      }
    }

    // Jika Supabase gagal menyimpan, JANGAN pura-pura sukses (di Vercel cache lokal /tmp hilang saat cold start)
    if (!rpcSuccess) {
      const noJwt = !req.supabaseJwt;
      const detail = rpcError ? sanitizeLogMessage(rpcError) : 'tidak ada baris streamer yang cocok';
      console.error('[API /api/admin/settings] Gagal simpan ke Supabase:', detail, { noJwt, authUserId });
      res.status(noJwt ? 401 : 502).json({
        success: false,
        supabase_persisted: false,
        error: noJwt
          ? 'Sesi login Supabase tidak ditemukan/kadaluarsa. Logout lalu login ulang, kemudian simpan lagi.'
          : `Pengaturan gagal disimpan ke database: ${detail}`,
        details: detail,
      });
      return;
    }

    // 4. Update local persistence cache & broadcast update
    const updatedSettings = db.updateSettings(userId, {
      ...settingsJson,
      title: overlayTitle,
      streamer_name: displayName,
      min_donation: minDonation,
      sociabuzz_url: sociabuzzUrl,
    });

    try {
      realtimeHub.broadcastQueueChange(userId, 'settings_updated');
    } catch (e: any) {
      console.warn('[broadcastQueueChange notice]', sanitizeLogMessage(e?.message || e));
    }

    const activeCustomColors = (settingsJson.custom_colors as OverlayCustomColors) || updatedSettings.custom_colors || DEFAULT_OVERLAY_COLORS;

    const returnedSettings: OverlaySettings = {
      ...updatedSettings,
      ...settingsJson,
      id: 'set_' + userId,
      user_id: userId,
      streamer_name: displayName,
      title: overlayTitle,
      min_donation: minDonation,
      sociabuzz_url: sociabuzzUrl,
      custom_colors: activeCustomColors,
      animation_speed: (settingsJson.animation_speed as any) || updatedSettings.animation_speed || 'normal',
      dashboard_ui_theme: (settingsJson.dashboard_ui_theme as any) || updatedSettings.dashboard_ui_theme || 'neobrutalism',
    };

    const auditInfo = {
      streamer_id: userId,
      authUserId: authUserId || null,
      operation: 'queue_v2.update_my_settings',
      rpcSuccess,
      rpcError: rpcError ? sanitizeLogMessage(rpcError) : null,
      supabaseHost,
    };

    res.json({
      success: true,
      supabase_persisted: rpcSuccess,
      settings: returnedSettings,
      audit: auditInfo,
    });
  } catch (outerErr: any) {
    const safeError = sanitizeLogMessage(outerErr?.message || 'Internal server error');
    console.error('[API /api/admin/settings Fatal]', safeError);
    res.status(500).json({
      success: false,
      error: 'Server HTTP error 500 saat menyimpan pengaturan.',
      details: safeError,
    });
  }
});

// Regenerate Token
app.post('/api/admin/settings/regenerate-token', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const authUserId = req.user!.auth_user_id;
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);

  if (!authUserId) {
    res.status(400).json({ error: 'Akun Supabase tidak ditemukan untuk sesi ini.' });
    return;
  }

  const newToken = db.regenerateStreamerToken(userId);
  const persisted = await persistStreamerCredentials(authUserId, { streamer_token: newToken }, client);
  if (!persisted.ok) {
    console.error('[Regenerate Token] Gagal simpan ke Supabase:', sanitizeLogMessage(persisted.error || ''));
    res.status(502).json({ error: `Gagal menyimpan token ke database: ${persisted.error || 'unknown'}` });
    return;
  }

  realtimeHub.broadcastQueueChange(userId, 'token_regenerated');
  res.json({ success: true, token: newToken });
});

// Get Webhook logs & Diagnostic payloads
app.get('/api/admin/webhooks/logs', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  res.json({
    events: db.getWebhookEvents(userId, 50),
    settings: db.getSettings(userId),
  });
});

// Simulate Sociabuzz Donation / Webhook Notification
app.post('/api/admin/simulate-donation', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const { donor_name, amount, message, game_id } = req.body;
  const testId = 'SB-TEST-' + Math.floor(100000 + Math.random() * 900000);

  const payload: Record<string, unknown> = {
    id: testId,
    donor_name: donor_name || 'Budi Gaming',
    amount: amount || 25000,
    message: message || (game_id ? `Mabar bang ID: ${game_id}` : 'Semangat streamernya!'),
    created_at: new Date().toISOString(),
  };

  if (game_id) {
    payload.game_id = game_id;
    payload.queue_input = game_id;
  }

  const result = sociabuzzService.processWebhook(
    userId,
    payload,
    JSON.stringify(payload),
    { 'x-simulated': 'true', 'user-agent': 'AI-Studio-SociabuzzSimulator/1.0' }
  );

  realtimeHub.broadcastQueueChange(userId, 'simulated_donation');
  res.json(result);
});

/* ==========================================================================
   VITE DEV SERVER / STATIC ASSETS
   ========================================================================== */
async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    // Import vite hanya saat dev lokal (di Vercel rollup native binary tidak tersedia)
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  // Only start standalone HTTP server if not running inside a Vercel serverless environment
  if (process.env.VERCEL !== '1') {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`🚀 Multi-User Streamer Queue & OBS Overlay Server running at http://localhost:${PORT}`);
    });
  }
}

if (process.env.VERCEL !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
  });
}

export { app };
export default app;
