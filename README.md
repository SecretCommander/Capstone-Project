# KriyaTrack API

Backend murni (Express + Supabase + forecasting + LLM OpenRouter). **Tidak menyajikan front-end.**
Kontrak API untuk tim front-end: [docs/API.md](docs/API.md).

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

## Variabel lingkungan penting
| Var | Fungsi |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Data persisten (kosong = mode memory/demo) |
| `FRONTEND_URL` | Origin front-end yang diizinkan CORS (pisahkan koma) |
| `AUTH_REQUIRED` | `true` = wajib Bearer token Supabase |
| `OWNER_EMAIL` | Batasi akses ke satu akun pemilik |
| `OPENROUTER_API_KEY` | Mengaktifkan fitur LLM |
