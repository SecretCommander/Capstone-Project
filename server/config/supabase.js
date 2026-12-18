import { createClient } from '@supabase/supabase-js';

// Lazy: server tetap bisa boot tanpa Supabase (mode in-memory + LLM).
// Modul yang butuh Supabase memanggil getSupabase() dan menangani null.
let client;

// Toleran terhadap salah tempel di dashboard hosting / .env:
// tanda kutip pembungkus, spasi/baris baru, tanpa https://, serta akhiran /rest/v1/.
const stripQuotes = (v) => (v || '').trim().replace(/^["'`]+|["'`]+$/g, '').trim();

export const normalizeSupabaseUrl = (raw) => {
  let u = stripQuotes(raw).replace(/\/+$/, '').replace(/\/(rest|auth|storage)\/v1$/, '').replace(/\/+$/, '');
  if (u && !/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u;
};

export const normalizeSupabaseKey = (raw) => stripQuotes(raw);

export const isSupabaseConfigured = () =>
  Boolean(
    normalizeSupabaseUrl(process.env.SUPABASE_URL) &&
      normalizeSupabaseKey(process.env.SUPABASE_SERVICE_ROLE_KEY)
  );

export const getSupabase = () => {
  if (client !== undefined) return client;
  if (!isSupabaseConfigured()) {
    client = null;
    return client;
  }
  try {
    client = createClient(
      normalizeSupabaseUrl(process.env.SUPABASE_URL),
      normalizeSupabaseKey(process.env.SUPABASE_SERVICE_ROLE_KEY)
    );
  } catch (err) {
    // Jangan melempar tiap request: catat sekali, lalu perlakukan sebagai tidak terhubung.
    console.error('[supabase] Gagal membuat klien:', err instanceof Error ? err.message : err);
    client = null;
  }
  return client;
};

/**
 * Klien KHUSUS autentikasi (login/refresh), dibuat baru tiap panggilan dan tanpa sesi tersimpan.
 * JANGAN memakai klien data (getSupabase) untuk signInWithPassword: sesi pengguna akan
 * menimpa kunci service-role dan mengubah hak akses seluruh query data.
 * Memakai SUPABASE_ANON_KEY bila ada, jika tidak jatuh ke service-role key.
 */
export const getAuthClient = () => {
  if (!isSupabaseConfigured()) return null;
  try {
    const key =
      normalizeSupabaseKey(process.env.SUPABASE_ANON_KEY) ||
      normalizeSupabaseKey(process.env.SUPABASE_SERVICE_ROLE_KEY);
    return createClient(normalizeSupabaseUrl(process.env.SUPABASE_URL), key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  } catch (err) {
    console.error('[supabase] Gagal membuat klien auth:', err instanceof Error ? err.message : err);
    return null;
  }
};

/** Ringkasan aman (tanpa rahasia) untuk log start-up & health. */
export const describeSupabase = () => {
  if (!isSupabaseConfigured()) return { configured: false, valid: false, host: null };
  try {
    return {
      configured: true,
      valid: Boolean(getSupabase()),
      host: new URL(normalizeSupabaseUrl(process.env.SUPABASE_URL)).host,
    };
  } catch {
    return { configured: true, valid: false, host: null };
  }
};
