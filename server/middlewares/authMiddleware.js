import { getSupabase } from '../config/supabase.js';

// Verifikasi token Supabase. Jika OWNER_EMAIL diisi, hanya akun pemilik
// UMKM tersebut yang boleh mengakses API (cocok untuk UMKM satu pengelola).
export const requireAuth = async (req, res, next) => {
  const supabase = getSupabase();
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      status: 'fail',
      message: 'Token autentikasi tidak ditemukan (gunakan header Authorization: Bearer <token>)'
    });
  }

  const token = authHeader.split(' ')[1];
  const { data, error } = await supabase.auth.getUser(token);

  if (error || !data?.user) {
    return res.status(401).json({
      status: 'fail',
      message: 'Token tidak valid atau sudah kedaluwarsa'
    });
  }

  const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (ownerEmail && data.user.email?.toLowerCase() !== ownerEmail) {
    return res.status(403).json({
      status: 'fail',
      message: 'Akun ini tidak memiliki akses ke data usaha'
    });
  }

  req.user = data.user;
  return next();
};
