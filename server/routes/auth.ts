import type { Express } from 'express';
import Joi from 'joi';
import { getAuthClient, getSupabase } from '../config/supabase.js';
import { requireAuth, toPublicUser } from '../middlewares/authMiddleware.js';

const loginSchema = Joi.object({
  email: Joi.string().trim().email({ tlds: { allow: false } }).max(254).required().messages({
    'string.email': 'Format email tidak valid',
    'string.empty': 'Email wajib diisi',
    'any.required': 'Email wajib diisi',
  }),
  password: Joi.string().min(1).max(200).required().messages({
    'string.empty': 'Password wajib diisi',
    'any.required': 'Password wajib diisi',
  }),
});

const refreshSchema = Joi.object({
  refresh_token: Joi.string().trim().max(500).required().messages({
    'string.empty': 'refresh_token wajib diisi',
    'any.required': 'refresh_token wajib diisi',
  }),
});

function fieldErrors(error: Joi.ValidationError) {
  const out: Record<string, string> = {};
  for (const d of error.details) {
    const key = d.path.length ? String(d.path[0]) : '_';
    if (!(key in out)) out[key] = d.message;
  }
  return out;
}

function sessionPayload(session: any, user: any) {
  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    token_type: 'bearer',
    expires_in: session.expires_in,
    expires_at: session.expires_at,
    user: toPublicUser(user),
  };
}

/**
 * Endpoint autentikasi pengguna (Supabase Auth). Rate limit & API key dipasang di server.ts.
 * Pesan login gagal sengaja generik (tidak membedakan email tak dikenal vs password salah).
 */
export function registerAuthRoutes(app: Express) {
  const unavailable = (res: any) =>
    res.status(503).json({
      status: 'error',
      message: 'Autentikasi belum tersedia: Supabase belum dikonfigurasi di server',
    });

  app.post('/api/v1/auth/login', async (req, res) => {
    const { error, value } = loginSchema.validate(req.body ?? {}, { abortEarly: false });
    if (error) {
      return res.status(400).json({
        status: 'fail',
        message: 'Input login tidak valid',
        errors: error.details.map((d) => d.message),
        fields: fieldErrors(error),
      });
    }
    const auth = getAuthClient();
    if (!auth) return unavailable(res);

    const { data, error: authErr } = await auth.auth.signInWithPassword({
      email: value.email,
      password: value.password,
    });
    if (authErr || !data?.session || !data.user) {
      if (authErr?.status === 429) {
        return res.status(429).json({
          status: 'fail',
          message: 'Terlalu banyak percobaan login. Coba lagi sebentar lagi.',
        });
      }
      if (authErr && (authErr.status ?? 0) >= 500) {
        console.error('[auth.login] layanan auth gagal:', authErr.message);
        return res.status(502).json({ status: 'error', message: 'Layanan autentikasi bermasalah' });
      }
      return res
        .status(401)
        .json({ status: 'fail', message: 'Email atau password salah' });
    }
    return res.json({
      status: 'success',
      message: 'Login berhasil',
      data: sessionPayload(data.session, data.user),
    });
  });

  app.post('/api/v1/auth/refresh', async (req, res) => {
    const { error, value } = refreshSchema.validate(req.body ?? {}, { abortEarly: false });
    if (error) {
      return res.status(400).json({
        status: 'fail',
        message: 'Input refresh tidak valid',
        errors: error.details.map((d) => d.message),
        fields: fieldErrors(error),
      });
    }
    const auth = getAuthClient();
    if (!auth) return unavailable(res);

    const { data, error: authErr } = await auth.auth.refreshSession({
      refresh_token: value.refresh_token,
    });
    if (authErr || !data?.session || !data.user) {
      if (authErr && (authErr.status ?? 0) >= 500) {
        console.error('[auth.refresh] layanan auth gagal:', authErr.message);
        return res.status(502).json({ status: 'error', message: 'Layanan autentikasi bermasalah' });
      }
      return res
        .status(401)
        .json({ status: 'fail', message: 'Sesi tidak valid atau sudah berakhir, silakan login ulang' });
    }
    return res.json({
      status: 'success',
      message: 'Token diperbarui',
      data: sessionPayload(data.session, data.user),
    });
  });

  app.get('/api/v1/auth/me', requireAuth, (req: any, res) => {
    res.json({ status: 'success', data: toPublicUser(req.user) });
  });

  app.post('/api/v1/auth/logout', requireAuth, async (req: any, res) => {
    const supabase = getSupabase();
    const { error } = await supabase!.auth.admin.signOut(req.accessToken, 'local');
    if (error) {
      console.error('[auth.logout] gagal:', error.message);
      return res.status(500).json({ status: 'error', message: 'Gagal logout' });
    }
    return res.json({ status: 'success', message: 'Logout berhasil' });
  });
}
