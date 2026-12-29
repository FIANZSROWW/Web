/**
 * Mengambil antrean dari halaman leaderboard antrean Sociabuzz (Tribe), contoh:
 * https://sociabuzz.com/pro/tribe/queueleaderboard/<id>
 *
 * Halaman ini tidak punya API resmi: datanya ada di tabel HTML (server-rendered).
 * Tiap baris: "<ID game> (<Nama>)" dan total nominal. Urutan baris = urutan antrean Sociabuzz.
 */

export interface SociabuzzQueueEntry {
  game_id: string;
  name: string;
  amount: number;
}

const CACHE_TTL_MS = 2000; // cache normal
const FRESH_TTL_MS = 800; // permintaan ?fresh=1 (dipicu notifikasi push Sociabuzz)
const FETCH_TIMEOUT_MS = 6000;

const cache = new Map<string, { at: number; entries: SociabuzzQueueEntry[] | null }>();
const inflight = new Map<string, Promise<SociabuzzQueueEntry[] | null>>();

function decodeEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)));
}

function stripTags(input: string): string {
  return decodeEntities(input.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

// Hanya izinkan https ke domain sociabuzz.com (mencegah server dipakai mengakses alamat lain).
export function isAllowedQueueUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (
      u.protocol === 'https:' &&
      (u.hostname === 'sociabuzz.com' || u.hostname.endsWith('.sociabuzz.com'))
    );
  } catch {
    return false;
  }
}

function extractRows(html: string): SociabuzzQueueEntry[] {
  const rows = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  const entries: SociabuzzQueueEntry[] = [];

  for (const row of rows) {
    const labelMatch = row.match(
      /<strong[^>]*class=["'][^"']*\btext-limit(?![-\w])[^"']*["'][^>]*>([\s\S]*?)<\/strong>/i
    );
    if (!labelMatch) continue;
    const label = stripTags(labelMatch[1]);
    if (!label) continue;

    const amountMatch = row.match(
      /<strong[^>]*class=["'][^"']*\btext-limit-r\b[^"']*["'][^>]*>([\s\S]*?)<\/strong>/i
    );
    const amount = amountMatch ? Number(stripTags(amountMatch[1]).replace(/[^0-9]/g, '')) || 0 : 0;

    // Format "56205559 (PLEEKZ)": nama = isi tanda kurung TERAKHIR, ID game = semua teks sebelumnya
    // (tetap terbaca walau penonton menulis tambahan, mis. "11 bang (Fianzsrow)").
    const m = label.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
    const game_id = ((m ? m[1].trim() : label) || label).slice(0, 100);
    const name = (m ? m[2].trim() : label).slice(0, 80) || game_id;

    entries.push({ game_id, name, amount });
  }
  return entries;
}

/** Parser untuk HTML tabel antrean (isi `datas`). null jika bukan tabel leaderboard. */
export function parseSociabuzzQueueHtml(html: string): SociabuzzQueueEntry[] | null {
  // Halaman kerangka (tanpa tabel) hanya punya CSS .text-limit, jadi penanda tabelnya `show_donate`.
  if (!/show_donate/i.test(html)) return null;
  return extractRows(html);
}

/**
 * Respons endpoint data Sociabuzz berupa teks JSON: {"token":"...","datas":"<html tabel>"}.
 * Dikembalikan null jika bentuknya tidak dikenali (mis. halaman login).
 */
export function parseLeaderboardResponse(text: string): SociabuzzQueueEntry[] | null {
  const tryJson = (raw: string): any => {
    try {
      return JSON.parse(raw);
    } catch {
      return undefined;
    }
  };

  let parsed = tryJson(text);
  if (typeof parsed === 'string') parsed = tryJson(parsed); // JSON yang di-encode dua kali
  if (parsed && typeof parsed === 'object' && typeof parsed.datas === 'string') {
    return extractRows(parsed.datas); // antrean kosong => []
  }
  return parseSociabuzzQueueHtml(text);
}

// Halaman leaderboard memuat datanya lewat endpoint ini (ID akun diambil dari URL leaderboard).
function buildDataUrl(pageUrl: string): string | null {
  const m = pageUrl.match(/queueleaderboard\/(\d{4,20})/i);
  if (!m) return null;
  const u = new URL(pageUrl);
  return `${u.protocol}//${u.host}/pro/tribe/tribe_profile/get_detail_queue_leaderboard/${m[1]}`;
}

async function fetchOnce(pageUrl: string): Promise<SociabuzzQueueEntry[] | null> {
  const dataUrl = buildDataUrl(pageUrl) || pageUrl;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(dataUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; OverlayLive/1.0)',
        Accept: 'application/json, text/html, */*',
        'X-Requested-With': 'XMLHttpRequest',
        Referer: pageUrl,
      },
    });
    if (!res.ok) {
      console.warn(`[SociabuzzQueue] HTTP ${res.status} dari ${dataUrl === pageUrl ? 'halaman' : 'endpoint data'} leaderboard`);
      return null;
    }
    const entries = parseLeaderboardResponse(await res.text());
    if (entries === null) {
      console.warn('[SociabuzzQueue] Respons bukan data leaderboard (mungkin butuh login atau format berubah)');
    }
    return entries;
  } catch (e: any) {
    console.warn('[SociabuzzQueue] Gagal mengambil leaderboard:', e?.name === 'AbortError' ? 'timeout' : e?.message || e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Ambil antrean Sociabuzz dengan cache 2 detik. null = gagal / bukan halaman leaderboard. */
export async function getSociabuzzQueue(
  url: string,
  opts?: { fresh?: boolean }
): Promise<SociabuzzQueueEntry[] | null> {
  if (!url || !isAllowedQueueUrl(url)) return null;

  const ttl = opts?.fresh ? FRESH_TTL_MS : CACHE_TTL_MS;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttl) return hit.entries;

  const pending = inflight.get(url);
  if (pending) return pending;

  const p = fetchOnce(url)
    .then((entries) => {
      cache.set(url, { at: Date.now(), entries });
      return entries;
    })
    .finally(() => inflight.delete(url));
  inflight.set(url, p);
  return p;
}

/** ID akun Sociabuzz dari link leaderboard (angka setelah "queueleaderboard/"). */
export function extractQueueAccountId(url: string): string | null {
  const m = (url || '').match(/queueleaderboard\/(\d{4,20})/i);
  return m ? m[1] : null;
}
