require('dotenv').config();
const express = require('express');
const cors = require('cors');
const supabase = require('./src/config/supabase');
const orderRoutes = require('./src/routes/orderRoutes');
const predictionRoutes = require('./src/routes/predictionRoutes');
const { requireAuth } = require('./src/middlewares/authMiddleware');

const app = express();

// CORS: batasi ke domain front-end (pisahkan dengan koma jika lebih dari satu).
// Jika FRONTEND_URL kosong (mode dev), semua origin diizinkan.
const allowedOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

if (allowedOrigins.length === 0) {
  console.warn('[PERINGATAN] FRONTEND_URL belum diatur: CORS terbuka untuk semua origin.');
}

app.use(cors(allowedOrigins.length ? { origin: allowedOrigins } : undefined));
app.use(express.json());

// Publik: hanya untuk cek koneksi, tanpa detail error.
app.get('/api/v1/health', async (req, res) => {
  const { error } = await supabase.from('orders').select('id').limit(1);

  if (error) {
    console.error('[health] Supabase error:', error.message);
    return res.status(500).json({
      status: 'error',
      message: 'Koneksi Supabase gagal'
    });
  }

  return res.json({
    status: 'ok',
    message: 'KriyaTrack API & Supabase terhubung'
  });
});

// Semua endpoint di bawah ini wajib login (Bearer token Supabase).
app.use('/api/v1/orders', requireAuth, orderRoutes);
app.use('/api/v1/predictions', requireAuth, predictionRoutes);

app.use((req, res) => {
  return res.status(404).json({
    status: 'fail',
    message: 'Endpoint tidak ditemukan'
  });
});

app.use((err, req, res, next) => {
  // Body JSON rusak dari klien -> 400, bukan 500
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      status: 'fail',
      message: 'Format JSON tidak valid'
    });
  }

  console.error(err);
  return res.status(500).json({
    status: 'error',
    message: 'Terjadi kesalahan internal pada server'
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server aktif di http://localhost:${PORT}`);
});
