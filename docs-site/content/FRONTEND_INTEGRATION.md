# Integrasi Front-end (Next.js `sultannn30/capstone-project`) ↔ Backend KriyaTrack API

Memetakan model data dan alur front-end **KriyaTrack (Next.js 16, chiessewby)** ke kontrak backend ([API.md](API.md)).

> **Status:** front-end sudah memanggil backend lewat proxy Next.js untuk health, daftar/detail/buat order, dan ubah status/pelunasan. Edit order, hapus order, dan login (`/api/v1/auth/*`) tersedia di backend dan siap disambungkan. Dokumen ini adalah panduan integrasinya.

## Keputusan yang sudah diambil

| Topik | Keputusan | Dampak |
|---|---|---|
| Kategori produk | **Mengikuti front-end: kategori = nama produk** | Backend memakai `product_name` sebagai kategori (analytics, forecast per produk, riwayat penjualan) |
| Atribut produk | Mengikuti front-end: `size`, `color`, `notes` | Backend menerima & mengembalikan field ini; disimpan di `custom_spec` (`"M · Sage \| catatan"`), **tanpa migrasi database** |
| Alamat pengiriman | Mengikuti front-end (diisi dari catatan, boleh kosong) | `shipping_address` opsional |
| Status | Mengikuti front-end: 5 status termasuk `Selesai` | Backend mendukung `Selesai`; "aktif" = bukan `Selesai` |
| Batch Open PO | **Dikelola backend** (`/api/v1/batches` + `/api/v1/public/batches`, tabel Supabase `batches`) | Semula di Next.js; dipindah karena `.data/batches.json` tidak persisten di Vercel. Lihat bagian 4 |
| Form publik | Halaman form tetap di Next.js; pesanan dikirim ke `POST /api/v1/orders` | Harga dari `products[].price` batch; jawaban batch masuk `notes` |
| Login | **Backend menyediakan login Supabase Auth** (`/api/v1/auth/*`); penyimpanan sesi (cookie) tetap di Next.js | Semula mengikuti front-end, lalu diubah atas permintaan FE. Lapis 1: `X-API-Key`; lapis 2 (opsional, `AUTH_REQUIRED=true`): Bearer token admin (bagian 4) |

---

## 1. Konfigurasi koneksi & perlindungan

**Prinsip:** browser **tidak pernah** memanggil backend langsung. Browser memanggil Route Handler Next.js (`/api/backend/...`) yang memeriksa cookie sesi login, lalu meneruskan ke backend dengan kunci rahasia (dan Bearer token pengguna bila `AUTH_REQUIRED=true`). Kunci hanya ada di server Next.js.

```
Browser ──cookie sesi──▶ Next.js /api/backend/* ──X-API-Key──▶ Backend KriyaTrack
```

Backend `.env`:
```
API_KEY=<kunci acak ≥ 24 karakter>
FRONTEND_URL=https://<front-end>.vercel.app      # tidak lagi krusial (tidak ada panggilan browser→backend)
AUTH_REQUIRED=false
PORT=4000                                         # lokal: Next.js dev memakai 3000
```
Front-end `.env` (**tanpa** `NEXT_PUBLIC_`, jangan pernah diekspos ke klien):
```
BACKEND_URL=https://<backend-publik>
BACKEND_API_KEY=<nilai yang sama dengan API_KEY backend>
```
Di Vercel, isi keduanya di Project Settings → Environment Variables.

Perilaku backend:
| Kondisi | Hasil |
|---|---|
| Tanpa/salah `X-API-Key` pada orders, analytics, predictions, ai, `/api/forecast*` | `401` |
| Terlalu banyak permintaan | `429` + header `Retry-After` (umum 120/menit/IP, AI 20/menit/IP) |
| `GET /api/v1/health` tanpa kunci | hanya `{status:"ok"}`; detail konfigurasi hanya bila kunci valid |
| `NODE_ENV=production` tanpa `API_KEY` dan `AUTH_REQUIRED` | **server menolak start** (`ALLOW_INSECURE=true` hanya untuk uji sementara) |

### Kode untuk repo Next.js

`lib/server/backend.ts` — klien server-only:
```ts
const BASE = process.env.BACKEND_URL;
const KEY = process.env.BACKEND_API_KEY;

export async function backendFetch(path: string, init: RequestInit = {}) {
  if (!BASE || !KEY) throw new Error("BACKEND_URL / BACKEND_API_KEY belum diatur");
  return fetch(`${BASE.replace(/\/$/, "")}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init.headers, "X-API-Key": KEY },
    cache: "no-store",
  });
}
```

`app/api/backend/[...path]/route.ts` — proxy terautentikasi (memakai logika sesi yang sudah ada):
```ts
import { NextResponse, type NextRequest } from "next/server";
import { isValidSession, SESSION_COOKIE } from "@/features/auth/lib/session";
import { backendFetch } from "@/lib/server/backend";

// Hanya path ini yang boleh diteruskan.
const ALLOWED = /^(v1\/(orders|analytics|predictions|ai)|forecast)(\/|$)/;

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  if (!isValidSession(req.cookies.get(SESSION_COOKIE)?.value)) {
    return NextResponse.json({ status: "fail", message: "Belum login" }, { status: 401 });
  }
  const { path } = await ctx.params;
  const rest = path.join("/");
  if (!ALLOWED.test(rest)) {
    return NextResponse.json({ status: "fail", message: "Endpoint tidak diizinkan" }, { status: 404 });
  }
  const body = ["GET", "HEAD"].includes(req.method) ? undefined : await req.text();
  const res = await backendFetch(`/api/${rest}${req.nextUrl.search}`, { method: req.method, body });
  return new NextResponse(await res.text(), {
    status: res.status,
    headers: { "Content-Type": "application/json" },
  });
}
export { handle as GET, handle as POST, handle as PATCH };
```
Front-end lalu memanggil `fetch("/api/backend/v1/orders?include=history")`, `fetch("/api/backend/v1/ai/chat", ...)`, `fetch("/api/backend/forecast", ...)`, dan seterusnya (`/api/backend/<path setelah /api/>`). Rute `/api/batches` dan `/api/submissions` yang sudah ada tidak bentrok.

Catatan: `proxy.ts` front-end hanya melindungi **halaman**; matcher-nya tidak mencakup `/api`, makanya proxy di atas memeriksa sesi sendiri.

---

## 2. Pemetaan model `Order`

| Front-end (`Order`) | Backend (snake_case) | Catatan |
|---|---|---|
| `id` | `id` | UUID |
| `code` | `order_code` | Backend membuat `PO-YYYYMMDD-XXXX`. **Hentikan `buildOrderCode`** di klien |
| `customerName` | `customer_name` | |
| `contact` | `contact` | min 5 karakter |
| `product` | `product_name` | juga menjadi kategori |
| `size` | `size` | |
| `color` | `color` | |
| `variant` | `variant` | `"size · color"` (dihitung server) |
| `notes` | `notes` | maks 500 karakter |
| `quantity` | `quantity` | front-end membatasi 1–50; backend hanya ≥ 1 |
| `unitPrice` | `unit_price` | |
| `dp` | **`paid_amount`** | Total yang sudah dibayar. **Bukan** `dp_amount` (DP awal, tidak berubah setelah order dibuat) |
| *(dihitung `orderTotal`)* | `total_price` | |
| *(dihitung `remainingBalance`)* | `remaining_amount` | Selalu sama dengan `total_price − paid_amount` |
| `shippingAddress` | `shipping_address` | boleh kosong |
| `status` | `status` | `DP · Produksi · Pelunasan · Siap Kirim · Selesai` |
| `createdAt`, `updatedAt` | `created_at`, `updated_at` | ISO 8601 |
| `history[]` | `status_logs[]` | Tersedia di daftar via `?include=history`, dan di detail |
| `session` | — | Label tampilan, tetap konstanta di front-end |
| `batch` | — | Ditangani Next.js + Supabase (bagian 4) |
| `proofImage` | — | Tidak didukung backend |

### Adapter
```ts
// features/orders/lib/api-adapter.ts
import type { Order, OrderStatus } from "@/shared/types";

type ApiOrder = {
  id: string; order_code: string; customer_name: string; contact: string;
  product_name: string; size: string; color: string; variant: string; notes: string;
  quantity: number; unit_price: number; paid_amount: number;
  shipping_address: string; status: OrderStatus; created_at: string; updated_at: string;
  status_logs?: { new_status: OrderStatus; created_at: string; note: string }[];
};

export const fromApi = (o: ApiOrder): Order => ({
  id: o.id, code: o.order_code, session: "",
  customerName: o.customer_name, contact: o.contact,
  product: o.product_name, size: o.size, color: o.color, variant: o.variant,
  quantity: o.quantity, unitPrice: o.unit_price, dp: o.paid_amount,
  shippingAddress: o.shipping_address, notes: o.notes || undefined,
  status: o.status, createdAt: o.created_at, updatedAt: o.updated_at,
  history: (o.status_logs ?? []).map((l) => ({
    status: l.new_status, at: l.created_at, note: l.note,
  })),
});

// CreateOrderInput -> body POST /api/v1/orders  (satu request per kartu item)
export const toCreateBody = (i: {
  customerName: string; contact: string; product: string; size: string; color: string;
  quantity: number; unitPrice: number; dp: number; shippingAddress: string; notes?: string;
}) => ({
  customer_name: i.customerName, contact: i.contact, product_name: i.product,
  size: i.size, color: i.color, notes: i.notes ?? "",
  quantity: i.quantity, unit_price: i.unitPrice, dp_amount: i.dp,
  shipping_address: i.shippingAddress,
});
```

---

## 3. Pemetaan halaman → endpoint

Semua path di bawah dipanggil browser lewat proxy: `GET /api/v1/orders` → `fetch("/api/backend/v1/orders")`; `/api/forecast` → `fetch("/api/backend/forecast")`.

| Halaman / aksi front-end | Endpoint backend |
|---|---|
| `/pesanan`, `/riwayat`, `/pelacakan` (daftar) | `GET /api/v1/orders?include=history` — satu panggilan sudah membawa riwayat untuk alert umur pesanan. Filter tanggal, urutan, paginasi, dan pemisahan aktif/selesai (`status === "Selesai"`) tetap di klien |
| `/pelacakan/[id]` | `GET /api/v1/orders/:id` |
| `/pesanan/baru` | `POST /api/v1/orders` — **satu request per kartu item** |
| Edit detail pesanan | `PATCH /api/v1/orders/:id` (field camelCase → snake_case seperti tabel pemetaan; hanya kirim yang berubah) |
| Hapus / batalkan pesanan | `DELETE /api/v1/orders/:id` (tambah `?force=true` bila status `Selesai`) |
| Maju status | `PATCH /api/v1/orders/:id/status` `{ "status": "<berikutnya>" }` |
| Catat pelunasan / isi nominal DP | `PATCH .../status` `{ "status": <status saat ini>, "additional_payment": N }` (status sama diizinkan). Setelah sukses, `paid_amount` bertambah N |
| Ke `Siap Kirim` / `Selesai` | Backend menolak (400) selama `remaining_amount > 0` — sama dengan aturan klien |
| Chat AI melayang | `POST /api/v1/ai/chat` `{ messages: [{ role: "user"\|"assistant", text }] }` → `data.reply`. Format pesan persis seperti `AiMessage` front-end (field `id`/`at` diabaikan) |
| Ringkasan Analitik AI | `POST /api/v1/ai/analyze-forecast` |
| Estimasi harga/DP pesanan custom | `POST /api/v1/ai/estimate-order` (hasil berupa saran untuk mengisi form) |

Untuk semua endpoint AI: timeout klien ≥ 90 detik, render `reply` chat sebagai Markdown (sanitasi), dan tangani `502` "sibuk atau kuota habis" dengan tombol coba lagi (model gratis dibatasi sementara). Detail lengkap di [API.md](API.md) bagian 6.
| Dashboard KPI / proyeksi | Bisa tetap lokal; opsional `GET /api/v1/analytics/overview`, `POST /api/v1/predictions/compare`, `POST /api/forecast` |

`400` validasi menyertakan `errors[]` dan `fields{}` (pesan per field, mis. `fields.contact`); `message` siap ditampilkan. Detail dan contoh ada di [API.md](API.md).


### Hapus pesanan (`DELETE`)

Hapus di **backend dulu**, baru dari tampilan lokal. Bila hanya dihapus lokal, pesanan muncul lagi saat daftar dibaca ulang dari `GET /orders`.

| Respons backend | Tindakan FE |
|---|---|
| `200` | Hapus dari state lokal |
| `404` | Hapus dari state lokal (sudah tidak ada di backend) |
| `409` (status `Selesai`) | Minta konfirmasi khusus; bila setuju ulangi dengan `?force=true` |
| `401` / `429` / `5xx` | **Jangan** hapus lokal; tampilkan error dan biarkan pengguna mencoba lagi |

```ts
// features/orders/lib/api.ts
export async function deleteOrder(id: string, force = false) {
  const res = await fetch(`/api/backend/v1/orders/${id}${force ? "?force=true" : ""}`, {
    method: "DELETE",
  });
  if (res.ok || res.status === 404) return { ok: true as const };
  const json = await res.json().catch(() => ({}));
  return { ok: false as const, status: res.status, message: json.message ?? "Gagal menghapus pesanan" };
}
```
```ts
// handler tombol hapus pada halaman detail
const r = await deleteOrder(order.id);              // pakai id (UUID), bukan order_code
if (r.ok) removeFromStore(order.id);                // baru hapus lokal
else if (r.status === 409 && confirm("Pesanan Selesai. Hapus permanen?")) {
  const f = await deleteOrder(order.id, true);
  if (f.ok) removeFromStore(order.id); else toast.error(f.message);
} else toast.error(r.message);
```
- Proxy `app/api/backend/[...path]/route.ts` harus mengekspor `DELETE` dan `PATCH`: `export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };`
- Setelah pesanan dibaca dari backend, hapus data pesanan lama di `localStorage` agar sync tidak menghidupkan kembali data lama.
- Hapus bersifat **permanen** dan ikut menghapus riwayat status; beri konfirmasi di UI sebelum memanggil.

---

## 4. Catatan penting & risiko

### Batch Open PO dan form publik

**Batch kini dikelola backend** (kontrak lengkap di [API.md](API.md) bagian 3b). Ini mengubah keputusan awal ("batch di Next.js") karena `.data/batches.json` tidak persisten di Vercel serverless. Pesanan tetap lewat `/api/v1/orders`.

**Panduan lengkap dengan kode siap tempel (proxy batch, route submit, anti-spam, daftar periksa): [ADAPTASI_BATCH_FORM.md](ADAPTASI_BATCH_FORM.md).**

**Yang dilakukan FE**
1. Ubah route internal menjadi **proxy** ke backend (`backendFetch`), lalu hapus `.data/batches.json`:

| Route FE | Backend |
|---|---|
| `GET /api/batches` (`?status=`, `?search=`) | `GET /api/v1/batches` |
| `GET /api/batches/[id]` (id atau slug) | `GET /api/v1/batches/{idOrSlug}` |
| `POST /api/batches` | `POST /api/v1/batches` |
| `PATCH /api/batches/[id]` | `PATCH /api/v1/batches/{idOrSlug}` |
| `DELETE /api/batches/[id]` | `DELETE /api/v1/batches/{idOrSlug}` |
| Halaman publik `/form` (daftar) | `GET /api/v1/public/batches` |
| Halaman publik `/form` (detail) | `GET /api/v1/public/batches/{slug}` |

2. **Halaman publik wajib memakai `/public/batches`** (hanya `open`, draft tidak pernah bocor). Route admin memakai `/batches` (semua status) dan tetap dijaga sesi login di proxy.
3. Pemetaan field: judul → `title`, slug → `slug`, tenggat → `deadline` (`YYYY-MM-DD`), status → `status`, produk → `products[]` (`id`, `name`, `price`, `sizes[]`, `colors[]`), field form → `fields[]` (`id`, `label`, `type`, `required`, `options[]`). Kirim kembali `id` produk dan field yang sama pada setiap `PATCH`.
4. Slug bentrok dijawab `409`: tampilkan pesannya agar pemilik mengganti slug (tidak ada suffix otomatis).
5. Pesanan dari form publik: per item kirim `POST /api/v1/orders` dengan `unit_price` dari `products[].price`; jawaban field digabung ke `notes` (maks 500 karakter).
6. Gunakan `id`/`order_code` dari respons `201` sebagai tanda pesanan tersimpan. Backend tidak punya idempotency key; pencegahan duplikat adalah tugas Next.js.

**Syarat di sisi server (pemilik backend):** jalankan `supabase/batches_schema.sql` sekali di Supabase SQL Editor. Sebelum itu endpoint batch membalas `503`.

**Peringatan sebelum `AUTH_REQUIRED=true` dinyalakan:** `POST /api/v1/orders` dari form publik tidak membawa token pengguna dan akan ditolak `401`. Keputusan untuk jalur pesanan publik (mis. endpoint khusus yang hanya menerima `X-API-Key`) harus diambil lebih dulu.

### Kontrak autentikasi/admin
Backend kini menyediakan login pengguna lewat Supabase Auth: `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `GET /api/v1/auth/me`, `POST /api/v1/auth/logout` (kontrak lengkap, contoh, dan tabel 401/403 di [API.md](API.md) bagian 1b). Dua lapis tetap berlaku:
- `X-API-Key` (server Next.js ke backend) — wajib di semua endpoint, termasuk `/auth/*`.
- `Authorization: Bearer <access_token>` milik akun **admin** — wajib di endpoint orders/analytics/predictions/ai/forecast **hanya bila server menyalakan `AUTH_REQUIRED=true`**. Sebelum itu, endpoint tersebut cukup `X-API-Key`, sehingga FE dapat bermigrasi bertahap.

Penyimpanan token di FE: simpan `access_token`/`refresh_token` di **cookie `HttpOnly` + `Secure` + `SameSite=Lax` yang diset oleh Route Handler Next.js**, jangan `localStorage`. Proxy `/api/backend/*` membaca cookie itu dan meneruskannya sebagai header `Authorization`. Bila backend membalas `401` token kedaluwarsa, proxy memanggil `/auth/refresh` sekali, memperbarui cookie, lalu mengulang permintaan.

Ubah proxy di atas: tambahkan `v1/auth` pada `ALLOWED` dan teruskan header:
```ts
const ALLOWED = /^(v1\/(auth|orders|analytics|predictions|ai)|forecast)(\/|$)/;
// ...
const token = req.cookies.get("kt_access")?.value;           // nama cookie bebas
const headers = token ? { Authorization: `Bearer ${token}` } : {};
const res = await backendFetch(`/api/${rest}${req.nextUrl.search}`, { method: req.method, body, headers });
// export juga DELETE: export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
```
Endpoint publik (form submit, batch publik) berada di Next.js dan tidak memakai token ini. Variabel `TEST_USER_EMAIL`/`TEST_USER_PASSWORD_HASH` (login sementara di FE) tidak lagi diperlukan setelah login memakai `/auth/login`.

**Akun untuk tes login:** dibuat di Supabase Auth dengan `node scripts/create-user.mjs <email> [password] [--role=admin|user]` (dijalankan pemilik backend; kredensial diberikan lewat pesan privat, tidak ditulis di repo). Sebelum produksi, hapus akun tes dan buat akun pemilik dengan peran `admin`.

**Catatan refresh:** setiap `/auth/refresh` menerbitkan refresh token baru; simpan yang baru. Supabase masih menerima token lama dalam jeda singkat (reuse interval, bawaan 10 detik), jadi dua tab yang me-refresh bersamaan tidak saling memutus sesi.

**Alur 401 di proxy:** `401` token kedaluwarsa → panggil `/auth/refresh` sekali → ulangi permintaan; bila refresh juga `401` → hapus cookie dan arahkan ke login. `401` "API key tidak valid" adalah masalah konfigurasi, bukan sesi.

### Status fitur AI
Fitur AI **aktif** di backend (`ai_configured: true`, model gratis). `503` hanya muncul bila `OPENROUTER_API_KEY` belum diisi di server (cek `ai_configured` di health dengan kunci); sembunyikan/nonaktifkan fitur AI di UI saat `false`. `502` "sibuk atau kuota habis" bersifat sementara (batas model gratis). Analisis forecast memakai data seed selama `historical_sales` kosong.

### Perlindungan backend
Keamanan berlapis:
- **Next.js** memastikan hanya pengguna yang sudah login yang bisa lewat proxy `/api/backend/*`.
- **Backend (lapis 1)** hanya melayani pemegang `API_KEY` (server Next.js), sehingga memanggil URL backend langsung tanpa kunci selalu `401`.
- **Backend (lapis 2, opsional)** dengan `AUTH_REQUIRED=true` juga memverifikasi Bearer token Supabase dan peran `admin` (`401`/`403`).

Keterbatasan yang perlu diketahui:
- Selama `AUTH_REQUIRED=false`, semua pengguna yang login berbagi satu kunci dan backend tidak membedakan pengguna. Nyalakan `AUTH_REQUIRED=true` (di Railway) hanya **setelah** FE mengirim Bearer token, kalau tidak semua endpoint data membalas `401`.
- Cookie sesi lama front-end bernilai tetap dan dapat ditebak (`kriyatrack_session = <email pemilik>`; lihat `session.ts`). Ganti dengan token dari `/auth/login` (disimpan di cookie HttpOnly) sebelum produksi.
- Kredensial demo di README front-end (`chiessewby2026`) tidak boleh dipakai di produksi.
- Jangan pernah memberi prefix `NEXT_PUBLIC_` pada `BACKEND_API_KEY`, dan rotasi kunci bila pernah bocor (ganti di Vercel dan backend, lalu redeploy).

### Perbedaan kecil lain
- **Kode PO:** gunakan `order_code` dari backend (format berbeda dari `PO-2026-001`).
- **Kategori = nama produk:** nama produk yang bervariasi akan menjadi kategori terpisah. Jaga konsistensi nama (pakai katalog/batch).
- **`proofImage`** tidak disimpan backend; bukti pembayaran tetap di sisi Next.js.
- **Maks 50 pcs per item** hanya divalidasi front-end.
- **Chat AI** backend membaca data dari Supabase. Selama pesanan masih di `localStorage`, AI tidak melihatnya — sambungkan data pesanan lebih dulu.

---

## 5. Urutan pengerjaan
1. Buat `API_KEY`, deploy backend dengan `API_KEY` terisi (server menolak start di produksi tanpa perlindungan).
2. Front-end: `BACKEND_URL` + `BACKEND_API_KEY`, `lib/server/backend.ts`, route proxy `/api/backend/[...path]`.
3. Front-end: `api-adapter.ts`, ganti `orders-store.ts` (localStorage) dengan panggilan ke proxy — baca dulu, lalu tulis.
4. Teruskan pengajuan form publik ke `POST /api/v1/orders` lewat `backendFetch` (server-side).
5. Sambungkan chat AI dan ringkasan analitik.
6. Perkuat cookie sesi front-end sebelum produksi.
