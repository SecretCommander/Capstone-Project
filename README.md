# KriyaTrack — Manajemen Pre-Order & AI Revenue Forecasting

KriyaTrack adalah aplikasi full-stack (React + Vite + Express + TypeScript) untuk manajemen Pre-Order (PO) UMKM kriya, prediksi pendapatan berbasis machine learning **Random Forest (300 Decision Trees)**, dan analisis bisnis menggunakan **OpenRouter AI (`meta/muse-ember-1.1:free`)**.

---

## Fitur Utama

1. **Ringkasan & Pipeline PO** — Monitoring total pendapatan historis, nilai pipeline PO aktif, DP terkumpul, serta sisa piutang pelunasan.
2. **Manajemen Pesanan PO** — Alur status terstruktur (`DP -> Produksi -> Pelunasan -> Siap Kirim`) dilengkapi **Estimator Harga & Durasi Produksi via AI**.
3. **Forecasting Lab (Model Forecasting & AI)** —
   - Menjalankan inferensi model **Random Forest Regressor (`A_calendar`)** secara langsung di TypeScript menggunakan file `src/data/rf_chiessewby_trees.json` (300 pohon keputusan, tanpa perlu server Python/FastAPI terpisah).
   - Simulasi skenario *What-If*, rentang interval kepercayaan 80%, konversi estimasi jumlah PO & arus DP masuk, serta penyimpanan riwayat ke **Supabase**.
   - Tombol **Analisis Prediksi dengan AI** untuk menghasilkan ringkasan eksekutif dan rencana aksi dari OpenRouter AI.
4. **AI & Data Historis** — Chatbot **Asisten AI KriyaTrack** yang terhubung dengan data PO aktif dan histori penjualan, serta pengelola data historis per kategori produk.

---

## Prasyarat

Sebelum melakukan clone dan menjalankan proyek di komputer lokal, pastikan sudah menyiapkan:

- **Node.js** versi **22.18+** (disarankan) atau **20 LTS** ke atas + `npm`
- **API Key OpenRouter** (bisa dibuat gratis di [openrouter.ai](https://openrouter.ai/)) untuk mengaktifkan seluruh fitur AI
- **Project Supabase** *(opsional untuk coba lokal, wajib jika ingin riwayat prediksi tersimpan permanen di database)*

---

## Panduan Setup di Lokal (Setelah `git clone`)

### 1. Clone Repository & Install Dependencies

```bash
git clone <URL_REPOSITORY_KAMU>
cd <NAMA_FOLDER_PROJECT>
npm install
```

### 2. Buat & Isi File `.env`

Salin file contoh `.env.example` menjadi `.env`:

```bash
cp .env.example .env
```

Lalu buka file `.env` dan sesuaikan nilainya:

```env
# URL aplikasi (saat lokal biarkan http://localhost:3000)
APP_URL="http://localhost:3000"

# Wajib diisi agar fitur Chatbot AI, Analisis Prediksi AI, dan Estimator PO berjalan
OPENROUTER_BASE_URL="https://openrouter.ai/api/v1"
OPENROUTER_MODEL="meta/muse-ember-1.1:free"
OPENROUTER_API_KEY="sk-or-v1-xxxxxxxxxxxxxxxxxxxxxxxx"

# Opsional: Database Supabase khusus menu Forecasting Lab
# Gunakan Service Role Key (bukan anon key) karena dipanggil dari server backend
SUPABASE_URL="https://xxxxxxxxxxxx.supabase.co"
SUPABASE_SERVICE_ROLE_KEY="eyJxxxxxxxxxxxxxxxxxxxxxxxx"
```

> **Catatan:**
> - **Jangan pernah** mengunggah file `.env` ke GitHub (sudah diabaikan oleh `.gitignore`).
> - Jika `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` dikosongkan, aplikasi **tetap bisa jalan** menggunakan 24 data lokal bawaan Chiessewby dan riwayat sementara di memori (akan hilang saat server restart).

### 3. Setup Tabel Database Supabase (Khusus Forecasting Lab)

Jika ingin Forecasting Lab terhubung ke Supabase:

1. Buka dashboard project Supabase kamu, lalu masuk ke menu **SQL Editor**.
2. Buka file `supabase/forecasting_lab_schema.sql` di repo ini, salin seluruh isinya, tempel ke SQL Editor, lalu klik **Run**.
3. Script tersebut otomatis akan:
   - Membuat 3 tabel: `fl_monthly_actuals`, `fl_forecast_runs`, dan `fl_forecast_items`.
   - Mengisi (*seed*) 24 bulan data aktual awal Chiessewby (`2024-12` s.d. `2026-11`).

### 4. Jalankan Aplikasi di Lokal

```bash
npm run dev
```

Setelah server aktif, buka browser ke:

```text
http://localhost:3000
```

> Port bawaan adalah `3000` (bisa diubah lewat environment variable `PORT`). Mode `npm run dev` menjalankan Express API sekaligus Vite middleware dalam satu port, sehingga frontend dan backend langsung terhubung tanpa perlu setting proxy tambahan.

---

## Panduan & Checklist Sebelum Deploy (Production)

Sebelum men-deploy ke server/hosting (Render, Railway, Fly.io, Cloud Run, VPS, dll.), pastikan semua poin berikut terpenuhi agar tidak error:

### 1. Uji Build & TypeScript Secara Lokal Terlebih Dahulu

```bash
npm run lint
npm run build
```

Pastikan kedua perintah di atas selesai tanpa error. `npm run build` akan menghasilkan folder `dist/` yang otomatis disajikan oleh `server.ts` saat `NODE_ENV=production`.

### 2. Setting Perintah Build & Start di Hosting

| Pengaturan | Perintah |
| --- | --- |
| **Install Command** | `npm install` |
| **Build Command** | `npm run build` |
| **Start Command** | `npm run start` *(jika versi Node hosting `< 22.18`, gunakan `npx tsx server.ts`)* |

### 3. Wajib Atur Environment Variables di Platform Hosting

Masukkan variabel berikut di menu **Environment Variables / Secrets** platform deploy kamu:

| Variabel | Wajib? | Nilai / Keterangan |
| --- | --- | --- |
| `NODE_ENV` | **Ya** | `production` |
| `OPENROUTER_API_KEY` | **Ya** | API Key dari OpenRouter (`sk-or-v1-...`). Tanpa ini, semua fitur AI akan mengembalikan HTTP 503. |
| `OPENROUTER_BASE_URL` | Disarankan | `https://openrouter.ai/api/v1` |
| `OPENROUTER_MODEL` | Disarankan | `meta/muse-ember-1.1:free` |
| `SUPABASE_URL` | **Ya** *(untuk simpan permanen)* | Project URL dari Settings -> API di Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | **Ya** *(untuk simpan permanen)* | Service Role Secret Key dari Settings -> API di Supabase |
| `APP_URL` | Disarankan | URL publik hasil deploy (contoh: `https://kriyatrack.domainkamu.com`) |

> **Penting saat Deploy:**
> - Pastikan file `src/data/rf_chiessewby_trees.json` ikut ter-push ke repository karena `src/lib/rfModel.ts` membacanya saat runtime.
> - Tidak perlu menjalankan atau men-deploy server FastAPI/Python terpisah—seluruh inferensi model Random Forest sudah berjalan native di TypeScript backend.
> - Pastikan tabel `supabase/forecasting_lab_schema.sql` sudah dijalankan di Supabase **sebelum** aplikasi production diakses.

---

## Struktur Proyek Penting

- `server.ts` — Entry point Express API (Pre-Order, Analytics, Forecasting Lab, OpenRouter AI) + Vite/static file serving
- `server/ai.ts` — Integrasi API OpenRouter (`meta/muse-ember-1.1:free`) untuk Asisten AI, Analisis Prediksi, dan Estimator PO
- `server/forecastingLab.ts` — Orkestrasi data `fl_monthly_actuals`, inferensi Random Forest, dan simpan/ambil riwayat `fl_forecast_runs`
- `src/lib/rfModel.ts` — Mesin inferensi TypeScript yang menelusuri 300 pohon keputusan dan membuat fitur kalender masa depan
- `src/data/rf_chiessewby_trees.json` — Ekspor 300 decision trees model `RandomForestRegressor`
- `supabase/forecasting_lab_schema.sql` — Skema SQL dan seed data awal 24 bulan untuk Supabase

---

## Troubleshooting Error Umum

1. **Error `OPENROUTER_API_KEY belum tersedia di server`**
   - Penyebab: File `.env` belum dibuat di lokal atau `OPENROUTER_API_KEY` belum ditambahkan di Secrets/Environment Variables hosting.
   - Solusi: Isi `OPENROUTER_API_KEY` dengan benar, lalu **restart** server.

2. **Muncul banner *"Mode Penyimpanan Lokal Sementara"* di menu Forecasting Lab**
   - Penyebab: `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` belum diisi, atau file `supabase/forecasting_lab_schema.sql` belum dijalankan di Supabase SQL Editor.
   - Solusi: Cek kembali kredensial Supabase di `.env` (pastikan memakai `service_role` key) dan jalankan script SQL migrasi di Supabase.

3. **Error saat menjalankan `npm run start` (`ERR_UNKNOWN_FILE_EXTENSION` untuk `.ts`)**
   - Penyebab: Versi Node.js yang terpasang masih di bawah v22.18 sehingga belum mendukung eksekusi `.ts` langsung lewat `node server.ts`.
   - Solusi: Upgrade Node.js ke versi `>= 22.18`, atau jalankan menggunakan `npx tsx server.ts` / `npm run dev`.
