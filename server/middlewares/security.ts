import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * Perlindungan backend untuk model "login di front-end".
 *
 * Login pengguna terjadi di Next.js (cookie sesi), sehingga backend tidak bisa
 * memverifikasi pengguna. Sebagai gantinya, backend hanya menerima panggilan
 * dari server Next.js yang menyertakan kunci rahasia di header `X-API-Key`.
 * Kunci TIDAK boleh dikirim dari browser / berawalan NEXT_PUBLIC_.
 */

export const API_KEY_HEADER = 'x-api-key';
export const MIN_API_KEY_LENGTH = 24;

// Bandingkan hash agar panjang sama dan waktu konstan (anti timing attack).
function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function hasValidApiKey(req: Request, expected: string | undefined): boolean {
  if (!expected) return true; // perlindungan tidak diaktifkan
  const provided = req.header(API_KEY_HEADER);
  return typeof provided === 'string' && provided.length > 0 && safeEqual(provided, expected);
}

export function requireApiKey(expected: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (hasValidApiKey(req, expected)) return next();
    return res.status(401).json({
      status: 'fail',
      message: 'Akses ditolak: API key tidak valid atau tidak ada',
    });
  };
}

/** Pembatas laju sederhana in-memory (per IP, jendela 1 menit). */
export function rateLimit(maxPerMinute: number, label = 'permintaan') {
  const hits = new Map<string, { count: number; resetAt: number }>();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }, 60_000).unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = req.ip || 'unknown';
    const cur = hits.get(key);
    if (!cur || cur.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + 60_000 });
      return next();
    }
    cur.count += 1;
    if (cur.count > maxPerMinute) {
      res.setHeader('Retry-After', String(Math.ceil((cur.resetAt - now) / 1000)));
      return res.status(429).json({
        status: 'fail',
        message: `Terlalu banyak ${label}. Coba lagi sebentar lagi.`,
      });
    }
    return next();
  };
}
