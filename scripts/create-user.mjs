// Membuat akun Supabase Auth (untuk login lewat POST /api/v1/auth/login).
//
//   node scripts/create-user.mjs <email> [password] [--role=admin|user]
//
// - Membaca SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY dari .env (tidak pernah dicetak).
// - Tanpa password -> dibuatkan password acak dan dicetak SEKALI di layar.
// - Peran disimpan di app_metadata.role (tidak bisa diubah oleh pengguna sendiri).
import 'dotenv/config';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { normalizeSupabaseKey, normalizeSupabaseUrl } from '../server/config/supabase.js';

const args = process.argv.slice(2);
const roleArg = args.find((a) => a.startsWith('--role='));
const [email, passwordArg] = args.filter((a) => !a.startsWith('--'));
const role = roleArg ? roleArg.split('=')[1] : 'admin';

if (!email || !/^\S+@\S+\.\S+$/.test(email) || !['admin', 'user'].includes(role)) {
  console.error('Pemakaian: node scripts/create-user.mjs <email> [password] [--role=admin|user]');
  process.exit(1);
}
const url = normalizeSupabaseUrl(process.env.SUPABASE_URL);
const key = normalizeSupabaseKey(process.env.SUPABASE_SERVICE_ROLE_KEY);
if (!url || !key) {
  console.error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diisi di .env');
  process.exit(1);
}
const password = passwordArg || crypto.randomBytes(12).toString('base64url');
if (password.length < 8) {
  console.error('Password minimal 8 karakter');
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const { data, error } = await supabase.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
  app_metadata: { role },
});
if (error) {
  console.error('Gagal membuat akun:', error.message);
  process.exit(1);
}
console.log(`Akun dibuat: ${data.user.email} (peran: ${role}, id: ${data.user.id})`);
if (!passwordArg) console.log(`Password: ${password}`);
