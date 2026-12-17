import { createClient } from '@supabase/supabase-js';

// Lazy: server tetap bisa boot tanpa Supabase (mode in-memory + LLM).
// Modul yang butuh Supabase memanggil getSupabase() dan menangani null.
let client;

// Toleran terhadap salah tempel: URL dari dashboard sering berakhiran /rest/v1/ atau '/'.
// Klien Supabase butuh alamat dasar saja (https://<id>.supabase.co).
export const normalizeSupabaseUrl = (raw) =>
  (raw || '').trim().replace(/\/+$/, '').replace(/\/(rest|auth|storage)\/v1$/, '').replace(/\/+$/, '');

export const isSupabaseConfigured = () =>
  Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());

export const getSupabase = () => {
  if (client !== undefined) return client;
  client = isSupabaseConfigured()
    ? createClient(normalizeSupabaseUrl(process.env.SUPABASE_URL), process.env.SUPABASE_SERVICE_ROLE_KEY.trim())
    : null;
  return client;
};
