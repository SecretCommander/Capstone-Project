import { getSupabase } from '../config/supabase.js';

/**
 * Autentikasi pengguna berbasis token Supabase (Authorization: Bearer <access_token>).
 *
 * Peran:
 *  - admin : user.app_metadata.role === 'admin' (hanya bisa diubah dari sisi server/dashboard,
 *            bukan oleh pengguna), ATAU email ada di ADMIN_EMAILS / OWNER_EMAIL.
 *  - user  : akun valid lain.
 */
const emailList = (raw) =>
  (raw || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

export const isAdmin = (user) => {
  if (!user) return false;
  if (user.app_metadata?.role === 'admin') return true;
  const email = user.email?.toLowerCase();
  const allow = [...emailList(process.env.ADMIN_EMAILS), ...emailList(process.env.OWNER_EMAIL)];
  return Boolean(email && allow.includes(email));
};

export const toPublicUser = (user) => ({
  id: user.id,
  email: user.email,
  role: isAdmin(user) ? 'admin' : 'user',
});

const fail = (res, status, message) => res.status(status).json({ status: 'fail', message });

/** Wajib token valid (peran apa pun). Mengisi req.user dan req.accessToken. */
export const requireAuth = async (req, res, next) => {
  const supabase = getSupabase();
  if (!supabase) return fail(res, 503, 'Autentikasi membutuhkan Supabase yang terkonfigurasi');

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return fail(
      res,
      401,
      'Token autentikasi tidak ditemukan (gunakan header Authorization: Bearer <access_token>)'
    );
  }
  const token = authHeader.slice(7).trim();
  if (!token) return fail(res, 401, 'Token autentikasi tidak ditemukan');

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return fail(res, 401, 'Token tidak valid atau sudah kedaluwarsa');

  req.user = data.user;
  req.accessToken = token;
  return next();
};

/** Wajib token valid DAN peran admin (401 bila token salah, 403 bila bukan admin). */
export const requireAdmin = (req, res, next) =>
  requireAuth(req, res, () => {
    if (!isAdmin(req.user)) return fail(res, 403, 'Akun ini tidak memiliki akses admin');
    return next();
  });
