import { getSupabase, isSupabaseConfigured } from './config/supabase.js';
import { store } from './store.ts';
import type {
  ForecastModelId,
  ForecastResultPayload,
  HistoricalSaleRecord,
  OrderRecord,
  OrderStatus,
  OrderStatusLog,
  PredictionLogRecord,
} from './types.ts';

/**
 * Lapisan data tunggal. Seluruh rute (order, analytics, prediksi) dan konteks LLM
 * membaca lewat sini, sehingga chatbot/forecast selalu melihat data yang sama
 * dengan yang dilihat pengguna.
 *
 *  - Supabase dikonfigurasi  -> data persisten (skema nyata proyek).
 *  - Supabase tidak ada      -> fallback in-memory (mode demo/dev).
 */

export const STATUS_FLOW: OrderStatus[] = ['DP', 'Produksi', 'Pelunasan', 'Siap Kirim', 'Selesai'];

export interface NewOrderInput {
  customer_name: string;
  contact: string;
  product_name: string;
  product_category?: string | null;
  /** Opsional: bila size/color/notes diisi, spesifikasi disusun dari ketiganya. */
  custom_spec?: string | null;
  size?: string | null;
  color?: string | null;
  notes?: string | null;
  quantity: number;
  unit_price: number;
  dp_amount: number;
  shipping_address: string;
}

export interface UpdateStatusInput {
  status: OrderStatus;
  additional_payment: number;
  note?: string | null;
}

export interface EditOrderInput {
  customer_name?: string;
  contact?: string;
  product_name?: string;
  size?: string | null;
  color?: string | null;
  notes?: string | null;
  quantity?: number;
  unit_price?: number;
  shipping_address?: string | null;
}

export interface BatchRecord {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  deadline: string | null;
  status: string;
  products: Array<Record<string, unknown>>;
  fields: Array<Record<string, unknown>>;
  created_at: string;
  updated_at: string;
}

export interface NewBatchInput {
  slug?: string;
  title: string;
  description?: string | null;
  deadline?: string | null; // YYYY-MM-DD
  status?: string;
  products?: Array<Record<string, unknown>>;
  fields?: Array<Record<string, unknown>>;
}

export type EditBatchInput = Partial<NewBatchInput>;
export type BatchResult = { error?: string; statusCode?: number; data?: BatchRecord };

export type UpdateResult = { error?: string; statusCode?: number; data?: OrderRecord };

export interface NewPredictionLog {
  horizon_months: number;
  product_category: string | null;
  model_type: ForecastModelId;
  scenario_uplift_pct: number;
  input_summary: { total_records: number; last_period: string };
  prediction_result: ForecastResultPayload;
}

export interface Repo {
  readonly mode: 'supabase' | 'memory';
  getOrders(filters?: { status?: string; search?: string }): Promise<OrderRecord[]>;
  getOrderById(
    id: string
  ): Promise<{ order: OrderRecord; status_logs: OrderStatusLog[] } | null>;
  getStatusLogs(orderIds: string[]): Promise<Record<string, OrderStatusLog[]>>;
  createOrder(input: NewOrderInput): Promise<OrderRecord>;
  updateOrderStatus(id: string, input: UpdateStatusInput): Promise<UpdateResult>;
  updateOrder(id: string, patch: EditOrderInput): Promise<UpdateResult>;
  deleteOrder(id: string, force?: boolean): Promise<{ error?: string; statusCode?: number }>;
  getBatches(filters?: { status?: string; search?: string }): Promise<BatchRecord[]>;
  getBatch(idOrSlug: string): Promise<BatchRecord | null>;
  createBatch(input: NewBatchInput): Promise<BatchResult>;
  updateBatch(idOrSlug: string, patch: EditBatchInput): Promise<BatchResult>;
  deleteBatch(idOrSlug: string): Promise<{ error?: string; statusCode?: number }>;
  getHistoricalSales(): Promise<HistoricalSaleRecord[]>;
  addHistoricalSale(input: {
    period: string;
    product_category: string;
    revenue: number;
    order_count: number;
  }): Promise<HistoricalSaleRecord>;
  savePredictionLog(log: NewPredictionLog): Promise<PredictionLogRecord>;
  listPredictionLogs(limit?: number): Promise<PredictionLogRecord[]>;
}

// ---------------------------------------------------------------------------
// Aturan bisnis bersama (dipakai kedua implementasi agar perilaku identik)
// ---------------------------------------------------------------------------

/**
 * Kategori produk mengikuti front-end: kategori = nama produk
 * (dashboard front-end mengelompokkan omzet per `order.product`).
 * Tabel Supabase tidak punya kolom kategori, jadi diturunkan dari nama produk.
 */
export function categorize(productName: string): string {
  return (productName || '').trim() || 'Lainnya';
}

/**
 * Atribut produk ala front-end disimpan di kolom `custom_spec` dengan format
 *   "<Size> · <Warna> | <Catatan>"
 * (padanan `variant = "size · color"` di front-end) dan dibaca kembali oleh parseSpec.
 */
export function buildSpec(i: {
  custom_spec?: string | null;
  size?: string | null;
  color?: string | null;
  notes?: string | null;
}): string {
  const size = (i.size ?? '').trim();
  const color = (i.color ?? '').trim();
  const notes = (i.notes ?? '').trim();
  const variant = [size, color].filter(Boolean).join(' · ');
  if (!variant && !notes) return (i.custom_spec ?? '').trim() || '-';
  return notes ? `${variant} | ${notes}`.trim() : variant;
}

export function parseSpec(spec: string): {
  size: string;
  color: string;
  variant: string;
  notes: string;
} {
  const m = (spec || '').match(/^([^|]*?)\s*(?:\|\s*([\s\S]*))?$/);
  const variant = (m?.[1] ?? '').trim();
  const notes = (m?.[2] ?? '').trim();
  const idx = variant.indexOf(' · ');
  const size = idx >= 0 ? variant.slice(0, idx).trim() : '';
  const color = idx >= 0 ? variant.slice(idx + 3).trim() : '';
  return { size, color, variant: variant === '-' ? '' : variant, notes };
}

/** Menambahkan field turunan (size/color/variant/notes/paid_amount) ke order. */
function enrich(o: OrderRecord): OrderRecord {
  return {
    ...o,
    ...parseSpec(o.custom_spec),
    paid_amount: Math.max(0, Number(o.total_price) - Number(o.remaining_amount)),
  };
}

const rupiah = (n: number) => `Rp${n.toLocaleString('id-ID')}`;

/** Validasi transisi status + pembayaran (aturan asli KriyaTrack). */
function evaluateStatusUpdate(
  existing: { status: OrderStatus; remaining_amount: number },
  input: UpdateStatusInput
): { error: string; statusCode: number } | { newRemaining: number } {
  if (STATUS_FLOW.indexOf(input.status) < STATUS_FLOW.indexOf(existing.status)) {
    return {
      statusCode: 400,
      error: `Status tidak boleh mundur dari ${existing.status} ke ${input.status}`,
    };
  }
  const current = Number(existing.remaining_amount);
  if (input.additional_payment > current) {
    return {
      statusCode: 400,
      error: `Pembayaran melebihi sisa tagihan (sisa ${rupiah(current)})`,
    };
  }
  const newRemaining = current - input.additional_payment;
  if ((input.status === 'Siap Kirim' || input.status === 'Selesai') && newRemaining > 0) {
    return {
      statusCode: 400,
      error: `Status ${input.status} ditolak karena sisa pembayaran masih ${rupiah(newRemaining)}`,
    };
  }
  return { newRemaining };
}

/**
 * Validasi edit detail pesanan. Total dihitung ulang; jumlah yang sudah dibayar
 * (total lama - sisa lama) dipertahankan, sisa = total baru - sudah dibayar.
 */
function evaluateOrderEdit(
  existing: OrderRecord,
  patch: EditOrderInput
):
  | { error: string; statusCode: number }
  | { fields: Record<string, unknown>; newRemaining: number; newTotal: number } {
  if (existing.status === 'Selesai') {
    return { statusCode: 409, error: 'Pesanan berstatus Selesai tidak dapat diubah' };
  }
  const cur = parseSpec(existing.custom_spec);
  const quantity = patch.quantity ?? Number(existing.quantity);
  const unitPrice = patch.unit_price ?? Number(existing.unit_price);
  const newTotal = quantity * unitPrice;
  const paid = Math.max(0, Number(existing.total_price) - Number(existing.remaining_amount));
  if (newTotal < paid) {
    return {
      statusCode: 400,
      error: `Total baru (${rupiah(newTotal)}) lebih kecil dari yang sudah dibayar (${rupiah(paid)})`,
    };
  }
  const newRemaining = newTotal - paid;
  if (existing.status === 'Siap Kirim' && newRemaining > 0) {
    return {
      statusCode: 400,
      error: `Perubahan ditolak: pesanan Siap Kirim harus lunas (sisa jadi ${rupiah(newRemaining)})`,
    };
  }
  const specTouched =
    patch.size !== undefined || patch.color !== undefined || patch.notes !== undefined;
  const fields: Record<string, unknown> = {
    quantity,
    unit_price: unitPrice,
    total_price: newTotal,
    remaining_amount: newRemaining,
  };
  if (patch.customer_name !== undefined) fields.customer_name = patch.customer_name;
  if (patch.contact !== undefined) fields.contact = patch.contact;
  if (patch.product_name !== undefined) fields.product_name = patch.product_name;
  if (patch.shipping_address !== undefined) fields.shipping_address = patch.shipping_address ?? '';
  if (specTouched) {
    fields.custom_spec = buildSpec({
      size: patch.size !== undefined ? patch.size : cur.size,
      color: patch.color !== undefined ? patch.color : cur.color,
      notes: patch.notes !== undefined ? patch.notes : cur.notes,
    });
  }
  return { fields, newRemaining, newTotal };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80)
      .replace(/-+$/g, '') || 'batch'
  );
}

// ---------------------------------------------------------------------------
// Implementasi in-memory (membungkus store lama)
// ---------------------------------------------------------------------------

const memoryBatches: BatchRecord[] = [];

const memoryRepo: Repo = {
  mode: 'memory',
  async getOrders(filters) {
    return store.getOrders(filters).map(enrich);
  },
  async getOrderById(id) {
    const found = store.getOrderById(id);
    return found ? { order: enrich(found.order), status_logs: found.status_logs } : null;
  },
  async getStatusLogs(orderIds) {
    const out: Record<string, OrderStatusLog[]> = {};
    for (const id of orderIds) out[id] = store.getOrderById(id)?.status_logs ?? [];
    return out;
  },
  async createOrder(input) {
    return enrich(
      store.createOrder({
        customer_name: input.customer_name,
        contact: input.contact,
        product_name: input.product_name,
        product_category: input.product_category || categorize(input.product_name),
        custom_spec: buildSpec(input),
        quantity: input.quantity,
        unit_price: input.unit_price,
        dp_amount: input.dp_amount,
        shipping_address: input.shipping_address,
      })
    );
  },
  async updateOrderStatus(id, input) {
    const found = store.getOrderById(id);
    if (!found) return { error: 'Pesanan tidak ditemukan', statusCode: 404 };
    const check = evaluateStatusUpdate(found.order, input);
    if ('error' in check) return check;
    const res = store.updateOrderStatus(id, input);
    return res.data ? { data: enrich(res.data) } : res;
  },
  async updateOrder(id, patch) {
    const idx = store.orders.findIndex((o) => o.id === id);
    if (idx < 0) return { error: 'Pesanan tidak ditemukan', statusCode: 404 };
    const existing = store.orders[idx];
    const check = evaluateOrderEdit(existing, patch);
    if ('error' in check) return check;
    const updated: OrderRecord = {
      ...existing,
      ...(check.fields as Partial<OrderRecord>),
      product_category: patch.product_name
        ? categorize(patch.product_name)
        : existing.product_category,
      updated_at: new Date().toISOString(),
    };
    store.orders[idx] = updated;
    store.orderLogs.push({
      id: `log-${crypto.randomUUID().slice(0, 8)}`,
      order_id: id,
      old_status: existing.status,
      new_status: existing.status,
      note: 'Detail pesanan diubah',
      created_at: updated.updated_at,
    });
    return { data: enrich(updated) };
  },
  async deleteOrder(id, force = false) {
    const idx = store.orders.findIndex((o) => o.id === id);
    if (idx < 0) return { error: 'Pesanan tidak ditemukan', statusCode: 404 };
    if (store.orders[idx].status === 'Selesai' && !force) {
      return {
        statusCode: 409,
        error: 'Pesanan Selesai tidak dihapus tanpa ?force=true (arsip penjualan)',
      };
    }
    store.orders.splice(idx, 1);
    store.orderLogs = store.orderLogs.filter((l) => l.order_id !== id);
    return {};
  },
  async getBatches(filters) {
    const q = filters?.search?.trim().toLowerCase();
    return memoryBatches
      .filter((b) => !filters?.status || b.status === filters.status)
      .filter((b) => !q || b.title.toLowerCase().includes(q) || b.slug.includes(q))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async getBatch(idOrSlug) {
    return memoryBatches.find((b) => b.id === idOrSlug || b.slug === idOrSlug) ?? null;
  },
  async createBatch(input) {
    const slug = input.slug || slugify(input.title);
    if (memoryBatches.some((b) => b.slug === slug)) {
      return { error: `Slug "${slug}" sudah dipakai batch lain`, statusCode: 409 };
    }
    const now = new Date().toISOString();
    const batch: BatchRecord = {
      id: crypto.randomUUID(),
      slug,
      title: input.title,
      description: input.description ?? null,
      deadline: input.deadline ?? null,
      status: input.status || 'draft',
      products: input.products ?? [],
      fields: input.fields ?? [],
      created_at: now,
      updated_at: now,
    };
    memoryBatches.push(batch);
    return { data: batch };
  },
  async updateBatch(idOrSlug, patch) {
    const idx = memoryBatches.findIndex((b) => b.id === idOrSlug || b.slug === idOrSlug);
    if (idx < 0) return { error: 'Batch tidak ditemukan', statusCode: 404 };
    if (
      patch.slug &&
      memoryBatches.some((b, i) => i !== idx && b.slug === patch.slug)
    ) {
      return { error: `Slug "${patch.slug}" sudah dipakai batch lain`, statusCode: 409 };
    }
    const cur = memoryBatches[idx];
    const next: BatchRecord = {
      ...cur,
      ...(patch.slug !== undefined && { slug: patch.slug }),
      ...(patch.title !== undefined && { title: patch.title }),
      ...(patch.description !== undefined && { description: patch.description ?? null }),
      ...(patch.deadline !== undefined && { deadline: patch.deadline }),
      ...(patch.status !== undefined && { status: patch.status }),
      ...(patch.products !== undefined && { products: patch.products }),
      ...(patch.fields !== undefined && { fields: patch.fields }),
      updated_at: new Date().toISOString(),
    };
    memoryBatches[idx] = next;
    return { data: next };
  },
  async deleteBatch(idOrSlug) {
    const idx = memoryBatches.findIndex((b) => b.id === idOrSlug || b.slug === idOrSlug);
    if (idx < 0) return { error: 'Batch tidak ditemukan', statusCode: 404 };
    memoryBatches.splice(idx, 1);
    return {};
  },
  async getHistoricalSales() {
    return store.historicalSales;
  },
  async addHistoricalSale(input) {
    return store.addHistoricalSale(input);
  },
  async savePredictionLog(log) {
    return store.savePredictionLog(log);
  },
  async listPredictionLogs(limit = 20) {
    return store.predictionLogs.slice(0, limit);
  },
};

// ---------------------------------------------------------------------------
// Implementasi Supabase (sesuai skema nyata)
//   orders              : tanpa kolom product_category -> diturunkan / opsional
//   order_status_logs   : waktu di kolom changed_at
//   historical_sales    : TRANSAKSI per baris (order_date, product_name, quantity,
//                         unit_price, total_price) -> diagregasi per bulan & kategori
//   ai_prediction_logs  : target_period, input_summary, predicted_revenue,
//                         raw_response, status, error_message
// ---------------------------------------------------------------------------

const UNIQUE_VIOLATION = '23505';
const MAX_CODE_RETRY = 5;
const MAX_SALE_ROWS_PER_INSERT = 1000;

const db = () => {
  const c = getSupabase();
  if (!c) throw new Error('Supabase belum dikonfigurasi');
  return c;
};

const generateOrderCode = () => {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, '0');
  return `PO-${date}-${rand}`;
};

// Kolom product_category bersifat opsional (butuh migrasi supabase/core_schema_patch.sql)
let categoryColumnChecked: boolean | null = null;
async function hasCategoryColumn(): Promise<boolean> {
  if (categoryColumnChecked !== null) return categoryColumnChecked;
  const { error } = await db().from('orders').select('product_category').limit(1);
  categoryColumnChecked = !error;
  return categoryColumnChecked;
}

function toOrder(row: any): OrderRecord {
  return enrich({
    id: row.id,
    order_code: row.order_code,
    customer_name: row.customer_name,
    contact: row.contact,
    product_name: row.product_name,
    product_category: row.product_category || categorize(row.product_name),
    custom_spec: row.custom_spec,
    quantity: Number(row.quantity),
    unit_price: Number(row.unit_price),
    total_price: Number(row.total_price),
    dp_amount: Number(row.dp_amount),
    remaining_amount: Number(row.remaining_amount),
    shipping_address: row.shipping_address,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at ?? row.created_at,
  });
}

/** Tabel `batches` belum dibuat (jalankan supabase/batches_schema.sql). */
export class BatchTableMissing extends Error {
  constructor() {
    super('Fitur batch belum aktif: tabel batches belum dibuat di Supabase');
    this.name = 'BatchTableMissing';
  }
}

const isMissingTable = (e: { code?: string; message?: string } | null | undefined) =>
  Boolean(e && (e.code === '42P01' || e.code === 'PGRST205' || /schema cache|does not exist/i.test(e.message ?? '')));

function toBatch(row: any): BatchRecord {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description ?? null,
    deadline: row.deadline ? String(row.deadline).slice(0, 10) : null,
    status: row.status,
    products: Array.isArray(row.products) ? row.products : [],
    fields: Array.isArray(row.fields) ? row.fields : [],
    created_at: row.created_at,
    updated_at: row.updated_at ?? row.created_at,
  };
}

function toLog(row: any): OrderStatusLog {
  return {
    id: row.id,
    order_id: row.order_id,
    old_status: row.old_status,
    new_status: row.new_status,
    note: row.note ?? '',
    created_at: row.changed_at,
  };
}

const supabaseRepo: Repo = {
  mode: 'supabase',

  async getOrders(filters) {
    let q = db().from('orders').select('*').order('created_at', { ascending: false });
    if (filters?.status && filters.status !== 'Semua') q = q.eq('status', filters.status);
    const search = filters?.search?.trim();
    if (search) {
      // `search` sudah divalidasi (huruf/angka/spasi/. - _) di lapisan rute.
      q = q.or(
        `customer_name.ilike.%${search}%,order_code.ilike.%${search}%,product_name.ilike.%${search}%`
      );
    }
    const { data, error } = await q;
    if (error) throw new Error(`Gagal mengambil daftar pesanan: ${error.message}`);
    return (data || []).map(toOrder);
  },

  async getOrderById(id) {
    const { data: row, error } = await db().from('orders').select('*').eq('id', id).maybeSingle();
    if (error || !row) return null; // id bukan UUID valid juga berakhir 404
    const { data: logs } = await db()
      .from('order_status_logs')
      .select('*')
      .eq('order_id', id)
      .order('changed_at', { ascending: true });
    return { order: toOrder(row), status_logs: (logs || []).map(toLog) };
  },

  async getStatusLogs(orderIds) {
    const out: Record<string, OrderStatusLog[]> = {};
    if (orderIds.length === 0) return out;
    const { data, error } = await db()
      .from('order_status_logs')
      .select('*')
      .in('order_id', orderIds)
      .order('changed_at', { ascending: true });
    if (error) throw new Error(`Gagal mengambil riwayat status: ${error.message}`);
    for (const id of orderIds) out[id] = [];
    for (const row of data || []) (out[row.order_id] ??= []).push(toLog(row));
    return out;
  },

  async createOrder(input) {
    const total = input.quantity * input.unit_price;
    const category = input.product_category || categorize(input.product_name);
    const withCategory = await hasCategoryColumn();

    let row: any = null;
    let lastError: { code?: string; message: string } | null = null;
    for (let attempt = 0; attempt < MAX_CODE_RETRY; attempt += 1) {
      const payload: Record<string, unknown> = {
        order_code: generateOrderCode(),
        customer_name: input.customer_name,
        contact: input.contact,
        product_name: input.product_name,
        custom_spec: buildSpec(input),
        quantity: input.quantity,
        unit_price: input.unit_price,
        total_price: total,
        dp_amount: input.dp_amount,
        remaining_amount: Math.max(0, total - input.dp_amount),
        shipping_address: input.shipping_address ?? '',
        status: 'DP',
      };
      if (withCategory) payload.product_category = category;

      const res = await db().from('orders').insert([payload]).select().single();
      row = res.data;
      lastError = res.error;
      if (!lastError || lastError.code !== UNIQUE_VIOLATION) break;
    }
    if (lastError || !row) {
      throw new Error(`Gagal menyimpan pesanan: ${lastError?.message ?? 'tidak diketahui'}`);
    }

    const { error: logErr } = await db().from('order_status_logs').insert([
      { order_id: row.id, old_status: null, new_status: 'DP', note: 'Pesanan PO dibuat' },
    ]);
    if (logErr) console.error('[repo.createOrder] log status gagal:', logErr.message);

    return toOrder(row);
  },

  async updateOrderStatus(id, input) {
    const { data: existing, error: fetchErr } = await db()
      .from('orders')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (fetchErr || !existing) return { error: 'Pesanan tidak ditemukan', statusCode: 404 };

    const check = evaluateStatusUpdate(
      { status: existing.status, remaining_amount: Number(existing.remaining_amount) },
      input
    );
    if ('error' in check) return check;

    const { data: updated, error: updErr } = await db()
      .from('orders')
      .update({
        status: input.status,
        remaining_amount: check.newRemaining,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();
    if (updErr || !updated) {
    console.error('[repo.updateOrderStatus] update gagal:', updErr?.message); // detail DB hanya di log server
      return { error: 'Gagal memperbarui status pesanan', statusCode: 500 };
    }

    const baseNote = input.note?.trim() || `Status diubah menjadi ${input.status}`;
    const note =
      input.additional_payment > 0
        ? `${baseNote} (pembayaran ${rupiah(input.additional_payment)})`
        : baseNote;
    const { error: logErr } = await db().from('order_status_logs').insert([
      { order_id: id, old_status: existing.status, new_status: input.status, note },
    ]);
    if (logErr) console.error('[repo.updateOrderStatus] log status gagal:', logErr.message);

    return { data: toOrder(updated) };
  },

  async updateOrder(id, patch) {
    const { data: existing, error: fetchErr } = await db()
      .from('orders')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (fetchErr || !existing) return { error: 'Pesanan tidak ditemukan', statusCode: 404 };

    const check = evaluateOrderEdit(toOrder(existing), patch);
    if ('error' in check) return check;

    const update: Record<string, unknown> = {
      ...check.fields,
      updated_at: new Date().toISOString(),
    };
    if (patch.product_name && (await hasCategoryColumn())) {
      update.product_category = categorize(patch.product_name);
    }
    const { data: updated, error: updErr } = await db()
      .from('orders')
      .update(update)
      .eq('id', id)
      .select()
      .single();
    if (updErr || !updated) {
      console.error('[repo.updateOrder] update gagal:', updErr?.message);
      return { error: 'Gagal memperbarui pesanan', statusCode: 500 };
    }
    const { error: logErr } = await db().from('order_status_logs').insert([
      {
        order_id: id,
        old_status: existing.status,
        new_status: existing.status,
        note: 'Detail pesanan diubah',
      },
    ]);
    if (logErr) console.error('[repo.updateOrder] log gagal:', logErr.message);
    return { data: toOrder(updated) };
  },

  async deleteOrder(id, force = false) {
    const { data: existing, error: fetchErr } = await db()
      .from('orders')
      .select('id,status')
      .eq('id', id)
      .maybeSingle();
    if (fetchErr || !existing) return { error: 'Pesanan tidak ditemukan', statusCode: 404 };
    if (existing.status === 'Selesai' && !force) {
      return {
        statusCode: 409,
        error: 'Pesanan Selesai tidak dihapus tanpa ?force=true (arsip penjualan)',
      };
    }
    const { error: logErr } = await db().from('order_status_logs').delete().eq('order_id', id);
    if (logErr) {
      console.error('[repo.deleteOrder] hapus log gagal:', logErr.message);
      return { error: 'Gagal menghapus pesanan', statusCode: 500 };
    }
    const { error: delErr } = await db().from('orders').delete().eq('id', id);
    if (delErr) {
      console.error('[repo.deleteOrder] hapus order gagal:', delErr.message);
      return { error: 'Gagal menghapus pesanan', statusCode: 500 };
    }
    return {};
  },

  async getBatches(filters) {
    let q = db().from('batches').select('*').order('created_at', { ascending: false });
    if (filters?.status) q = q.eq('status', filters.status);
    const search = filters?.search?.trim();
    if (search) q = q.or(`title.ilike.%${search}%,slug.ilike.%${search}%`);
    const { data, error } = await q;
    if (error) {
      if (isMissingTable(error)) throw new BatchTableMissing();
      throw new Error(`Gagal mengambil batch: ${error.message}`);
    }
    return (data || []).map(toBatch);
  },

  async getBatch(idOrSlug) {
    const { data, error } = await db()
      .from('batches')
      .select('*')
      .eq(UUID_RE.test(idOrSlug) ? 'id' : 'slug', idOrSlug)
      .maybeSingle();
    if (error) {
      if (isMissingTable(error)) throw new BatchTableMissing();
      return null;
    }
    return data ? toBatch(data) : null;
  },

  async createBatch(input) {
    const row = {
      slug: input.slug || slugify(input.title),
      title: input.title,
      description: input.description ?? null,
      deadline: input.deadline ?? null,
      status: input.status || 'draft',
      products: input.products ?? [],
      fields: input.fields ?? [],
    };
    const { data, error } = await db().from('batches').insert([row]).select().single();
    if (error || !data) {
      if (isMissingTable(error)) throw new BatchTableMissing();
      if (error?.code === UNIQUE_VIOLATION) {
        return { error: `Slug "${row.slug}" sudah dipakai batch lain`, statusCode: 409 };
      }
      console.error('[repo.createBatch] gagal:', error?.message);
      return { error: 'Gagal menyimpan batch', statusCode: 500 };
    }
    return { data: toBatch(data) };
  },

  async updateBatch(idOrSlug, patch) {
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    for (const k of ['slug', 'title', 'status', 'products', 'fields'] as const) {
      if (patch[k] !== undefined) update[k] = patch[k];
    }
    if (patch.description !== undefined) update.description = patch.description ?? null;
    if (patch.deadline !== undefined) update.deadline = patch.deadline;

    const { data, error } = await db()
      .from('batches')
      .update(update)
      .eq(UUID_RE.test(idOrSlug) ? 'id' : 'slug', idOrSlug)
      .select()
      .maybeSingle();
    if (error) {
      if (isMissingTable(error)) throw new BatchTableMissing();
      if (error.code === UNIQUE_VIOLATION) {
        return { error: `Slug "${patch.slug}" sudah dipakai batch lain`, statusCode: 409 };
      }
      console.error('[repo.updateBatch] gagal:', error.message);
      return { error: 'Gagal memperbarui batch', statusCode: 500 };
    }
    if (!data) return { error: 'Batch tidak ditemukan', statusCode: 404 };
    return { data: toBatch(data) };
  },

  async deleteBatch(idOrSlug) {
    const { data, error } = await db()
      .from('batches')
      .delete()
      .eq(UUID_RE.test(idOrSlug) ? 'id' : 'slug', idOrSlug)
      .select('id');
    if (error) {
      if (isMissingTable(error)) throw new BatchTableMissing();
      console.error('[repo.deleteBatch] gagal:', error.message);
      return { error: 'Gagal menghapus batch', statusCode: 500 };
    }
    if (!data || data.length === 0) return { error: 'Batch tidak ditemukan', statusCode: 404 };
    return {};
  },

  async getHistoricalSales() {
    // Ambil semua transaksi (paginasi) lalu agregasi per bulan + kategori.
    const rows: Array<{ order_date: string; product_name: string; total_price: number }> = [];
    const PAGE = 1000;
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db()
        .from('historical_sales')
        .select('order_date, product_name, total_price')
        .order('order_date', { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) throw new Error(`Gagal mengambil historical_sales: ${error.message}`);
      rows.push(...(data || []));
      if (!data || data.length < PAGE) break;
    }

    const buckets = new Map<string, HistoricalSaleRecord>();
    for (const r of rows) {
      const period = String(r.order_date).slice(0, 7);
      const category = categorize(r.product_name);
      const key = `${period}|${category}`;
      const cur =
        buckets.get(key) ??
        { id: `hs-${key}`, period, product_category: category, revenue: 0, order_count: 0 };
      cur.revenue += Number(r.total_price);
      cur.order_count += 1;
      buckets.set(key, cur);
    }
    const aggregated = [...buckets.values()].sort((a, b) => a.period.localeCompare(b.period));

    // Tabel kosong -> pakai data seed agar forecast tetap bisa jalan (ditandai di log).
    if (aggregated.length === 0) {
      if (!seedWarned) {
        console.warn(
          '[repo] Tabel historical_sales kosong — forecasting memakai data seed bawaan. Isi tabel untuk memakai data nyata.'
        );
        seedWarned = true;
      }
      return store.historicalSales;
    }
    return aggregated;
  },

  async addHistoricalSale(input) {
    // Input berupa agregat bulanan; tabel menyimpan transaksi -> pecah menjadi
    // `order_count` baris agar agregasi balik (revenue & jumlah PO) tetap akurat.
    const n = Math.min(Math.max(1, input.order_count), MAX_SALE_ROWS_PER_INSERT);
    const each = Math.floor(input.revenue / n);
    const rows = Array.from({ length: n }, (_, i) => {
      const total = i === n - 1 ? input.revenue - each * (n - 1) : each;
      return {
        order_date: `${input.period}-01`,
        product_name: input.product_category,
        quantity: 1,
        unit_price: total,
        total_price: total,
      };
    });
    const { error } = await db().from('historical_sales').insert(rows);
    if (error) throw new Error(`Gagal menyimpan data historis: ${error.message}`);
    seedWarned = false;
    return {
      id: `hs-${input.period}|${input.product_category}`,
      period: input.period,
      product_category: input.product_category,
      revenue: input.revenue,
      order_count: n,
    };
  },

  async savePredictionLog(log) {
    const series = log.prediction_result.forecast_series;
    const targetPeriod = series.length
      ? `${series[0].period}..${series[series.length - 1].period}`
      : null;
    const { data, error } = await db()
      .from('ai_prediction_logs')
      .insert([
        {
          target_period: targetPeriod,
          input_summary: {
            ...log.input_summary,
            horizon_months: log.horizon_months,
            product_category: log.product_category,
            model_type: log.model_type,
            scenario_uplift_pct: log.scenario_uplift_pct,
          },
          predicted_revenue: log.prediction_result.summary.total_predicted_revenue,
          raw_response: log.prediction_result,
          status: 'success',
        },
      ])
      .select()
      .single();
    if (error || !data) throw new Error(`Gagal menyimpan log prediksi: ${error?.message}`);
    return toPredictionLog(data);
  },

  async listPredictionLogs(limit = 20) {
    const { data, error } = await db()
      .from('ai_prediction_logs')
      .select('*')
      .eq('status', 'success')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new Error(`Gagal mengambil riwayat prediksi: ${error.message}`);
    return (data || []).map(toPredictionLog);
  },
};

let seedWarned = false;

function toPredictionLog(row: any): PredictionLogRecord {
  const s = row.input_summary || {};
  return {
    id: row.id,
    horizon_months: Number(s.horizon_months ?? 0),
    product_category: s.product_category ?? null,
    model_type: s.model_type ?? 'ensemble',
    scenario_uplift_pct: Number(s.scenario_uplift_pct ?? 0),
    input_summary: {
      total_records: Number(s.total_records ?? 0),
      last_period: s.last_period ?? '',
    },
    prediction_result: row.raw_response,
    created_at: row.created_at,
  };
}

export const repo: Repo = isSupabaseConfigured() ? supabaseRepo : memoryRepo;
