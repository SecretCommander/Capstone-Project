import Joi from 'joi';

export const createOrderSchema = Joi.object({
  customer_name: Joi.string().trim().min(2).required().messages({
    'string.empty': 'Nama pelanggan wajib diisi',
    'any.required': 'Nama pelanggan wajib diisi',
  }),
  contact: Joi.string().trim().min(5).required().messages({
    'string.empty': 'Kontak pelanggan wajib diisi',
    'any.required': 'Kontak pelanggan wajib diisi',
  }),
  product_name: Joi.string().trim().min(2).required().messages({
    'string.empty': 'Nama produk wajib diisi',
    'any.required': 'Nama produk wajib diisi',
  }),
  product_category: Joi.string().trim().allow('', null).default(null), // null -> diturunkan dari nama produk
  // Atribut produk ala front-end (Size, Varian Warna, Catatan). `custom_spec` tetap
  // diterima untuk kompatibilitas; bila kosong disusun dari size/color/notes.
  custom_spec: Joi.string().trim().allow('', null).default(''),
  size: Joi.string().trim().max(50).allow('', null).default(''),
  color: Joi.string().trim().max(50).allow('', null).default(''),
  notes: Joi.string().trim().max(500).allow('', null).default(''),
  quantity: Joi.number().integer().min(1).required().messages({
    'number.min': 'Kuantitas minimal 1',
    'any.required': 'Kuantitas wajib diisi',
  }),
  unit_price: Joi.number().positive().required().messages({
    'number.positive': 'Harga satuan harus lebih dari 0',
    'any.required': 'Harga satuan wajib diisi',
  }),
  dp_amount: Joi.number().min(0).default(0).messages({
    'number.min': 'Nominal DP tidak boleh negatif',
  }),
  // Front-end mengisi alamat dari kolom catatan, sehingga boleh kosong.
  shipping_address: Joi.string().trim().max(500).allow('', null).default(''),
});

export const updateOrderSchema = Joi.object({
  customer_name: Joi.string().trim().min(2).messages({
    'string.empty': 'Nama pelanggan tidak boleh kosong',
    'string.min': 'Nama pelanggan minimal 2 karakter',
  }),
  contact: Joi.string().trim().min(5).messages({
    'string.empty': 'Kontak pelanggan tidak boleh kosong',
    'string.min': 'Kontak minimal 5 karakter',
  }),
  product_name: Joi.string().trim().min(2).messages({
    'string.empty': 'Nama produk tidak boleh kosong',
    'string.min': 'Nama produk minimal 2 karakter',
  }),
  size: Joi.string().trim().max(50).allow('', null),
  color: Joi.string().trim().max(50).allow('', null),
  notes: Joi.string().trim().max(500).allow('', null),
  quantity: Joi.number().integer().min(1).messages({ 'number.min': 'Kuantitas minimal 1' }),
  unit_price: Joi.number().positive().messages({
    'number.positive': 'Harga satuan harus lebih dari 0',
  }),
  shipping_address: Joi.string().trim().max(500).allow('', null),
})
  .min(1)
  .messages({ 'object.min': 'Sertakan minimal satu field yang diubah' });

export const updateStatusSchema = Joi.object({
  status: Joi.string()
    .valid('DP', 'Produksi', 'Pelunasan', 'Siap Kirim', 'Selesai')
    .required()
    .messages({
      'any.only':
        'Status harus salah satu dari: DP, Produksi, Pelunasan, Siap Kirim, Selesai',
      'any.required': 'Status baru wajib diisi',
    }),
  additional_payment: Joi.number().min(0).default(0),
  note: Joi.string().trim().allow('', null),
});

export const predictRevenueSchema = Joi.object({
  horizon_months: Joi.number().integer().min(1).max(12).default(6).messages({
    'number.min': 'Horizon prediksi minimal 1 bulan',
    'number.max': 'Horizon prediksi maksimal 12 bulan',
  }),
  product_category: Joi.string().trim().allow('', null),
  model_type: Joi.string()
    .valid('ensemble', 'holt_winters', 'seasonal_linear', 'weighted_ma')
    .default('ensemble'),
  scenario_uplift_pct: Joi.number().min(-30).max(50).default(0),
});

export const historicalSaleSchema = Joi.object({
  period: Joi.string()
    .pattern(/^\d{4}-(0[1-9]|1[0-2])$/)
    .required()
    .messages({
      'string.pattern.base': 'Format periode harus YYYY-MM (contoh: 2027-01)',
    }),
  product_category: Joi.string().trim().min(2).required(),
  revenue: Joi.number().min(0).required(),
  order_count: Joi.number().integer().min(1).max(1000).required(),
});

// Status 'Semua' dipakai UI sebagai "tanpa filter".
export const getOrdersQuerySchema = Joi.object({
  status: Joi.string()
    .valid('Semua', 'DP', 'Produksi', 'Pelunasan', 'Siap Kirim', 'Selesai')
    .messages({ 'any.only': 'Filter status tidak valid' }),
  // Hanya karakter aman: dipakai dalam filter query Supabase.
  search: Joi.string()
    .trim()
    .max(50)
    .pattern(/^[\p{L}\p{N} .\-_]*$/u)
    .allow('')
    .messages({
      'string.pattern.base': 'Kata kunci pencarian mengandung karakter yang tidak diizinkan',
      'string.max': 'Kata kunci pencarian maksimal 50 karakter',
    }),
});

// ---------------------------------------------------------------------------
// Batch Open PO (definisi batch dikelola dari halaman /batch front-end)
// Batas disamakan dengan validasi front-end: judul, slug, deadline YYYY-MM-DD,
// minimal 1 produk, field bertipe select minimal 2 opsi.
// ---------------------------------------------------------------------------
import { randomUUID } from 'node:crypto';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// ID produk/field dipertahankan apa adanya (jawaban pelanggan merujuk fieldId, harga mengikuti
// produk). Bila tidak dikirim, dibuatkan UUID sekali saat disimpan.
const idField = Joi.string()
  .trim()
  .min(1)
  .max(100)
  .default(() => randomUUID());

const batchProductSchema = Joi.object({
  id: idField,
  name: Joi.string().trim().min(1).max(150).required().messages({
    'any.required': 'Nama produk batch wajib diisi',
    'string.empty': 'Nama produk batch wajib diisi',
  }),
  price: Joi.number().positive().required().messages({
    'any.required': 'Harga produk batch wajib diisi',
    'number.positive': 'Harga produk batch harus lebih dari 0',
    'number.base': 'Harga produk batch harus berupa angka',
  }),
  sizes: Joi.array().items(Joi.string().trim().max(50)).max(50).default([]),
  colors: Joi.array().items(Joi.string().trim().max(50)).max(50).default([]),
}).unknown(true); // field lain milik front-end (gambar, dsb.) disimpan apa adanya

const batchFieldSchema = Joi.object({
  id: idField,
  label: Joi.string().trim().min(1).max(300).required().messages({
    'any.required': 'Label field batch wajib diisi',
    'string.empty': 'Label field batch wajib diisi',
  }),
  type: Joi.string().trim().max(30),
  required: Joi.boolean(),
  // Field bertipe select wajib punya minimal 2 opsi.
  options: Joi.when('type', {
    is: 'select',
    then: Joi.array().min(2).max(100).required().messages({
      'array.min': 'Field bertipe select minimal punya 2 opsi',
      'any.required': 'Field bertipe select minimal punya 2 opsi',
    }),
    otherwise: Joi.array().max(100),
  }),
}).unknown(true);

const dateOnly = Joi.string()
  .trim()
  .pattern(DATE_PATTERN)
  .custom((v, helpers) => {
    const d = new Date(`${v}T00:00:00Z`);
    return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v
      ? helpers.error('date.invalid')
      : v;
  })
  .messages({
    'string.pattern.base': 'Tenggat harus berformat YYYY-MM-DD (contoh: 2026-12-31)',
    'date.invalid': 'Tanggal tenggat tidak valid',
  });

const batchFields = {
  title: Joi.string().trim().min(2).max(150).messages({
    'string.empty': 'Judul batch wajib diisi',
    'string.min': 'Judul batch minimal 2 karakter',
  }),
  slug: Joi.string().trim().lowercase().max(80).pattern(SLUG_PATTERN).messages({
    'string.pattern.base': 'Slug hanya huruf kecil, angka, dan tanda minus (contoh: open-po-desember-2026)',
  }),
  description: Joi.string().trim().max(2000).allow('', null),
  deadline: dateOnly.allow(null),
  status: Joi.string().trim().lowercase().max(30).messages({
    'string.empty': 'Status batch tidak boleh kosong',
  }),
  products: Joi.array()
    .items(batchProductSchema)
    .min(1)
    .max(100)
    .unique('id')
    .messages({
      'array.min': 'Batch minimal punya 1 produk',
      'array.unique': 'ID produk dalam satu batch tidak boleh kembar',
    }),
  fields: Joi.array()
    .items(batchFieldSchema)
    .max(50)
    .unique('id')
    .messages({ 'array.unique': 'ID field dalam satu batch tidak boleh kembar' }),
};

export const createBatchSchema = Joi.object({
  ...batchFields,
  title: batchFields.title.required().messages({ 'any.required': 'Judul batch wajib diisi' }),
  status: batchFields.status.default('draft'),
  products: batchFields.products
    .required()
    .messages({ 'any.required': 'Batch minimal punya 1 produk' }),
  fields: batchFields.fields.default([]),
});

export const updateBatchSchema = Joi.object(batchFields)
  .min(1)
  .messages({ 'object.min': 'Sertakan minimal satu field yang diubah' });

export const getBatchesQuerySchema = Joi.object({
  status: Joi.string().trim().lowercase().max(30),
  search: Joi.string()
    .trim()
    .max(50)
    .pattern(/^[\p{L}\p{N} .\-_]*$/u)
    .allow('')
    .messages({
      'string.pattern.base': 'Kata kunci pencarian mengandung karakter yang tidak diizinkan',
      'string.max': 'Kata kunci pencarian maksimal 50 karakter',
    }),
});

export { SLUG_PATTERN };
