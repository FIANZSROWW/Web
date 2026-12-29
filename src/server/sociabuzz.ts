import crypto from 'node:crypto';
import { supabaseAdmin } from './supabase';
import type { Donation } from '../types/queue';

export interface SociabuzzWebhookPayload {
  [key: string]: unknown;
}

export class SociabuzzService {
  public verifySignature(
    rawBody: string,
    secret: string,
    signatureHeader?: string
  ): boolean {
    if (!signatureHeader || !secret) {
      return true;
    }

    try {
      const hmac = crypto.createHmac('sha256', secret);
      const digest = hmac.update(rawBody).digest('hex');
      return crypto.timingSafeEqual(
        Buffer.from(digest, 'utf-8'),
        Buffer.from(signatureHeader, 'utf-8')
      );
    } catch (e) {
      console.error('[SociabuzzService] Failed to verify signature:', e);
      return false;
    }
  }


  /**
   * Ambil ID game dari kolom "Masuk antrean" di halaman donasi Sociabuzz.
   * Nama field di payload Sociabuzz belum pasti, jadi dicari di beberapa
   * kemungkinan nama (termasuk di dalam object bersarang).
   * Kosong / tidak ada => donasi tetap dicatat tapi TIDAK masuk antrean.
   */
  public extractQueueGameId(payload: Record<string, unknown>): string {
    const KEY_RE =
      /(queue|antre|antri|game[_\-\s]?id|id[_\-\s]?game|player[_\-\s]?id|custom|extra|additional|field)/i;
    const SKIP_RE = /^(id|donation_id|transaction_id|external_id|order_id|invoice_number|amount|nominal|message|pesan|name|donor|donor_name|email)$/i;

    const walk = (obj: unknown, depth = 0): string => {
      if (!obj || typeof obj !== 'object' || depth > 3) return '';
      for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
        if (SKIP_RE.test(k)) continue;
        if (typeof v === 'string' || typeof v === 'number') {
          if (KEY_RE.test(k)) {
            const val = String(v).trim();
            if (val) return val;
          }
        } else if (v && typeof v === 'object') {
          const found = walk(v, depth + 1);
          if (found) return found;
        }
      }
      return '';
    };

    return walk(payload);
  }

  /**
   * Urai payload Sociabuzz menjadi field yang dipakai backend.
   * gameId kosong => donasi TIDAK dimasukkan ke antrean.
   */
  public parsePayload(payload: Record<string, unknown>): {
    externalId: string;
    donorName: string;
    amount: number;
    message: string;
    currency: string;
    gameId: string;
  } {
    const baseId = String(
      payload.id ||
        payload.donation_id ||
        payload.transaction_id ||
        payload.external_id ||
        payload.order_id ||
        payload.invoice_number ||
        `SB-${Date.now()}`
    ).trim();

    const donorName = String(
      payload.supporter ||
        payload.donor_name ||
        payload.donor ||
        payload.name ||
        payload.supporter_name ||
        payload.from ||
        payload.nama ||
        'Anonim'
    )
      .trim()
      .slice(0, 80) || 'Anonim';

    const rawAmount =
      payload.amount ??
      payload.nominal ??
      payload.gross_amount ??
      payload.total ??
      payload.donation_amount ??
      0;
    const amount =
      typeof rawAmount === 'string'
        ? parseFloat(rawAmount.replace(/[^0-9.]/g, '')) || 0
        : Number(rawAmount) || 0;

    const message = String(
      payload.message ?? payload.pesan ?? payload.note ?? payload.comment ?? ''
    ).trim();

    const currency = String(payload.currency || 'IDR').trim() || 'IDR';
    const gameId = this.extractQueueGameId(payload).slice(0, 100);

    // Catatan: field `id` dari Sociabuzz adalah ID akun kreator (sama di setiap donasi),
    // jadi ID kejadian dibuat unik dari id + waktu + nominal + donatur + pesan.
    // Retry dari Sociabuzz membawa data yang sama, sehingga tetap dianggap duplikat.
    const stamp = String(payload.created_at || payload.date || payload.timestamp || '').trim();
    const externalId = stamp
      ? `${baseId}-${crypto
          .createHash('sha1')
          .update([baseId, stamp, amount, donorName, message].join('|'))
          .digest('hex')
          .slice(0, 16)}`
      : baseId;

    return { externalId, donorName, amount, message, currency, gameId };
  }

  public async processWebhook(
    userId: string,
    payload: Record<string, unknown>,
    rawPayloadString: string = JSON.stringify(payload),
    headers: Record<string, unknown> = {}
  ): Promise<{
    success: boolean;
    duplicate?: boolean;
    donation?: Donation;
    queueCreated?: boolean;
    error?: string;
  }> {
    // DEBUG: catat payload asli dari Sociabuzz (email disamarkan) agar nama field "Masuk antrean" bisa dilihat di Vercel Logs
    try {
      const safe = JSON.parse(JSON.stringify(payload), (k, v) =>
        /e-?mail/i.test(k) ? '***' : v
      );
      console.log('[SOCIABUZZ_PAYLOAD]', JSON.stringify(safe));
    } catch {
      /* ignore */
    }

    // 1. Extract Transaction identifier
    const externalId = String(
      payload.id ||
        payload.donation_id ||
        payload.transaction_id ||
        payload.external_id ||
        payload.order_id ||
        payload.invoice_number ||
        `SB-${Date.now()}`
    );

    // 2. Extract Donor Name
    const donorName = String(
      payload.donor_name ||
        payload.donor ||
        payload.name ||
        payload.supporter_name ||
        payload.from ||
        payload.nama ||
        'Anonim'
    ).trim();

    // 3. Extract Amount
    const rawAmount =
      payload.amount ??
      payload.nominal ??
      payload.gross_amount ??
      payload.total ??
      payload.donation_amount ??
      0;
    const amount =
      typeof rawAmount === 'string'
        ? parseFloat(rawAmount.replace(/[^0-9.]/g, '')) || 0
        : Number(rawAmount) || 0;

    // 4. Extract Message
    const message = String(
      payload.message ??
        payload.pesan ??
        payload.note ??
        payload.comment ??
        ''
    ).trim();

    // 5. Call RPC process_donation_webhook if available in Supabase
    try {
      const { data, error } = await supabaseAdmin.rpc('process_donation_webhook', {
        p_user_id: userId,
        p_provider: 'sociabuzz',
        p_external_id: externalId,
        p_donor_name: donorName,
        p_amount: amount,
        p_message: message,
        p_payload: payload
      });

      if (!error && data) {
        return {
          success: true,
          donation: data.donation,
          queueCreated: data.queueCreated,
        };
      }
      if (error) {
        console.warn(`[SociabuzzService] RPC notice: ${error.message}. Using fallback donation handler.`);
      }
    } catch (err: unknown) {
      console.warn('[SociabuzzService] RPC call exception, using fallback handler:', err);
    }

    // Fallback using local db
    const { db } = await import('./db.ts');
    const result = db.addDonation(userId, {
      external_donation_id: externalId,
      donor_name: donorName,
      amount,
      message,
    });

    // Simpan log event webhook (tampil di dashboard > Sociabuzz Webhook)
    try {
      const safeBody = JSON.parse(JSON.stringify(payload), (k, v) =>
        /e-?mail/i.test(k) ? '***' : v
      );
      db.saveWebhookEvent(userId, {
        provider: 'sociabuzz',
        external_event_id: externalId,
        payload: {
          body: safeBody,
          extracted: { donor_name: donorName, amount, message },
        },
      });
    } catch (e) {
      console.warn('[SociabuzzService] Gagal menyimpan webhook event:', e);
    }

    // Antrean otomatis: hanya jika donatur mengisi ID di kolom "Masuk antrean".
    let queueCreated = false;
    const queueGameId = this.extractQueueGameId(payload);
    if (result.success && result.donation && queueGameId) {
      const joined = db.addPlayerToQueue(userId, {
        name: donorName,
        game_id: queueGameId,
        donation_id: result.donation.id,
      });
      queueCreated = joined.success;
      if (!joined.success) {
        console.warn(`[SociabuzzService] Gagal masuk antrean: ${joined.message}`);
      }
    }

    return {
      success: result.success,
      duplicate: result.duplicate,
      donation: result.donation,
      queueCreated,
    };
  }
}

export const sociabuzzService = new SociabuzzService();
