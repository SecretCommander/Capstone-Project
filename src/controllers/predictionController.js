const axios = require('axios');
const supabase = require('../config/supabase');
const { predictRevenueSchema } = require('../validations/predictionValidation');

// POST /api/v1/predictions/revenue
const generateRevenuePrediction = async (req, res) => {
  const { error, value } = predictRevenueSchema.validate(req.body, { abortEarly: false });
  if (error) {
    return res.status(400).json({
      status: 'fail',
      message: 'Parameter prediksi tidak valid',
      errors: error.details.map((d) => d.message)
    });
  }

  const fastApiUrl = process.env.FASTAPI_URL;
  if (!fastApiUrl) {
    return res.status(503).json({
      status: 'error',
      message: 'Konfigurasi FASTAPI_URL belum diatur di server'
    });
  }

  // 1. Ambil data penjualan historis dari Supabase
  let salesQuery = supabase
    .from('historical_sales')
    .select('*')
    .order('period', { ascending: true });

  if (value.product_category) {
    salesQuery = salesQuery.eq('product_category', value.product_category);
  }

  const { data: historicalSales, error: salesError } = await salesQuery;

  if (salesError) {
    console.error('[prediction] historical_sales gagal:', salesError.message);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil data historical_sales'
    });
  }

  // 2. Teruskan ke service FastAPI milik tim AI Engineer
  let aiResponse;
  try {
    const response = await axios.post(
      `${fastApiUrl}/predict/revenue`,
      {
        horizon_months: value.horizon_months,
        product_category: value.product_category || null,
        historical_data: historicalSales || []
      },
      { timeout: 15000 }
    );
    aiResponse = response.data;
  } catch (err) {
    console.error('[prediction] FastAPI gagal:', err.response?.data || err.message);
    return res.status(502).json({
      status: 'error',
      message: 'Gagal terhubung ke layanan AI (FastAPI)'
    });
  }

  // 3. Simpan hasil prediksi ke ai_prediction_logs
  const { data: savedLog, error: logError } = await supabase
    .from('ai_prediction_logs')
    .insert([
      {
        horizon_months: value.horizon_months,
        product_category: value.product_category || null,
        input_summary: { total_records: historicalSales?.length || 0 },
        prediction_result: aiResponse
      }
    ])
    .select()
    .single();

  if (logError) {
    console.error('[prediction] simpan log gagal:', logError.message);
    return res.status(500).json({
      status: 'error',
      message: 'Prediksi berhasil, tetapi gagal menyimpan log ke database',
      prediction: aiResponse
    });
  }

  return res.status(201).json({
    status: 'success',
    message: 'Prediksi berhasil dihasilkan dan disimpan',
    data: savedLog
  });
};

// GET /api/v1/predictions/history
const getPredictionHistory = async (req, res) => {
  const { data, error } = await supabase
    .from('ai_prediction_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) {
    console.error('[prediction] history gagal:', error.message);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil riwayat prediksi'
    });
  }

  return res.json({
    status: 'success',
    count: data.length,
    data
  });
};

module.exports = { generateRevenuePrediction, getPredictionHistory };