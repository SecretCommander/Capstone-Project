# Deploy Backend KriyaTrack ke Railway

Panduan men-deploy backend (folder root repo ini) ke [Railway](https://railway.com) dan menyambungkannya ke front-end Next.js.

> Nama menu Railway dapat berubah sewaktu-waktu; bila label di bawah sedikit berbeda, cari menu yang setara. Konfigurasi deploy utama sudah ada di kode (`railway.json`, `package.json`), jadi hampir tidak ada pengaturan manual.

## Gambaran

```
Browser ─▶ Next.js (Vercel) ─ X-API-Key ─▶ Backend (Railway) ─▶ Supabase
                                                     └────────▶ OpenRouter (LLM)
```
Backend berjalan terus (bukan serverless), mendengarkan `PORT` yang diberikan Railway, dan dicek kesehatannya lewat `GET /api/v1/health`.

## Prasyarat
- Akun Railway yang terhubung ke GitHub.
- Repo ini sudah di GitHub (`XZNVWS/Capstone-Project`, branch `main`).
- Proyek Supabase (URL dan service role key).
- `API_KEY` rahasia (lihat langkah 1).
- (Untuk fitur AI) kunci OpenRouter.

---

## Langkah 1 — Siapkan nilai rahasia

Buat `API_KEY` (kunci server-ke-server; minimal 24 karakter):
```powershell
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```
Simpan di tempat aman. Nilai yang sama nanti dipakai di Railway (`API_KEY`) dan Vercel (`BACKEND_API_KEY`).

## Langkah 2 — Buat proyek di Railway

1. Masuk ke Railway → **New Project** → **Deploy from GitHub repo**.
2. Pilih repo `Capstone-Project`. Jika tidak terlihat, beri izin Railway ke repo itu di pengaturan GitHub App.
3. Branch: `main`. **Root directory: biarkan root (`/`)**. Jangan pilih `frontend/` — itu UI lama yang terpisah.

Railway mendeteksi Node.js dari `package.json`, memasang dependensi, dan memakai `railway.json`:

| Pengaturan | Nilai (dari repo) |
|---|---|
| Start command | `npm start` (= `cross-env NODE_ENV=production tsx server.ts`) |
| Healthcheck path | `/api/v1/health` |
| Restart policy | ulang bila gagal (maks. 3 kali) |
| Versi Node | `>=22` (dari `engines` dan `.node-version`). **Wajib 22+**: `@supabase/supabase-js` butuh WebSocket bawaan Node 22; di Node 20 klien Supabase gagal dibuat |

Tidak ada langkah build (`tsx` menjalankan TypeScript langsung).

## Langkah 3 — Isi Variables

Buka layanan → tab **Variables** → tambahkan:

| Variabel | Nilai | Wajib |
|---|---|---|
| `API_KEY` | kunci dari Langkah 1 | **Ya** — tanpa ini server menolak start di produksi |
| `SUPABASE_URL` | `https://xxxx.supabase.co` | Ya |
| `SUPABASE_SERVICE_ROLE_KEY` | service role key (Supabase → Project Settings → API) | Ya |
| `AUTH_REQUIRED` | `false` | Ya. Nyalakan `true` hanya setelah FE mengirim Bearer token (lihat "Login pengguna" di bawah) |
| `ADMIN_EMAILS` / `OWNER_EMAIL` | email, pisahkan koma | Opsional (email yang otomatis berperan admin) |
| `SUPABASE_ANON_KEY` | anon key Supabase | Opsional (login memakai service-role key bila kosong) |
| `AUTH_RATE_LIMIT_PER_MIN` | mis. `10` | Opsional (batas login/refresh per IP) |
| `OPENROUTER_API_KEY` | kunci OpenRouter | Untuk fitur AI |
| `OPENROUTER_MODEL` | mis. `meta/muse-ember-1.1:free` | Opsional |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` | Opsional |
| `APP_URL` | URL publik front-end (dikirim sebagai referer ke OpenRouter) | Opsional |
| `FRONTEND_URL` | origin front-end, pisahkan koma | Opsional (lapisan tambahan) |
| `RATE_LIMIT_PER_MIN` / `AI_RATE_LIMIT_PER_MIN` | mis. `120` / `20` | Opsional |

**Jangan** menambahkan `PORT` — Railway mengisinya otomatis. **Jangan** menempelkan kunci ke file di repo; isi hanya lewat Variables.

> Nilai `SUPABASE_SERVICE_ROLE_KEY` melewati semua aturan keamanan database. Hanya taruh di Variables Railway, tidak di front-end.

## Langkah 4 — Buat domain publik

Layanan → **Settings → Networking → Generate Domain**. Hasilnya seperti `https://nama-backend.up.railway.app`. Itulah `BACKEND_URL` untuk front-end.

## Langkah 5 — Verifikasi

Ganti `<URL>` dan `<KUNCI>`:
```powershell
# 1. Publik: hanya status minimal
Invoke-RestMethod https://<URL>/api/v1/health

# 2. Tanpa kunci harus 401
Invoke-WebRequest https://<URL>/api/v1/orders -SkipHttpErrorCheck | Select-Object StatusCode

# 3. Dengan kunci: 200 dan data dari Supabase
Invoke-RestMethod https://<URL>/api/v1/orders -Headers @{ "X-API-Key" = "<KUNCI>" }

# 4. Detail konfigurasi (hanya dengan kunci): storage harus "supabase"
Invoke-RestMethod https://<URL>/api/v1/health -Headers @{ "X-API-Key" = "<KUNCI>" }
```
Hasil yang benar:

| Cek | Harapan |
|---|---|
| Tanpa kunci ke `/orders` | `401` |
| Dengan kunci ke `/orders` | `200` + daftar order |
| `health` dengan kunci | `"storage":"supabase"`, `"api_key_required":true`, `"ai_configured":true` (jika kunci OpenRouter terisi) |

## Langkah 6 — Sambungkan front-end (Vercel)

Di Vercel → proyek Next.js → **Settings → Environment Variables**:
```
BACKEND_URL=https://nama-backend.up.railway.app
BACKEND_API_KEY=<API_KEY yang sama dengan Railway>
```
Lalu **redeploy** front-end (variabel baru hanya terbaca setelah deploy ulang). Kode proxy di sisi Next.js ada di [FRONTEND_INTEGRATION.md](FRONTEND_INTEGRATION.md). `BACKEND_API_KEY` **tanpa** prefix `NEXT_PUBLIC_`.

---

## Login pengguna (Supabase Auth)

Endpoint `/api/v1/auth/*` memakai Supabase Auth dan butuh `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` terisi.

1. **Buat akun** dari komputer Anda (membaca `.env` lokal, menulis ke Supabase):
   ```bash
   node scripts/create-user.mjs pemilik@contoh.com --role=admin   # tanpa password -> dibuatkan acak & dicetak sekali
   ```
2. **Uji** (ganti nilai): `POST {URL}/api/v1/auth/login` dengan header `X-API-Key` dan body `{"email":"...","password":"..."}` → `200` berisi `access_token`.
3. **Nyalakan proteksi token** (opsional, setelah FE siap): set `AUTH_REQUIRED=true` di Variables → semua endpoint data wajib Bearer token admin selain `X-API-Key`. Untuk membatalkan, set kembali `false`.
4. Akun tes dihapus lewat Supabase → Authentication → Users.

## Pemecahan masalah

| Gejala | Penyebab umum | Solusi |
|---|---|---|
| Deploy gagal, log: `Backend produksi tanpa perlindungan ditolak` | `API_KEY` belum diisi | Isi `API_KEY` di Variables |
| Log: `API_KEY terlalu pendek` | Kurang dari 24 karakter | Buat ulang dengan perintah Langkah 1 |
| Log: `AUTH_REQUIRED=true membutuhkan SUPABASE_...` | `AUTH_REQUIRED=true` | Set `false` |
| Log: `Node.js detected but native WebSocket not found`, `/orders` 500, health `supabase_client_ok: false` | Railway memakai Node 20 atau lebih lama | Pastikan `engines.node` = `>=22` dan `.node-version` = `22` ada di repo; atau set variabel `RAILPACK_NODE_VERSION=22` / `NIXPACKS_NODE_VERSION=22`, lalu redeploy |
| Healthcheck gagal / layanan restart terus | Error saat start | Lihat tab **Deployments → Logs** untuk pesan error di atas |
| `health` menunjukkan `"storage":"memory"` | `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` kosong atau salah ketik | Periksa Variables; data tidak tersimpan permanen dalam mode ini |
| `401` `Token tidak valid...`/`Token autentikasi tidak ditemukan` setelah `AUTH_REQUIRED=true` | FE belum mengirim `Authorization: Bearer` | Perbaiki proxy FE atau set `AUTH_REQUIRED=false` sementara |
| `403` `Akun ini tidak memiliki akses admin` | Akun berperan `user` | Buat akun dengan `--role=admin` atau isi `ADMIN_EMAILS` |
| `503` di `/auth/login` | Supabase belum dikonfigurasi | Isi `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` |
| `401` dari front-end padahal login | Kunci di Vercel ≠ kunci di Railway, atau belum redeploy | Samakan nilainya persis, redeploy Vercel |
| `/api/v1/ai/*` membalas `503` | `OPENROUTER_API_KEY` belum diisi | Isi lalu redeploy/restart |
| `/api/v1/ai/*` membalas `502` | Kuota/akses model OpenRouter bermasalah | Detail ada di log server (tidak dikirim ke klien) |
| `429` terlalu cepat | Rate limit | Naikkan `RATE_LIMIT_PER_MIN`; jika semua klien terhitung satu IP, pastikan `TRUST_PROXY=1` (default di produksi) |
| `500` pada order saat tulis | Kolom/tabel Supabase tidak cocok | Lihat log; pastikan tabel `orders`, `order_status_logs` sesuai skema |

## Catatan operasional

- **Auto-deploy:** secara default tiap push ke `main` memicu deploy baru. Perubahan Variables memicu redeploy.
- **Rotasi kunci:** ganti `API_KEY` di Railway **dan** `BACKEND_API_KEY` di Vercel pada saat yang sama, lalu redeploy keduanya. Selisih waktu singkat akan menghasilkan `401`.
- **Biaya:** Railway menagih berdasarkan pemakaian; cek paket di dashboard. Pasang batas pengeluaran di OpenRouter untuk mencegah tagihan LLM membengkak.
- **Data:** layanan ini tidak menyimpan data di disk; semua data ada di Supabase. Mode `memory` hanya untuk demo.
- **Tabel Forecasting Lab (`fl_*`):** belum ada di Supabase, jadi fitur itu memakai data lokal. Jalankan `supabase/forecasting_lab_schema.sql` di SQL Editor bila ingin riwayatnya persisten.
- **Data historis:** isi tabel `historical_sales` agar prediksi memakai data bisnis nyata, bukan data contoh.

## Opsi: deploy lewat CLI
```powershell
npm i -g @railway/cli
railway login
railway link          # pilih proyek
railway up            # deploy dari folder saat ini
railway logs          # lihat log
```
Variabel dapat diisi lewat `railway variables --set "NAMA=nilai"`; hindari mengetik kunci di riwayat terminal bersama.
