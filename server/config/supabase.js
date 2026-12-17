import { createClient } from '@supabase/supabase-js';

// Lazy: server tetap bisa boot tanpa Supabase (mode in-memory + LLM).
// Modul yang butuh Supabase memanggil getSupabase() dan menangani null.
let client;

export const isSupabaseConfigured = () =>
  Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());

export const getSupabase = () => {
  if (client !== undefined) return client;
  client = isSupabaseConfigured()
    ? createClient(process.env.SUPABASE_URL.trim(), process.env.SUPABASE_SERVICE_ROLE_KEY.trim())
    : null;
  return client;
};
