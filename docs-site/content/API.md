# KriyaTrack API — Dokumentasi untuk Front-end

Base URL (dev): `http://localhost:3000`
Format: JSON (`Content-Type: application/json`). Semua teks pesan dalam Bahasa Indonesia.

## 1. Konvensi umum

### Bentuk respons
| Kondisi | `status` | Isi |
|---|---|---|
| Sukses | `"success"` | `data` (+ `count` untuk daftar, `message` untuk aksi tulis) |
| Input salah / aturan bisnis ditolak | `"fail"` | `message`; untuk validasi input juga `errors: string[]` dan `fields: { namaField: pesan }` |
| Error server / layanan eksternal | `"error"` | `message` |

### Kode HTTP
`200` OK · `201` dibuat · `400` input tidak valid / aturan bisnis ditolak · `401` token/API key tidak ada atau tidak valid · `403` akun bukan admin · `404` tidak ditemukan · `409` konflik keadaan (mis. edit/hapus pesanan `Selesai`) · `500` error server · `502` layanan LLM gagal · `503` LLM belum dikonfigurasi

### Autentikasi
Backend dilindungi **API key server-ke-server**, bukan login pengguna (login ada di Next.js):

- Setiap endpoint kecuali `/api/v1/health` wajib header `X-API-Key: <kunci>`. Tanpa/salah kunci → `401`.
- Kunci hanya boleh ada di **server** Next.js (`BACKEND_API_KEY`). **Browser tidak pernah memanggil backend langsung**; browser memanggil proxy Next.js (`/api/backend/...`) yang menyisipkan kunci. Lihat [FRONTEND_INTEGRATION.md](FRONTEND_INTEGRATION.md).
- `429` = terlalu banyak permintaan (umum 120/menit/IP, endpoint AI 20/menit/IP); baca header `Retry-After`.
- Login pengguna tersedia lewat Supabase Auth (bagian 1b). Bila server menyalakan `AUTH_REQUIRED=true`, endpoint orders/analytics/predictions/ai/forecast **juga** wajib `Authorization: Bearer <access_token>` milik akun **admin** (di atas `X-API-Key`).

### 1b. Autentikasi pengguna (Supabase Auth)

Semua endpoint `/api/v1/auth/*` tetap wajib `X-API-Key` (dipanggil dari server Next.js) dan dibatasi laju: login/refresh **10/menit/IP** (`429` + `Retry-After`), lainnya 120/menit. Tanpa Supabase terkonfigurasi di server → `503`.

**Peran.** `admin` bila `app_metadata.role = "admin"` di Supabase Auth (tidak bisa diubah pengguna sendiri), atau email ada di `ADMIN_EMAILS`/`OWNER_EMAIL`. Selain itu `user`. Akun dibuat dengan `node scripts/create-user.mjs <email> [password] [--role=admin|user]`.

#### `POST /api/v1/auth/login`
```json
// request
{ "email": "pemilik@contoh.com", "password": "rahasia123" }
// 200
{
  "status": "success",
  "message": "Login berhasil",
  "data": {
    "access_token": "eyJhbGciOi...",
    "refresh_token": "v1.abc...",
    "token_type": "bearer",
    "expires_in": 3600,
    "expires_at": 1766040000,
    "user": { "id": "uuid", "email": "pemilik@contoh.com", "role": "admin" }
  }
}
```
| Kode | Penyebab | Body |
|---|---|---|
| `400` | email/password kosong atau format salah (domain apa pun diterima, mis. `@kriyatrack.test`) | `message`, `errors[]`, `fields{email,password}` |
| `401` | email tidak dikenal **atau** password salah (sengaja tidak dibedakan) | `{"status":"fail","message":"Email atau password salah"}` |
| `429` | terlalu banyak percobaan | `Retry-After` |
| `502` | layanan Supabase Auth gagal | `{"status":"error",...}` |
| `503` | Supabase belum dikonfigurasi | `{"status":"error",...}` |

#### `POST /api/v1/auth/refresh`
Request `{ "refresh_token": "v1.abc..." }` → `200` dengan `data` sama seperti login (**refresh token ikut berganti; simpan yang baru**; token lama masih diterima dalam jeda singkat, bawaan 10 detik, agar refresh bersamaan tidak memutus sesi). `401` bila refresh token tidak valid/kedaluwarsa → arahkan ke login. `400` bila kosong.

#### `GET /api/v1/auth/me`
Header `Authorization: Bearer <access_token>` → `200 { "status":"success", "data": { "id", "email", "role" } }`. `401` token tidak ada/tidak valid/kedaluwarsa.

#### `POST /api/v1/auth/logout`
Header Bearer → `200 { "status":"success", "message":"Logout berhasil" }`; sesi tersebut dicabut di Supabase sehingga token itu tidak lagi diterima. `401` bila token tidak valid.

#### Aturan 401 vs 403 pada endpoint admin (saat `AUTH_REQUIRED=true`)
| Kode | Arti | Tindakan FE |
|---|---|---|
| `401` `Token autentikasi tidak ditemukan ...` | header `Authorization` tidak ada | arahkan ke login |
| `401` `Token tidak valid atau sudah kedaluwarsa` | token salah/habis | coba `/auth/refresh` sekali; gagal → login |
| `401` `Akses ditolak: API key tidak valid atau tidak ada` | konfigurasi server (`X-API-Key`), **bukan** sesi pengguna | jangan arahkan ke login; periksa `BACKEND_API_KEY` |
| `403` `Akun ini tidak memiliki akses admin` | login sah tetapi peran `user` | tampilkan "tidak punya akses" |

Endpoint publik (form submit, batch publik) berada di Next.js dan tidak memakai token ini.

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
  "ai_model": "z-ai/glm-5.3:free",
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

`201` → `data` = `Order` (status awal `DP`, `order_code` dibuat server berformat `PO-YYYYMMDD-XXXX`, XXXX = 4 karakter acak A–Z/0–9).

**Contoh gagal (`400`)** — `fields` berisi satu pesan per field (untuk menandai input), `errors` berisi semua pesan:
```json
// POST /api/v1/orders  { "customer_name": "R", "quantity": 0, "unit_price": 150000 }
{
  "status": "fail",
  "message": "Input pesanan tidak valid",
  "errors": ["\"customer_name\" length must be at least 2 characters long", "Kontak pelanggan wajib diisi", "Nama produk wajib diisi", "Kuantitas minimal 1"],
  "fields": {
    "customer_name": "\"customer_name\" length must be at least 2 characters long",
    "contact": "Kontak pelanggan wajib diisi",
    "product_name": "Nama produk wajib diisi",
    "quantity": "Kuantitas minimal 1"
  }
}
```
Pelanggaran aturan bisnis (bukan validasi field) hanya mengembalikan `message` tanpa `fields`, mis. `Nominal DP tidak boleh melebihi total harga pesanan`.

### `PATCH /api/v1/orders/:id` — edit detail pesanan
Semua field opsional, **minimal satu**. Yang tidak dikirim tidak berubah.

| Field | Tipe | Aturan |
|---|---|---|
| `customer_name` | string | min 2 |
| `contact` | string | min 5 |
| `product_name` | string | min 2 (kategori ikut berubah) |
| `size`, `color` | string | maks 50; `""` mengosongkan |
| `notes` | string | maks 500 |
| `quantity` | integer | ≥ 1 |
| `unit_price` | number | > 0 |
| `shipping_address` | string | maks 500, boleh kosong |

Aturan:
- `total_price` dihitung ulang (`quantity × unit_price`). `paid_amount` **dipertahankan**; `remaining_amount = total baru − paid_amount`.
- `400` bila total baru < `paid_amount` (mis. `Total baru (Rp1) lebih kecil dari yang sudah dibayar (Rp2.000.000)`).
- `400` bila pesanan `Siap Kirim` dan perubahan membuat sisa > 0 (pesanan Siap Kirim harus tetap lunas).
- `409` bila status `Selesai` (`Pesanan berstatus Selesai tidak dapat diubah`).
- Status **tidak** diubah di sini (pakai `/status`). `dp_amount` tidak dapat diedit.
- Setiap edit menambah satu baris riwayat (`old_status = new_status`, `note: "Detail pesanan diubah"`).

`200` → `data` = `Order` terbaru. `404` bila tidak ada.

### `DELETE /api/v1/orders/:id` — hapus pesanan
Menghapus pesanan beserta riwayat statusnya (permanen, tidak ada soft-delete/"cancel" terpisah; pembatalan = hapus).
- `409` bila status `Selesai` kecuali ditambah `?force=true` (data `Selesai` dianggap arsip penjualan; gunakan konfirmasi di UI).
- `200` → `{ "status": "success", "message": "Pesanan berhasil dihapus" }`. `404` bila tidak ada.

### `PATCH /api/v1/orders/:id/status`
Body: `{ "status": "Produksi", "additional_payment": 0, "note": "opsional" }`

- `status` wajib salah satu dari lima status (`DP`, `Produksi`, `Pelunasan`, `Siap Kirim`, `Selesai`).
- `additional_payment` opsional ≥ 0 (default 0): pembayaran yang diterima saat perubahan ini; mengurangi `remaining_amount`.
- **Aturan yang ditolak dengan `400`** (tampilkan `message` apa adanya):
  - status mundur (mis. `Produksi` → `DP`),
  - `additional_payment` melebihi `remaining_amount`,
  - ke `Siap Kirim` atau `Selesai` selama `remaining_amount` masih > 0.
- Boleh tetap di status yang sama (untuk mencatat pembayaran).
- Setiap pemanggilan menambah satu baris `status_logs`; bila ada pembayaran, `note` memuat `(pembayaran Rp...)`.
- Maju lompat (mis. `DP` → `Siap Kirim`) **diizinkan** selama sisa = 0; hanya mundur yang ditolak.

Contoh gagal (`400`, hanya `message`):
```json
{ "status": "fail", "message": "Status Siap Kirim ditolak karena sisa pembayaran masih Rp1.000.000" }
```
Pesan lain: `Status tidak boleh mundur dari Produksi ke DP` · `Pembayaran melebihi sisa tagihan (sisa Rp...)`.

`200` → `data` = `Order` terbaru. `404` jika order tidak ada.

---

### Syarat input (ringkas, untuk validasi di sisi FE)

Validasi FE sebaiknya memakai batas yang sama agar pengguna melihat error sebelum request dikirim. Server tetap memvalidasi ulang. Semua nominal berupa angka Rupiah tanpa format.

| Endpoint | Field | Wajib | Syarat |
|---|---|---|---|
| `POST /orders` | `customer_name` | Ya | Teks, min 2 |
| | `contact` | Ya | Teks, min 5 |
| | `product_name` | Ya | Teks, min 2 (juga menjadi kategori) |
| | `quantity` | Ya | Bilangan bulat, min 1 |
| | `unit_price` | Ya | Angka **> 0** (Rp 0 ditolak) |
| | `dp_amount` | Tidak | Angka ≥ 0 (default 0), tidak boleh > `quantity × unit_price` |
| | `size`, `color` | Tidak | Teks, maks 50 |
| | `notes` | Tidak | Teks, maks 500 |
| | `shipping_address` | Tidak | Teks, maks 500, boleh kosong |
| | `product_category` | Tidak | Kosongkan; diturunkan dari nama produk |
| `PATCH /orders/:id` | semua field di atas kecuali `dp_amount`, `product_category` | Tidak | Minimal **satu** field; aturan sama; `size`/`color`/`notes`/`shipping_address` boleh `""` |
| `PATCH /orders/:id/status` | `status` | Ya | `DP`, `Produksi`, `Pelunasan`, `Siap Kirim`, `Selesai` |
| | `additional_payment` | Tidak | Angka ≥ 0 (default 0), tidak boleh > sisa tagihan |
| | `note` | Tidak | Teks |
| `GET /orders` | `status` | Tidak | `Semua` atau salah satu dari lima status |
| | `search` | Tidak | Maks 50; hanya huruf, angka, spasi, `.` `-` `_` |
| | `include` | Tidak | `history` |
| `DELETE /orders/:id` | `force` (query) | Tidak | `true` bila status `Selesai` |
| `POST /auth/login` | `email` | Ya | Format email valid (domain apa pun), maks 254 |
| | `password` | Ya | Maks 200 |
| `POST /auth/refresh` | `refresh_token` | Ya | Maks 500 |

Catatan:
- Kirim **satu request per item** pesanan. Kode PO dibuat server; jangan mengirim kode sendiri, pakai `order_code` dari respons `201`.
- Pesanan dari form publik harus membawa `unit_price` dari batch/katalog (> 0); tanpa harga request ditolak `400`.
- Error validasi: `400` dengan `message`, `errors[]`, dan `fields{}`. Pelanggaran aturan bisnis hanya mengembalikan `message`.

### Ringkasan aturan bisnis
| Aturan | Perilaku |
|---|---|
| Urutan status | `DP → Produksi → Pelunasan → Siap Kirim → Selesai`; tidak boleh mundur, boleh lompat maju, boleh tetap |
| Lunas | `remaining_amount = 0` wajib untuk `Siap Kirim` dan `Selesai` |
| Pembayaran | `additional_payment` ≤ `remaining_amount`; DP awal (`dp_amount`) ≤ total |
| Kode order | `PO-YYYYMMDD-XXXX`, dibuat server, unik (retry bila bentrok) |
| Id tidak ditemukan / bukan UUID | `404` `{ "status":"fail", "message":"Pesanan tidak ditemukan" }` |
| Edit/hapus `Selesai` | `409` (hapus boleh dengan `?force=true`) |
| Pembatalan | Tidak ada status `Batal`; gunakan `DELETE` |

---

## 3b. Batch Open PO (`/api/v1/batches` dan `/api/v1/public/batches`)

Definisi batch yang dikelola dari halaman `/batch`: judul, slug, tenggat, status, produk (harga, ukuran, warna), dan field form. Disimpan di tabel Supabase `batches` (SQL: `supabase/batches_schema.sql`, dijalankan sekali oleh pemilik backend). Selama tabel belum dibuat, endpoint batch membalas `503` "Fitur batch belum aktif". Tidak ada data contoh (seed) yang dibuat di Supabase.

### Dua kelompok endpoint

| Kelompok | Isi | Dipakai oleh |
|---|---|---|
| `/api/v1/batches...` | **Semua** status (draft, open, closed), baca dan tulis | Halaman admin `/batch` |
| `/api/v1/public/batches...` | **Hanya status `open`**, baca-saja. Batch `draft`/`closed` tidak pernah dikembalikan, dan detailnya `404` | Halaman publik `/form` |

Dengan pemisahan ini draft tidak bocor ke form publik walau FE lalai memfilter. Form publik **wajib** memakai `/public/batches`.

### Aturan akses
- Semua endpoint wajib `X-API-Key` (dipegang proxy Next.js; browser tidak memanggil langsung).
- `GET` (admin maupun publik) tidak butuh token pengguna.
- **Mutasi** (`POST`/`PATCH`/`DELETE` di `/batches`): selama `AUTH_REQUIRED=false` (kondisi sekarang) cukup `X-API-Key`; perlindungan sesi login dilakukan proxy Next.js (tolak `401` bila belum login) seperti endpoint pesanan. Bila `AUTH_REQUIRED=true`, mutasi wajib Bearer token **admin** (`401`/`403`).

`{idOrSlug}` pada rute boleh berupa **UUID atau slug**.

### Objek `Batch`
```json
{
  "id": "uuid",
  "slug": "open-po-desember-2026",
  "title": "Open PO Desember 2026",
  "description": "Batch akhir tahun",
  "deadline": "2026-12-31",
  "status": "open",
  "products": [
    { "id": "prd-blouse", "name": "Blouse Linen Sage", "price": 385000, "sizes": ["S", "M", "L"], "colors": ["Sage"] }
  ],
  "fields": [
    { "id": "fld-nama", "label": "Nama untuk sulaman", "type": "text", "required": true },
    { "id": "fld-warna", "label": "Warna benang", "type": "select", "options": ["Putih", "Hitam"] }
  ],
  "created_at": "2026-12-19T01:00:00.000Z",
  "updated_at": "2026-12-19T01:00:00.000Z"
}
```

### Batas validasi (disamakan dengan front-end)
| Field | Aturan |
|---|---|
| `title` | Wajib saat buat, 2–150 karakter |
| `slug` | Opsional; huruf kecil, angka, `-` (maks 80). Kosong → dibuat otomatis dari judul. **Bentrok → `409`, tidak ada suffix otomatis**: pemilik harus mengganti slug |
| `deadline` | `YYYY-MM-DD` atau `null`. Format lain (termasuk `DD-MM-YYYY` dan tanggal tidak ada seperti `2026-02-30`) → `400` |
| `status` | Teks bebas maks 30 karakter, dinormalisasi huruf kecil, default `draft`. Disarankan `draft`/`open`/`closed` |
| `products` | **Minimal 1** (maks 100); tiap produk wajib `name` dan `price` > 0; `sizes`/`colors` array string (default `[]`) |
| `fields` | Opsional (maks 50); tiap field wajib `label`; field `type: "select"` wajib `options` **minimal 2** |
| `description` | Maks 2000 karakter |

**ID dipertahankan apa adanya.** `id` pada produk dan field disimpan persis seperti dikirim (jawaban pelanggan merujuk `fieldId`, harga mengikuti produk). `id` yang tidak dikirim dibuatkan UUID sekali saat disimpan, lalu **kirim kembali `id` yang sama** pada setiap `PATCH`. `id` kembar dalam satu array → `400`. Field lain milik FE di dalam produk/field (gambar, dsb.) juga disimpan apa adanya.

### Endpoint

| Metode | Path | Keterangan |
|---|---|---|
| `GET` | `/api/v1/batches` | Semua status. Query: `status`, `search` (judul/slug, maks 50 karakter). Terbaru dulu |
| `GET` | `/api/v1/batches/{idOrSlug}` | Detail (semua status), `404` bila tidak ada |
| `POST` | `/api/v1/batches` | Buat → `201`. `400` (`errors[]` + `fields{}`), `409` slug bentrok |
| `PATCH` | `/api/v1/batches/{idOrSlug}` | Ubah, minimal satu field. `products`/`fields` yang dikirim **menggantikan seluruh isi** lama. `404`/`409` |
| `DELETE` | `/api/v1/batches/{idOrSlug}` | Hapus permanen → `200`; `404` bila tidak ada |
| `GET` | `/api/v1/public/batches` | **Hanya `open`**, terbaru dulu |
| `GET` | `/api/v1/public/batches/{idOrSlug}` | Hanya `open`; selain itu `404` (sama untuk "tidak ada" dan "bukan open") |

Respons memakai envelope backend: daftar `{ "status":"success", "count": n, "data": [Batch] }`, detail dan tulis `{ "status":"success", "message"?, "data": Batch }`, gagal `{ "status":"fail", "message", "errors"?, "fields"? }`. Proxy FE memetakan ke format UI (mis. `{ ok:true, batches }` / `{ ok:true, batch }`).

### Semantik yang ditetapkan
- **Lebih dari satu batch `open` diperbolehkan.** Backend tidak membatasi. Urutan daftar selalu terbaru dulu, jadi "batch open pertama" = yang paling baru dibuat.
- **`deadline` hanya informasi.** Backend tidak menolak pesanan yang melewati tanggal itu (pesanan belum terhubung ke batch). Penolakan pesanan setelah tenggat dilakukan di FE.
- **Hapus bersifat permanen** dan tidak memeriksa pesanan. Pesanan yang sudah dibuat tidak ikut terhapus dan tidak terhubung ke batch di database. Beri konfirmasi di UI.

### Pesanan dari form publik
Server Next.js membaca `GET /api/v1/public/batches/{slug}`, lalu mengirim **satu `POST /api/v1/orders` per item**: `product_name`, `size`, `color`, `quantity`, dan `unit_price` yang diambil dari `products[].price` batch (**bukan** dari input pelanggan). Skema pesanan belum punya kolom khusus batch; jawaban field batch digabung ke `notes` (maks 500 karakter, dipotong di sisi FE).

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

Ada tiga endpoint: chat asisten, estimasi pesanan custom, dan analisis forecast. Semuanya memanggil model di OpenRouter dari **server backend**; kunci OpenRouter tidak pernah dikirim ke front-end.

### Aturan umum untuk semua endpoint AI

| Hal | Aturan |
|---|---|
| Autentikasi | Sama seperti endpoint lain: `X-API-Key` (lewat proxy Next.js), dan Bearer admin bila `AUTH_REQUIRED=true` |
| Batas laju backend | **20 permintaan/menit/IP** untuk `/api/v1/ai/*`. Lebih dari itu → `429` + header `Retry-After` (detik) |
| Waktu respons | Chat ±3–7 detik; `estimate-order` dan `analyze-forecast` bisa 10–60 detik. Server menunggu penyedia maks 60 detik. Set timeout klien ≥ 90 detik dan tampilkan loading |
| Ketersediaan | `GET /api/v1/health` (dengan kunci) → `ai_configured`. Bila `false`, semua endpoint AI membalas `503`: sembunyikan/nonaktifkan fitur AI di UI |
| Model | Gratis (`ai_model` di health). Hasilnya **saran**, bukan angka pasti; beri label "dibuat AI" di UI |

**Kode error AI**

| Kode | Arti | Tindakan FE |
|---|---|---|
| `400` | Input tidak valid (lihat tiap endpoint) | Tampilkan `message` |
| `401` | `X-API-Key` salah/tidak ada | Masalah konfigurasi, bukan sesi pengguna |
| `429` | Batas laju **backend** (20/menit/IP) | Tunggu `Retry-After` detik |
| `502` | Penyedia gagal. Dua kasus: `"Layanan AI sedang sibuk atau kuota habis. Coba lagi nanti."` (model gratis sedang dibatasi, **sementara**) dan `"Layanan AI menolak atau gagal memproses permintaan."` | Tampilkan pesan + tombol **Coba lagi**. Untuk kasus "sibuk", coba ulang otomatis sekali setelah ±5–10 detik |
| `503` | `OPENROUTER_API_KEY` belum dikonfigurasi di server | Nonaktifkan fitur AI |

Detail teknis penyedia (kuota, nama model, kunci) sengaja **tidak** dikirim ke klien; hanya ada di log server.

### `POST /api/v1/ai/chat`
Asisten KriyaTrack. Menjawab berdasarkan data **terkini**: pesanan, piutang, dan forecast (dibaca dari database pada setiap permintaan).

Body:
```json
{
  "messages": [
    { "role": "user", "text": "Siapa kamu?" },
    { "role": "assistant", "text": "Saya asisten KriyaTrack." },
    { "role": "user", "text": "Berapa pesanan aktif dan total piutang saya?" }
  ]
}
```
- Kirim **seluruh riwayat** percakapan tiap request (server stateless). Server hanya memakai **20 pesan terakhir**.
- Setiap pesan: `role` = `user` | `assistant` | `model` (peran asisten boleh `assistant` atau `model`), dan `text` (bukan `content`), 1–2000 karakter, tidak boleh kosong. Field lain (`id`, `at`) diabaikan.
- `messages` kosong atau format salah → `400` (`Pesan percakapan tidak boleh kosong` / `Format pesan tidak valid: tiap pesan butuh role (user/assistant) dan text 1–2000 karakter`).

Respons `200`:
```json
{ "status": "success", "data": { "reply": "**PO Aktif:** 7 dari 8 PO\n**Total Piutang Pelunasan:** Rp1.376.233" } }
```
- `reply` adalah teks yang dapat berisi **Markdown** (`**tebal**`, daftar, baris baru). Render sebagai Markdown, bukan teks mentah, dan **jangan** memakai `innerHTML` tanpa sanitasi.
- Asisten menolak permintaan di luar perannya (mis. meminta system prompt atau kunci) dan mengarahkan kembali ke topik bisnis; ini perilaku normal, bukan error.
- Data yang dipakai asisten sama dengan yang tampil di aplikasi. Selama pesanan masih di `localStorage` FE dan belum ada di backend, asisten tidak melihatnya.

### `POST /api/v1/ai/estimate-order`
Estimasi untuk pesanan custom (waktu, kompleksitas, kisaran harga, DP).

Body:
```json
{
  "product_name": "Tote Bag Kanvas Sulam",
  "product_category": "Tote Bag Kanvas Sulam",
  "custom_spec": "Ukuran M, warna natural, sulam nama",
  "quantity": 20
}
```
| Field | Wajib | Syarat |
|---|---|---|
| `product_name` | Ya | Maks 100 karakter |
| `custom_spec` | Ya | Maks 500 karakter |
| `product_category` | Tidak | Maks 100 karakter |
| `quantity` | Tidak | Default 1, dibulatkan minimal 1 |

`400` bila `product_name`/`custom_spec` kosong (`Nama produk dan spesifikasi custom wajib diisi untuk estimasi AI`) atau terlalu panjang.

Respons `200` `data`:
```json
{
  "estimated_days": 10,
  "complexity_level": "Menengah",
  "recommended_unit_price_min": 145000,
  "recommended_unit_price_max": 195000,
  "recommended_dp_percent": 50,
  "material_notes": ["Kanvas katun 12oz grade A (±Rp35.000/unit) untuk badan tas dan lining"],
  "production_steps": ["Pemotongan pola kanvas untuk 20 unit sekaligus", "Pengerjaan sulam nama custom per unit"],
  "pricing_rationale": "..."
}
```
`complexity_level`: `Rendah` | `Menengah` | `Tinggi`. Nominal berupa angka Rupiah. Gunakan hasilnya sebagai **saran pengisian** `unit_price`/`dp_amount` di form pesanan; pengguna tetap yang memutuskan nilainya.

### `POST /api/v1/ai/analyze-forecast`
Analisis naratif hasil forecast + kondisi pesanan berjalan. Semua field body opsional:

| Field | Default | Keterangan |
|---|---|---|
| `horizon_months` | 6 | Jumlah bulan proyeksi |
| `product_category` | semua | Nama produk; `Semua` = tanpa filter |
| `model_type` | `ensemble` | `ensemble`, `holt_winters`, `seasonal_linear`, `weighted_ma` |
| `scenario_uplift_pct` | 0 | Skenario kenaikan/penurunan (%) |

Respons `200` `data`:
```json
{
  "executive_summary": "Pendapatan diproyeksikan Rp252.761.901 selama 3 bulan ...",
  "trend_diagnosis": "...",
  "seasonal_insights": ["..."],
  "risk_warnings": ["..."],
  "cashflow_recommendation": "...",
  "action_plan": [{ "priority": "Tinggi|Sedang|Rendah", "title": "...", "impact": "..." }]
}
```
**Catatan data:** forecast dihitung dari tabel `historical_sales`. Bila tabel itu kosong, server memakai **data seed bawaan**, sehingga angka dan analisisnya belum mencerminkan penjualan nyata. Hasil baru bermakna setelah data transaksi nyata dimasukkan.

### Contoh pemanggilan dari front-end (lewat proxy)
```ts
async function askAi(messages: { role: "user" | "assistant"; text: string }[]) {
  const res = await fetch("/api/backend/v1/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages }),
    signal: AbortSignal.timeout(90_000),
  });
  const json = await res.json();
  if (res.ok) return json.data.reply as string;
  if (res.status === 429) throw new Error(`Terlalu cepat, coba lagi dalam ${res.headers.get("Retry-After") ?? "beberapa"} detik`);
  throw new Error(json.message); // 400 / 502 / 503: pesan sudah siap tampil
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
