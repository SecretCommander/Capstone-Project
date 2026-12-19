# Panduan Adaptasi Front-end: Batch Open PO & Form Publik

Untuk tim FE (Next.js). Dokumen ini menjelaskan **apa yang diubah di sisi FE** agar halaman `/batch` (admin) dan `/form` (publik) memakai backend. Kontrak endpoint lengkap ada di [API.md](API.md) bagian 3b; dokumen ini berisi pemetaan, kode contoh, dan daftar periksa.

> Nama berkas, tipe, dan fungsi pada kode di bawah adalah **contoh**. Sesuaikan dengan struktur repo FE. Seluruh pemanggilan ke backend dilakukan **dari server Next.js** (Route Handler); browser tidak pernah memegang `X-API-Key`.

---

## 1. Gambaran alur

```
Admin /batch ──cookie sesi──▶ /api/batches*            ──X-API-Key──▶ /api/v1/batches*          (semua status)
Publik /form ───────────────▶ /api/public/batches*     ──X-API-Key──▶ /api/v1/public/batches*   (hanya open)
Publik /form submit ────────▶ /api/submissions         ──X-API-Key──▶ /api/v1/orders  (satu per item)
```

| Hal | Keputusan |
|---|---|
| Penyimpanan batch | Supabase (tabel `batches`) lewat backend. **Hapus `.data/batches.json`** dan semua kode baca/tulis file |
| Siapa membaca batch publik | Route publik FE → `/api/v1/public/batches` (draft/closed tidak pernah dikembalikan) |
| Siapa mengubah batch | Route admin FE (wajib sesi login) → `/api/v1/batches` |
| Harga di pesanan publik | Selalu dari `products[].price` batch di server, **bukan** dari input pelanggan |
| Jawaban field batch | Digabung ke `notes` pesanan (maks 500 karakter) |

---

## 2. Pemetaan data

### Batch FE ⇄ backend
| Batch FE | Backend | Catatan |
|---|---|---|
| judul | `title` | 2–150 karakter |
| slug | `slug` | huruf kecil/angka/`-`; bentrok → `409` (tidak ada suffix otomatis) |
| deskripsi | `description` | opsional |
| tenggat | `deadline` | **`YYYY-MM-DD`** atau `null` |
| status | `status` | `draft` / `open` / `closed` |
| produk[] | `products[]` | `{ id, name, price, sizes[], colors[] }`; minimal 1; `price` > 0 |
| field form[] | `fields[]` | `{ id, label, type, required, options[] }`; `select` minimal 2 opsi |

- **Pertahankan `id` produk dan field** apa adanya, dan kirim kembali `id` yang sama pada setiap `PATCH` (jawaban pelanggan merujuk `fieldId`). `id` yang tidak dikirim dibuatkan UUID oleh backend; setelah itu pakai nilai dari respons.
- `PATCH` yang mengirim `products` atau `fields` **menggantikan seluruh array** (bukan menggabung). Selalu kirim array lengkap.
- Field tambahan milik FE di dalam produk/field (gambar, urutan, dsb.) ikut tersimpan apa adanya.

### Envelope respons backend → format UI
Backend membalas `{ "status": "success", "data": ... }` atau `{ "status": "fail", "message", "errors"?, "fields"? }`. Petakan ke format UI FE (`{ ok, batches | batch }`) di satu fungsi:

```ts
// lib/server/relay.ts
import { NextResponse } from "next/server";

export async function relay(res: Response, key?: "batches" | "batch") {
  const json = await res.json().catch(() => null);
  if (res.ok && json?.status === "success") {
    return NextResponse.json(key ? { ok: true, [key]: json.data } : { ok: true });
  }
  return NextResponse.json(
    { ok: false, error: json?.message ?? "Terjadi kesalahan", fields: json?.fields },
    { status: res.status === 401 ? 502 : res.status } // 401 dari backend = konfigurasi kunci, bukan sesi pengguna
  );
}
```
`fields` berisi pesan per field (mis. `fields.deadline`) untuk menandai input form.

---

## 3. Route admin: `/api/batches*` → proxy

Semua route admin **wajib memeriksa sesi login** (pakai logika sesi yang sudah ada) sebelum meneruskan.

```ts
// app/api/batches/route.ts
import { NextResponse, type NextRequest } from "next/server";
import { isValidSession, SESSION_COOKIE } from "@/features/auth/lib/session";
import { backendFetch } from "@/lib/server/backend";
import { relay } from "@/lib/server/relay";

const unauthorized = () =>
  NextResponse.json({ ok: false, error: "Belum login" }, { status: 401 });

export async function GET(req: NextRequest) {
  if (!isValidSession(req.cookies.get(SESSION_COOKIE)?.value)) return unauthorized();
  // meneruskan ?status= dan ?search=
  return relay(await backendFetch(`/api/v1/batches${req.nextUrl.search}`), "batches");
}

export async function POST(req: NextRequest) {
  if (!isValidSession(req.cookies.get(SESSION_COOKIE)?.value)) return unauthorized();
  const body = await req.text();
  return relay(await backendFetch("/api/v1/batches", { method: "POST", body }), "batch");
}
```
```ts
// app/api/batches/[id]/route.ts   ([id] boleh berisi UUID atau slug)
import { NextResponse, type NextRequest } from "next/server";
import { isValidSession, SESSION_COOKIE } from "@/features/auth/lib/session";
import { backendFetch } from "@/lib/server/backend";
import { relay } from "@/lib/server/relay";

type Ctx = { params: Promise<{ id: string }> };
const guard = (req: NextRequest) =>
  isValidSession(req.cookies.get(SESSION_COOKIE)?.value)
    ? null
    : NextResponse.json({ ok: false, error: "Belum login" }, { status: 401 });

export async function GET(req: NextRequest, { params }: Ctx) {
  const denied = guard(req); if (denied) return denied;
  const { id } = await params;
  return relay(await backendFetch(`/api/v1/batches/${encodeURIComponent(id)}`), "batch");
}
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const denied = guard(req); if (denied) return denied;
  const { id } = await params;
  return relay(
    await backendFetch(`/api/v1/batches/${encodeURIComponent(id)}`, { method: "PATCH", body: await req.text() }),
    "batch"
  );
}
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const denied = guard(req); if (denied) return denied;
  const { id } = await params;
  return relay(await backendFetch(`/api/v1/batches/${encodeURIComponent(id)}`, { method: "DELETE" }));
}
```
Setelah ini hapus berkas `data/batches.json`, `.data/batches.json`, dan kode baca/tulis filenya (penyimpanan file tidak persisten di Vercel).

**Kasus yang perlu ditangani di UI admin**
| Respons | Tindakan |
|---|---|
| `400` + `fields` | Tandai input yang bermasalah (`fields.title`, `fields.deadline`, `fields.products`, ...) |
| `409` (slug bentrok) | Tampilkan pesan agar pemilik mengganti slug |
| `404` | Batch sudah tidak ada; segarkan daftar |
| `503` "Fitur batch belum aktif" | Tabel belum dibuat di server; hubungi pemilik backend |

Hapus batch **permanen** dan tidak memeriksa pesanan; beri dialog konfirmasi. Pesanan yang sudah dibuat dari batch itu tetap ada.

---

## 4. Route publik: baca batch untuk `/form`

Tanpa sesi login, dan **hanya** membaca endpoint `public`. Jangan pernah memakai `/api/v1/batches` untuk halaman publik (itu mengembalikan draft).

```ts
// app/api/public/batches/route.ts
import { backendFetch } from "@/lib/server/backend";
import { relay } from "@/lib/server/relay";
export async function GET() {
  return relay(await backendFetch("/api/v1/public/batches"), "batches");
}
```
```ts
// app/api/public/batches/[slug]/route.ts
import { type NextRequest } from "next/server";
import { backendFetch } from "@/lib/server/backend";
import { relay } from "@/lib/server/relay";
export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return relay(await backendFetch(`/api/v1/public/batches/${encodeURIComponent(slug)}`), "batch");
}
```
Batch `draft`/`closed` atau yang tidak ada dijawab `404` yang sama; tampilkan "Batch tidak ditemukan atau sudah ditutup".

**Tenggat (`deadline`)** hanya informasi: backend tidak menolak pesanan setelah tanggal itu. Tolak di route submit (bagian 5) bila hari ini lewat dari `deadline`, dan tampilkan hitung mundur/penanda "ditutup" di `/form`.

---

## 5. Route submit pesanan publik: `/api/submissions`

Urutan di server: **anti-spam → baca batch → validasi → buat pesanan per item**.

```ts
// app/api/submissions/route.ts  (contoh; sesuaikan tipe payload FE)
import { NextResponse, type NextRequest } from "next/server";
import { backendFetch } from "@/lib/server/backend";

const MAX_ITEMS = 20;

function buildNotes(answers: Record<string, string>, fields: { id: string; label: string }[], extra?: string) {
  const parts = fields
    .filter((f) => answers[f.id]?.toString().trim())
    .map((f) => `${f.label}: ${String(answers[f.id]).trim()}`);
  if (extra?.trim()) parts.push(extra.trim());
  return parts.join("; ").slice(0, 500); // batas notes di backend: 500 karakter
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ ok: false, error: "Format tidak valid" }, { status: 400 });

  // 1. Anti-spam (lihat bagian 6): honeypot, batas per IP, Turnstile
  if (body.website) return NextResponse.json({ ok: true }); // honeypot terisi = bot; pura-pura sukses
  // await checkRateLimit(req) ... await verifyTurnstile(body.turnstileToken, ip) ...

  // 2. Baca batch (hanya open; selain itu 404)
  const bres = await backendFetch(`/api/v1/public/batches/${encodeURIComponent(String(body.batchSlug ?? ""))}`);
  if (!bres.ok) return NextResponse.json({ ok: false, error: "Batch tidak ditemukan atau sudah ditutup" }, { status: 404 });
  const batch = (await bres.json()).data;

  if (batch.deadline && new Date().toISOString().slice(0, 10) > batch.deadline) {
    return NextResponse.json({ ok: false, error: "Batch sudah melewati tenggat" }, { status: 409 });
  }

  // 3. Validasi item terhadap batch; harga SELALU dari batch
  const items: any[] = Array.isArray(body.items) ? body.items : [];
  if (items.length < 1 || items.length > MAX_ITEMS) {
    return NextResponse.json({ ok: false, error: `Jumlah item harus 1–${MAX_ITEMS}` }, { status: 400 });
  }
  const orders: any[] = [];
  for (const it of items) {
    const p = batch.products.find((x: any) => x.id === it.productId);
    if (!p) return NextResponse.json({ ok: false, error: "Produk tidak ada di batch ini" }, { status: 400 });
    if (p.sizes?.length && !p.sizes.includes(it.size)) return NextResponse.json({ ok: false, error: `Ukuran tidak valid untuk ${p.name}` }, { status: 400 });
    if (p.colors?.length && !p.colors.includes(it.color)) return NextResponse.json({ ok: false, error: `Warna tidak valid untuk ${p.name}` }, { status: 400 });
    const qty = Number(it.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) return NextResponse.json({ ok: false, error: "Kuantitas harus 1–50" }, { status: 400 });

    orders.push({
      customer_name: body.customerName,
      contact: body.contact,
      shipping_address: body.shippingAddress ?? "",
      product_name: p.name,
      size: it.size ?? "",
      color: it.color ?? "",
      quantity: qty,
      unit_price: p.price,                       // dari batch, bukan dari klien
      dp_amount: 0,
      notes: buildNotes(body.answers ?? {}, batch.fields ?? [], `[batch: ${batch.slug}]`),
    });
  }

  // 4. Satu POST /orders per item. Backend tidak punya idempotency key: jangan ulangi item yang sudah berhasil.
  const created: { id: string; order_code: string }[] = [];
  for (const o of orders) {
    const res = await backendFetch("/api/v1/orders", { method: "POST", body: JSON.stringify(o) });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: json?.message ?? "Gagal menyimpan pesanan", fields: json?.fields, saved: created },
        { status: res.status === 401 ? 502 : res.status }
      );
    }
    created.push({ id: json.data.id, order_code: json.data.order_code });
  }
  return NextResponse.json({ ok: true, orders: created }, { status: 201 });
}
```
Catatan:
- `customerName`, `contact`, dan `shippingAddress` mengikuti aturan `POST /orders` ([API.md](API.md) tabel "Syarat input"): nama minimal 2 karakter, kontak minimal 5 karakter. Pesan `fields` dari backend bisa langsung ditampilkan.
- Bila item ke-2 gagal setelah item ke-1 tersimpan, respons memuat `saved` (pesanan yang sudah masuk). Tampilkan kepada pelanggan dan jangan kirim ulang item itu.
- Cegah klik ganda: nonaktifkan tombol kirim saat proses, dan (opsional) simpan token pengiriman sekali pakai di server.
- Gunakan `order_code` dari respons sebagai nomor pesanan; jangan membuat kode sendiri.

---

## 6. Anti-spam untuk `/form`

Rate limit di **backend dihitung per IP server Vercel**, bukan per pelanggan: semua pengunjung tampak sebagai satu IP, jadi satu penyerang dapat menghabiskan jatah dan membuat pelanggan asli terkena `429`. Perlindungan harus di Next.js, **sebelum** meneruskan ke backend. Tidak ada anti-spam yang 100%; tiga lapisan ini cukup untuk skala UMKM.

**a. Honeypot.** Tambahkan input tersembunyi (mis. `website`) yang tidak terlihat manusia (`tabIndex={-1}`, `autoComplete="off"`, disembunyikan dengan CSS, bukan `type="hidden"`). Bila terisi di server, anggap bot (lihat kode di bagian 5).

**b. Batas per IP pelanggan.** Ambil IP dari `x-forwarded-for` (elemen pertama). Di serverless, penghitung di memori **tidak dibagi antar-instance**, jadi pilih salah satu:
- Aturan rate limit di Vercel Firewall (tanpa kode, bila paket mendukung), atau
- Penyimpanan bersama seperti Upstash Redis:
```ts
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
const limiter = new Ratelimit({ redis: Redis.fromEnv(), limiter: Ratelimit.slidingWindow(5, "1 m") });

export async function checkRateLimit(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  const { success } = await limiter.limit(`submit:${ip}`);
  return success; // false -> balas 429 "Terlalu banyak percobaan, coba lagi sebentar"
}
```
Sarannya 5 pengiriman per menit per IP untuk `/api/submissions`.

**c. CAPTCHA (opsional, bila spam benar terjadi).** Cloudflare Turnstile gratis dan tidak mengganggu pengguna. Widget di form menghasilkan token; verifikasi di server:
```ts
export async function verifyTurnstile(token: string, ip?: string) {
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!, response: token, ...(ip ? { remoteip: ip } : {}) }),
  });
  return (await r.json()).success === true;
}
```
`TURNSTILE_SECRET_KEY` hanya di server (tanpa awalan `NEXT_PUBLIC_`).

**d. Validasi bisnis** (sudah ketat dan wajib tetap): harga dari batch, ukuran/warna harus ada di batch, kuantitas 1–50, maksimal item per pengiriman, panjang teks dibatasi.

---

## 7. Variabel lingkungan FE
| Variabel | Fungsi |
|---|---|
| `BACKEND_URL` | `https://capstone-project-production-7c35c3f2.up.railway.app` |
| `BACKEND_API_KEY` | Kunci server-ke-server (dari pemilik backend, lewat pesan privat) |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Hanya bila memakai Upstash |
| `TURNSTILE_SECRET_KEY` | Hanya bila memakai Turnstile |

Semuanya hanya di server: **tanpa awalan `NEXT_PUBLIC_`**.

---

## 8. Daftar periksa migrasi

- [ ] `app/api/batches*` menjadi proxy (bagian 3); berkas `.data/batches.json` dan kode baca/tulis file dihapus
- [ ] `/form` memakai `/api/public/batches*` (bagian 4), bukan route admin
- [ ] `id` produk dan field dikirim kembali pada setiap `PATCH`
- [ ] `deadline` dikirim sebagai `YYYY-MM-DD`; slug bentrok (`409`) ditampilkan ke pemilik
- [ ] `/api/submissions` mengambil harga dari batch dan mengirim satu `POST /orders` per item (bagian 5)
- [ ] Honeypot, batas per IP, dan (opsional) Turnstile terpasang (bagian 6)
- [ ] Tombol hapus pesanan memanggil `DELETE /api/v1/orders/:id` ([FRONTEND_INTEGRATION.md](FRONTEND_INTEGRATION.md))
- [ ] README FE diperbarui (hapus penjelasan localStorage, akun demo, dan batch lokal)
- [ ] Env FE terisi di hosting; redeploy

## 9. Uji cepat setelah terpasang
1. Buat batch dari `/batch` (status `draft`) → muncul di daftar admin, **tidak** muncul di `/form`.
2. Ubah ke `open` → muncul di `/form`.
3. Kirim form dengan 1 item → pesanan muncul di dashboard dengan `unit_price` sama dengan harga batch.
4. Kirim ulang dengan produk/ukuran yang tidak ada di batch → ditolak `400`.
5. Ubah batch ke `closed` → hilang dari `/form`; detail publiknya `404`.
6. Hapus batch → hilang dari daftar admin; pesanan yang sudah dibuat tetap ada.
