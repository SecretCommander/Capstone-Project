# KriyaTrack API — Dokumentasi untuk Front-end

Base URL (dev): `http://localhost:3000`
Format: JSON (`Content-Type: application/json`). Semua teks pesan dalam Bahasa Indonesia.

## 1. Konvensi umum

### Bentuk respons
| Kondisi | `status` | Isi |
|---|---|---|
| Sukses | `"success"` | `data` (+ `count` untuk daftar, `message` untuk aksi tulis) |
| Input salah / aturan bisnis ditolak | `"fail"` | `message`, kadang `errors: string[]` |
| Error server / layanan eksternal | `"error"` | `message` |

### Kode HTTP
`200` OK · `201` dibuat · `400` input tidak valid / aturan bisnis ditolak · `401` token tidak ada/tidak valid · `403` akun bukan pemilik · `404` tidak ditemukan · `500` error server · `502` layanan LLM gagal · `503` LLM belum dikonfigurasi

### Autentikasi
Backend dilindungi **API key server-ke-server**, bukan login pengguna (login ada di Next.js):

- Setiap endpoint kecuali `/api/v1/health` wajib header `X-API-Key: <kunci>`. Tanpa/salah kunci → `401`.
- Kunci hanya boleh ada di **server** Next.js (`BACKEND_API_KEY`). **Browser tidak pernah memanggil backend langsung**; browser memanggil proxy Next.js (`/api/backend/...`) yang menyisipkan kunci. Lihat [FRONTEND_INTEGRATION.md](FRONTEND_INTEGRATION.md).
- `429` = terlalu banyak permintaan (umum 120/menit/IP, endpoint AI 20/menit/IP); baca header `Retry-After`.
- Mode alternatif `AUTH_REQUIRED=true` (Bearer token Supabase) tersedia bila kelak memakai Supabase Auth; dapat digabung dengan API key.

### CORS
Karena browser memanggil proxy Next.js (same-origin), CORS backend tidak krusial. `FRONTEND_URL` tetap sebaiknya diisi sebagai lapisan tambahan.

### Catatan penting
- **Nominal uang** berupa angka Rupiah (tanpa desimal/format). Format di sisi UI.
- **Waktu** berformat ISO 8601 (UTC).
- Endpoint LLM bisa lambat (beberapa detik hingga puluhan detik). Tampilkan loading dan timeout ≥ 60 detik.
- Perhatikan dua prefix: kebanyakan endpoint di `/api/v1/...`, tetapi Forecasting Lab di `/api/forecast...` (tanpa `v1`).

---

## 2. Health

### `GET /api/v1/health` (publik; detail hanya dengan `X-API-Key` valid)
```json
{
  "status": "ok",
  "message": "KriyaTrack API, ...",
  "ai_configured": true,
  "ai_model": "meta/muse-ember-1.1:free",
  "supabase_configured": true,
  "auth_required": false,
  "storage": "supabase"
}
```
Tanpa kunci valid respons hanya `{"status":"ok","message":"KriyaTrack API aktif"}`. Field di bawah (+ `api_key_required`) hanya tampil dengan kunci valid.

`storage`: `"supabase"` (data persisten) atau `"memory"` (mode demo, data hilang saat server restart). `ai_configured: false` → semua `/ai/*` akan `503`.

---

## 3. Pesanan (Orders)

### Objek `Order`
```json
{
  "id": "uuid",
  "order_code": "PO-20261211-OP31",
  "customer_name": "Rina Wijaya",
  "contact": "081234567890",
  "product_name": "Tote Bag Kanvas Sulam",
  "product_category": "Tote Bag Kanvas Sulam",
  "custom_spec": "All Size · Natural | Sulam nama RW",
  "size": "All Size",
  "color": "Natural",
  "variant": "All Size · Natural",
  "notes": "Sulam nama RW",
  "quantity": 10,
  "unit_price": 150000,
  "total_price": 1500000,
  "dp_amount": 500000,
  "remaining_amount": 1000000,
  "paid_amount": 500000,
  "shipping_address": "Jl. Melati 5, Bandung",
  "status": "DP",
  "created_at": "2026-12-11T08:00:00.000Z",
  "updated_at": "2026-12-11T08:00:00.000Z"
}
```
`status` mengikuti urutan: `DP` → `Produksi` → `Pelunasan` → `Siap Kirim` → `Selesai`. "Pesanan aktif" = semua status selain `Selesai`.
`product_category` mengikuti front-end: **kategori = nama produk** (kecuali dikirim eksplisit).
`size`, `color`, `variant`, `notes` diturunkan dari `custom_spec` yang berformat `"<Size> · <Warna> | <Catatan>"`. Kirim `size`/`color`/`notes` saat membuat order; server yang menyusun `custom_spec`.
`paid_amount` = `total_price − remaining_amount` = total yang sudah dibayar (padanan `dp` di front-end). `dp_amount` hanyalah DP awal saat order dibuat dan tidak berubah.

### `GET /api/v1/orders`
Query opsional:
| Param | Nilai |
|---|---|
| `status` | `Semua` · `DP` · `Produksi` · `Pelunasan` · `Siap Kirim` · `Selesai` |
| `include` | `history` → setiap order membawa `status_logs` (riwayat status), tanpa perlu memanggil detail satu per satu |
| `search` | maks 50 karakter; hanya huruf, angka, spasi, `.` `-` `_` (selain itu → `400`). Mencari di nama pelanggan, kode PO, nama produk |

Respons: `{ "status":"success", "count": 3, "data": [Order, ...] }` (terbaru dulu).

### `GET /api/v1/orders/:id`
Respons `data` = `Order` + `status_logs`:
```json
"status_logs": [
  { "id": "uuid", "order_id": "uuid", "old_status": null, "new_status": "DP",
    "note": "Pesanan PO dibuat", "created_at": "2026-12-11T08:00:00.000Z" }
]
```
`404` jika id tidak ada atau bukan UUID valid.

### `POST /api/v1/orders`
Body:
| Field | Tipe | Aturan |
|---|---|---|
| `customer_name` | string | wajib, min 2 |
| `contact` | string | wajib, min 5 |
| `product_name` | string | wajib, min 2 |
| `product_category` | string | opsional (kosong → diturunkan dari nama produk) |
| `size` | string | opsional, maks 50 |
| `color` | string | opsional, maks 50 |
| `notes` | string | opsional, maks 500 |
| `custom_spec` | string | opsional (kompatibilitas). Dipakai hanya bila `size`/`color`/`notes` kosong |
| `quantity` | integer | wajib, ≥ 1 |
| `unit_price` | number | wajib, > 0 |
| `dp_amount` | number | opsional, ≥ 0, default 0, **tidak boleh > quantity × unit_price** |
| `shipping_address` | string | opsional (boleh kosong), maks 500 |

`201` → `data` = `Order` (status awal `DP`). `400` → `errors: string[]` berisi semua pelanggaran (tampilkan per field).

### `PATCH /api/v1/orders/:id/status`
Body: `{ "status": "Produksi", "additional_payment": 0, "note": "opsional" }`

- `status` wajib salah satu dari lima status (`DP`, `Produksi`, `Pelunasan`, `Siap Kirim`, `Selesai`).
- `additional_payment` opsional ≥ 0 (default 0): pembayaran yang diterima saat perubahan ini; mengurangi `remaining_amount`.
- **Aturan yang ditolak dengan `400`** (tampilkan `message` apa adanya):
  - status mundur (mis. `Produksi` → `DP`),
  - `additional_payment` melebihi `remaining_amount`,
  - ke `Siap Kirim` atau `Selesai` selama `remaining_amount` masih > 0.
- Boleh tetap di status yang sama (untuk mencatat pembayaran).

`200` → `data` = `Order` terbaru. `404` jika order tidak ada.

---

## 4. Analytics & Data Historis

### `GET /api/v1/analytics/overview`
`data`:
```json
{
  "kpis": {
    "total_historical_revenue": 0, "total_pipeline_value": 0, "total_collected": 0,
    "outstanding_receivables": 0, "active_orders_count": 0, "total_orders_count": 0,
    "best_model_mape": 0, "best_model_name": "..."
  },
  "status_counts": { "DP": 0, "Produksi": 0, "Pelunasan": 0, "Siap Kirim": 0, "Selesai": 0 },
  "categories": ["Blouse Linen Sage", "..."],   // = nama produk
  "category_breakdown": [
    { "category": "...", "total_revenue": 0, "total_orders": 0, "avg_order_value": 0, "momentum_pct": 0 }
  ],
  "monthly_totals": [{ "period": "2026-01", "revenue": 0, "order_count": 0 }],
  "overview_forecast": { "...ForecastResult (lihat bagian 5)": "" }
}
```

### `GET /api/v1/analytics/historical-sales`
Query opsional: `product_category` (`Semua` = semua). Respons: `{ count, data: [{ id, period: "2026-11", product_category, revenue, order_count }] }`, diurutkan periode terbaru dulu. Data diagregasi per bulan dan kategori.

### `POST /api/v1/analytics/historical-sales`
Body: `period` (`"YYYY-MM"`, wajib) · `product_category` (string, wajib, min 2) · `revenue` (≥ 0, wajib) · `order_count` (integer 1–1000, wajib). `201` → `data` = baris agregat yang disimpan.

> Catatan: selama belum ada data historis nyata, backend memakai data contoh agar grafik tetap tampil. Angka forecast dalam kondisi itu bukan data bisnis sebenarnya.

---

## 5. Prediksi (Forecasting)

Model dihitung di server (bukan layanan terpisah).

### `POST /api/v1/predictions/compare` (tidak disimpan)
### `POST /api/v1/predictions/revenue` (disimpan ke riwayat, `201`)
Body (semua opsional):
| Field | Nilai | Default |
|---|---|---|
| `horizon_months` | integer 1–12 | 6 |
| `product_category` | string; kosong/null = semua kategori | semua |
| `model_type` | `ensemble` · `holt_winters` · `seasonal_linear` · `weighted_ma` | `ensemble` |
| `scenario_uplift_pct` | number −30 s.d. 50 (skenario what-if, persen) | 0 |

`/compare` → `data: { selected: ForecastResult, comparisons: [...] }`.
`/revenue` → `data`: log tersimpan (`id`, `horizon_months`, `product_category`, `model_type`, `scenario_uplift_pct`, `input_summary`, `prediction_result: ForecastResult`, `created_at`). Perbandingan antar-model ada di **`comparisons`** pada level atas respons (sejajar dengan `data`), bukan di dalam `data`.

### `ForecastResult`
```json
{
  "model_id": "ensemble", "model_name": "...", "product_category": "Semua",
  "horizon_months": 6, "scenario_uplift_pct": 0,
  "historical_series": [{ "period": "2026-01", "revenue": 0, "order_count": 0, "fitted": 0 }],
  "backtest_series":   [{ "period": "2026-01", "actual": 0, "predicted": 0 }],
  "forecast_series": [{
    "period": "2027-01", "baseline_revenue": 0, "forecast_revenue": 0,
    "lower_80": 0, "upper_80": 0, "lower_95": 0, "upper_95": 0,
    "projected_orders": 0, "estimated_dp_inflow": 0
  }],
  "metrics": { "model_id": "...", "model_name": "...", "description": "...",
               "mape": 0, "rmse": 0, "mae": 0, "r_squared": 0, "is_recommended": true },
  "summary": { "total_predicted_revenue": 0, "avg_monthly_revenue": 0,
               "growth_vs_last_period_pct": 0, "peak_month": "2027-04",
               "peak_revenue": 0, "total_projected_orders": 0 },
  "source": "builtin_engine"
}
```
`lower_80`/`upper_80` dan `lower_95`/`upper_95` adalah batas interval kepercayaan untuk area bayangan di grafik.

### `GET /api/v1/predictions/history`
20 log prediksi terakhir: `{ count, data: [log, ...] }` (bentuk log sama seperti respons `/revenue`).

---

## 6. Fitur LLM (`/api/v1/ai/*`)

Semua `503` bila `ai_configured: false`, dan `502` bila penyedia LLM gagal. Tampilkan `message`.

### `POST /api/v1/ai/chat`
Body: `{ "messages": [ { "role": "user" | "assistant", "text": "..." } ] }` — kirim **seluruh riwayat** percakapan tiap request (server stateless). Field isinya `text` (bukan `content`). Peran asisten boleh `assistant` atau `model` (keduanya diterima). `messages` kosong → `400`.
Respons: `{ "data": { "reply": "..." } }`. Jawaban berbasis data order, piutang, dan forecast terkini.

### `POST /api/v1/ai/estimate-order`
Body: `product_name` (wajib), `custom_spec` (wajib), `product_category` (opsional), `quantity` (default 1). Respons `data`:
```json
{
  "estimated_days": 14, "complexity_level": "Rendah|Menengah|Tinggi",
  "recommended_unit_price_min": 0, "recommended_unit_price_max": 0,
  "recommended_dp_percent": 50,
  "material_notes": ["..."], "production_steps": ["..."], "pricing_rationale": "..."
}
```

### `POST /api/v1/ai/analyze-forecast`
Body (opsional): `horizon_months` (default 6), `product_category`, `model_type`, `scenario_uplift_pct`. Respons `data`:
```json
{
  "executive_summary": "...", "trend_diagnosis": "...",
  "seasonal_insights": ["..."], "risk_warnings": ["..."],
  "cashflow_recommendation": "...",
  "action_plan": [{ "priority": "Tinggi|Sedang|Rendah", "title": "...", "impact": "..." }]
}
```

---

## 7. Forecasting Lab (Random Forest) — prefix `/api/forecast`

### `POST /api/forecast`
Body: `{ "horizon": 3|6|9|12, "what_if_pct": -30..50 }` (default 6 dan 0). Horizon lain → `400`.
`data`: `model_name`, `metrics { mape_score, mae_score, rmse_score }`, `horizon`, `what_if_pct`, `last_month_period`, `actuals[]` (data historis bulanan: `month_period`, `monthly_revenue`, `total_orders`, `dataset_split`, ...), `predictions[]` (`month_period`, `step_ahead`, `baseline_revenue`, `projected_revenue`, `lower_80`, `upper_80`, `estimated_po`, `estimated_dp`), `summary { total_projected_revenue, avg_monthly_revenue, estimated_total_po, estimated_dp_inflow, peak_month, peak_revenue }`, `status_flags { supabase_connected, rf_trees_count, notices[] }`.
`status_flags.notices` berisi peringatan (mis. memakai data lokal) — sebaiknya ditampilkan.

### `POST /api/forecast/analyze`
Body: `{ "horizon", "what_if_pct" }`. Respons `data` = struktur analisis seperti `analyze-forecast` di atas **ditambah** `formatted_text` (analisis siap tampil dalam satu teks).

### `GET /api/forecast/history`
`{ count, storage_source: "supabase"|"local_fallback", data: [run, ...] }`.

### `POST /api/forecast/history`
Menyimpan satu hasil prediksi. Body: `horizon_months` (3/6/9/12), `what_if_pct`, `total_projected_revenue`, `avg_monthly_revenue`, `estimated_total_po`, `estimated_dp_inflow`, `ai_analysis` (string, opsional), `items[]` (wajib tidak kosong; bentuk sama seperti `predictions[]`). `201` → `data` = run tersimpan; `notice` bila memakai penyimpanan lokal.

---

## 8. Checklist integrasi
1. Panggil backend **hanya dari server Next.js** (proxy) dengan `X-API-Key`; jangan dari browser.
2. Tangani `401` (kunci/sesi) dan `429` (baca `Retry-After`) dengan pesan yang jelas.
3. Tampilkan `errors[]` dari `400` per baris, dan `message` dari `fail`/`error` apa adanya.
4. Beri state loading/timeout panjang pada endpoint `/ai/*` dan `/api/forecast/analyze`.
5. Untuk `ai/chat`, kirim seluruh riwayat dengan format `{ role: "user"|"assistant", text }`.
