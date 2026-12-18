# KriyaTrack API

Backend murni (Express + Supabase + forecasting + LLM OpenRouter). **Tidak menyajikan front-end.**
Kontrak API untuk tim front-end: [docs/API.md](docs/API.md).
Integrasi Next.js: [docs/FRONTEND_INTEGRATION.md](docs/FRONTEND_INTEGRATION.md) · Deploy: [docs/DEPLOY_RAILWAY.md](docs/DEPLOY_RAILWAY.md).

## Struktur
```
server.ts              entry point (rute HTTP)
server/                logika backend
  repo.ts              lapisan data tunggal (Supabase / fallback in-memory)
  forecasting.ts       model time-series bawaan
  forecastingLab.ts    Random Forest (+ rfModel.ts, data/*.json)
  ai.ts                integrasi LLM OpenRouter
  config/ middlewares/ Supabase client & auth Bearer token
supabase/              SQL (patch opsional & skema Forecasting Lab)
docs/API.md            dokumentasi untuk front-end
frontend/              kode front-end (aplikasi terpisah, punya package.json sendiri)
```

## Menjalankan
```
npm install
cp .env.example .env     # isi SUPABASE_*, OPENROUTER_API_KEY, FRONTEND_URL
npm run dev              # http://localhost:3000
```
Cek: `GET /api/v1/health` → `storage: "supabase"`.

Buat akun login (Supabase Auth): `node scripts/create-user.mjs <email> [password] [--role=admin|user]`.

## Variabel lingkungan penting
| Var | Fungsi |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Data persisten (kosong = mode memory/demo) |
| `FRONTEND_URL` | Origin front-end yang diizinkan CORS (pisahkan koma) |
| `API_KEY` | Kunci server-ke-server (header `X-API-Key`), min 24 karakter. **Wajib di produksi** — tanpa ini (dan tanpa `AUTH_REQUIRED`) server menolak start |
| `AUTH_REQUIRED` | `true` = endpoint data wajib Bearer token Supabase milik **admin** (login: `/api/v1/auth/login`) |
| `SUPABASE_ANON_KEY`, `AUTH_RATE_LIMIT_PER_MIN` | Opsional: kunci anon untuk login; batas login/refresh per IP (default 10) |
| `RATE_LIMIT_PER_MIN`, `AI_RATE_LIMIT_PER_MIN` | Batas permintaan umum / endpoint AI per IP (default 120 / 20) |
| `OWNER_EMAIL`, `ADMIN_EMAILS` | Email yang otomatis berperan admin (peran juga bisa lewat `app_metadata.role=admin`) |
| `OPENROUTER_API_KEY` | Mengaktifkan fitur LLM |
