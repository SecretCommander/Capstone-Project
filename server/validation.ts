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
