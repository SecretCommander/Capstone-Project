import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import {
  analyzeForecastWithAi,
  analyzeRandomForestLabWithAi,
  chatCopilotWithAi,
  estimateOrderWithAi,
} from './server/ai.ts';
import { aggregateHistoricalSeries, generateForecast } from './server/forecasting.ts';
import {
  listForecastRunsFromDb,
  runForecastLabPrediction,
  saveForecastRunToDb,
} from './server/forecastingLab.ts';
import { repo } from './server/repo.ts';
import { isSupabaseConfigured } from './server/config/supabase.js';
import { requireAuth } from './server/middlewares/authMiddleware.js';
import type { ForecastModelId, OrderStatus } from './server/types.ts';
import {
  createOrderSchema,
  getOrdersQuerySchema,
  historicalSaleSchema,
  predictRevenueSchema,
  updateStatusSchema,
} from './server/validation.ts';

async function createServer() {
  const app = express();
  // CORS: batasi lewat FRONTEND_URL (pisahkan dengan koma). Kosong = terbuka (dev).
  const allowedOrigins = (process.env.FRONTEND_URL || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.use(cors(allowedOrigins.length ? { origin: allowedOrigins } : undefined));
  app.use(express.json({ limit: '2mb' }));

  // Auth Supabase bersifat opsional agar UI bawaan (tanpa login) tetap jalan.
  // Set AUTH_REQUIRED=true di produksi untuk mengunci endpoint LLM berbiaya,
  // dan seluruh data bisnis (orders, analytics, predictions). /api/v1/health tetap publik.
  const authRequired = process.env.AUTH_REQUIRED === 'true';
  if (authRequired && !isSupabaseConfigured()) {
    throw new Error('AUTH_REQUIRED=true membutuhkan SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY');
  }
  if (authRequired) {
    app.use(
      [
        '/api/v1/orders',
        '/api/v1/analytics',
        '/api/v1/predictions',
        '/api/v1/ai',
        '/api/forecast',
      ],
      requireAuth
    );
  }

  // 1. Health Check (preserving original contract)
  app.get('/api/v1/health', (_req, res) => {
    return res.json({
      status: 'ok',
      message: 'KriyaTrack API, Forecasting Engine & OpenRouter AI aktif',
      ai_configured: Boolean(
        process.env.OPENROUTER_API_KEY &&
          process.env.OPENROUTER_API_KEY !== 'MY_OPENROUTER_API_KEY'
      ),
      ai_model:
        process.env.OPENROUTER_MODEL?.trim() || 'meta/muse-ember-1.1:free',
      supabase_configured: isSupabaseConfigured(),
      auth_required: authRequired,
      storage: repo.mode, // 'supabase' (persisten) atau 'memory' (demo)
    });
  });

  // 2. Orders CRUD & Status Flow (preserving original KriyaTrack business rules)
  app.post('/api/v1/orders', async (req, res) => {
    const { error, value } = createOrderSchema.validate(req.body, {
      abortEarly: false,
    });
    if (error) {
      return res.status(400).json({
        status: 'fail',
        message: 'Input pesanan tidak valid',
        errors: error.details.map((d) => d.message),
      });
    }

    const totalPrice = value.quantity * value.unit_price;
    if (value.dp_amount > totalPrice) {
      return res.status(400).json({
        status: 'fail',
        message: 'Nominal DP tidak boleh melebihi total harga pesanan',
      });
    }

    const order = await repo.createOrder(value);
    return res.status(201).json({
      status: 'success',
      message: 'Pesanan PO berhasil dibuat',
      data: order,
    });
  });

  app.get('/api/v1/orders', async (req, res) => {
    const { error: queryError, value: filters } = getOrdersQuerySchema.validate(
      {
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      },
      { abortEarly: false }
    );
    if (queryError) {
      return res.status(400).json({
        status: 'fail',
        message: 'Parameter pencarian tidak valid',
        errors: queryError.details.map((d) => d.message),
      });
    }
    const { status, search } = filters;
    const data = await repo.getOrders({ status, search });
    return res.json({
      status: 'success',
      count: data.length,
      data,
    });
  });

  app.get('/api/v1/orders/:id', async (req, res) => {
    const found = await repo.getOrderById(req.params.id);
    if (!found) {
      return res.status(404).json({
        status: 'fail',
        message: 'Pesanan tidak ditemukan',
      });
    }
    return res.json({
      status: 'success',
      data: {
        ...found.order,
        status_logs: found.status_logs,
      },
    });
  });

  app.patch('/api/v1/orders/:id/status', async (req, res) => {
    const { error, value } = updateStatusSchema.validate(req.body, {
      abortEarly: false,
    });
    if (error) {
      return res.status(400).json({
        status: 'fail',
        message: 'Input perubahan status tidak valid',
        errors: error.details.map((d) => d.message),
      });
    }

    const result = await repo.updateOrderStatus(req.params.id, {
      status: value.status as OrderStatus,
      additional_payment: value.additional_payment,
      note: value.note,
    });

    if (result.error) {
      return res.status(result.statusCode || 400).json({
        status: 'fail',
        message: result.error,
      });
    }

    return res.json({
      status: 'success',
      message: 'Status pesanan berhasil diperbarui',
      data: result.data,
    });
  });

  // 3. Analytics & Historical Sales
  app.get('/api/v1/analytics/overview', async (_req, res) => {
    const orders = await repo.getOrders();
    const totalPipelineValue = orders.reduce((s, o) => s + o.total_price, 0);
    const totalDpCollected = orders.reduce(
      (s, o) => s + (o.total_price - o.remaining_amount),
      0
    );
    const outstandingReceivables = orders.reduce(
      (s, o) => s + o.remaining_amount,
      0
    );

    const statusCounts: Record<OrderStatus, number> = {
      DP: 0,
      Produksi: 0,
      Pelunasan: 0,
      'Siap Kirim': 0,
    };
    for (const o of orders) {
      statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;
    }

    const historicalSales = await repo.getHistoricalSales();
    const categories = Array.from(
      new Set(historicalSales.map((h) => h.product_category))
    );
    const categoryBreakdown = categories.map((cat) => {
      const rows = historicalSales.filter(
        (h) => h.product_category === cat
      );
      const rev = rows.reduce((s, r) => s + r.revenue, 0);
      const cnt = rows.reduce((s, r) => s + r.order_count, 0);
      const last3 = rows.slice(-3).reduce((s, r) => s + r.revenue, 0);
      const prev3 = rows.slice(-6, -3).reduce((s, r) => s + r.revenue, 0);
      const momentum =
        prev3 > 0 ? Number((((last3 - prev3) / prev3) * 100).toFixed(1)) : 0;
      return {
        category: cat,
        total_revenue: rev,
        total_orders: cnt,
        avg_order_value: cnt > 0 ? Math.round(rev / cnt) : 0,
        momentum_pct: momentum,
      };
    });

    const monthlyTotals = aggregateHistoricalSeries(historicalSales, null);
    const totalHistoricalRevenue = monthlyTotals.reduce(
      (s, m) => s + m.revenue,
      0
    );

    const quickForecast = generateForecast({
      records: historicalSales,
      productCategory: null,
      horizonMonths: 6,
      modelType: 'ensemble',
    });

    return res.json({
      status: 'success',
      data: {
        kpis: {
          total_historical_revenue: totalHistoricalRevenue,
          total_pipeline_value: totalPipelineValue,
          total_collected: totalDpCollected,
          outstanding_receivables: outstandingReceivables,
          active_orders_count: orders.filter((o) => o.status !== 'Siap Kirim')
            .length,
          total_orders_count: orders.length,
          best_model_mape: quickForecast.selected.metrics.mape,
          best_model_name: quickForecast.selected.metrics.model_name,
        },
        status_counts: statusCounts,
        categories,
        category_breakdown: categoryBreakdown,
        monthly_totals: monthlyTotals,
        overview_forecast: quickForecast.selected,
      },
    });
  });

  app.get('/api/v1/analytics/historical-sales', async (req, res) => {
    const category =
      typeof req.query.product_category === 'string'
        ? req.query.product_category
        : undefined;
    const historicalSales = await repo.getHistoricalSales();
    const rows =
      category && category !== 'Semua'
        ? historicalSales.filter((h) => h.product_category === category)
        : historicalSales;
    const sorted = [...rows].sort((a, b) => b.period.localeCompare(a.period));
    return res.json({
      status: 'success',
      count: sorted.length,
      data: sorted,
    });
  });

  app.post('/api/v1/analytics/historical-sales', async (req, res) => {
    const { error, value } = historicalSaleSchema.validate(req.body, {
      abortEarly: false,
    });
    if (error) {
      return res.status(400).json({
        status: 'fail',
        message: 'Input data historis tidak valid',
        errors: error.details.map((d) => d.message),
      });
    }
    const created = await repo.addHistoricalSale(value);
    return res.status(201).json({
      status: 'success',
      message: 'Data penjualan historis berhasil disimpan',
      data: created,
    });
  });

  // 4. Forecasting Endpoints (compatible with original contract + extended model comparison)
  app.post('/api/v1/predictions/compare', async (req, res) => {
    const { error, value } = predictRevenueSchema.validate(req.body, {
      abortEarly: false,
    });
    if (error) {
      return res.status(400).json({
        status: 'fail',
        message: 'Parameter prediksi tidak valid',
        errors: error.details.map((d) => d.message),
      });
    }

    const historicalSales = await repo.getHistoricalSales();
    try {
      const result = generateForecast({
        records: historicalSales,
        productCategory: value.product_category || null,
        horizonMonths: value.horizon_months,
        modelType: value.model_type as ForecastModelId,
        scenarioUpliftPct: value.scenario_uplift_pct,
      });
      return res.json({
        status: 'success',
        data: result,
      });
    } catch (err) {
      return res.status(400).json({
        status: 'fail',
        message:
          err instanceof Error ? err.message : 'Gagal menjalankan model forecasting',
      });
    }
  });

  app.post('/api/v1/predictions/revenue', async (req, res) => {
    const { error, value } = predictRevenueSchema.validate(req.body, {
      abortEarly: false,
    });
    if (error) {
      return res.status(400).json({
        status: 'fail',
        message: 'Parameter prediksi tidak valid',
        errors: error.details.map((d) => d.message),
      });
    }

    const historicalSales = await repo.getHistoricalSales();
    const category = value.product_category || null;
    const filteredHistory = category
      ? historicalSales.filter((h) => h.product_category === category)
      : historicalSales;

    try {
      const { selected, comparisons } = generateForecast({
        records: historicalSales,
        productCategory: category,
        horizonMonths: value.horizon_months,
        modelType: value.model_type as ForecastModelId,
        scenarioUpliftPct: value.scenario_uplift_pct,
      });

      const savedLog = await repo.savePredictionLog({
        horizon_months: value.horizon_months,
        product_category: category,
        model_type: selected.model_id,
        scenario_uplift_pct: value.scenario_uplift_pct,
        input_summary: {
          total_records: filteredHistory.length,
          last_period:
            selected.historical_series[selected.historical_series.length - 1]
              ?.period || '2026-12',
        },
        prediction_result: selected,
      });

      return res.status(201).json({
        status: 'success',
        message: 'Prediksi berhasil dihasilkan dan disimpan',
        data: savedLog,
        comparisons,
      });
    } catch (err) {
      return res.status(400).json({
        status: 'fail',
        message:
          err instanceof Error ? err.message : 'Gagal menghitung prediksi pendapatan',
      });
    }
  });

  app.get('/api/v1/predictions/history', async (_req, res) => {
    const data = await repo.listPredictionLogs(20);
    return res.json({
      status: 'success',
      count: data.length,
      data,
    });
  });

  // 5. OpenRouter AI Endpoints (server-side only via meta/muse-ember-1.1:free)
  app.post('/api/v1/ai/analyze-forecast', async (req, res) => {
    try {
      const horizonMonths = Number(req.body?.horizon_months) || 6;
      const productCategory =
        typeof req.body?.product_category === 'string' &&
        req.body.product_category !== 'Semua'
          ? req.body.product_category
          : null;
      const modelType = (req.body?.model_type || 'ensemble') as ForecastModelId;
      const scenarioUpliftPct = Number(req.body?.scenario_uplift_pct) || 0;

      const historicalSales = await repo.getHistoricalSales();
      const { selected, comparisons } = generateForecast({
        records: historicalSales,
        productCategory,
        horizonMonths,
        modelType,
        scenarioUpliftPct,
      });

      const orders = await repo.getOrders();
      const activeOrders = orders.filter((o) => o.status !== 'Siap Kirim');
      const analysis = await analyzeForecastWithAi({
        forecast: selected,
        comparisons,
        pipelineSummary: {
          active_orders: activeOrders.length,
          outstanding_receivables: orders.reduce(
            (s, o) => s + o.remaining_amount,
            0
          ),
          total_pipeline_value: activeOrders.reduce(
            (s, o) => s + o.total_price,
            0
          ),
        },
      });

      return res.json({
        status: 'success',
        data: analysis,
      });
    } catch (err) {
      console.error('[OpenRouter Forecast Analysis Error]', err);
      const message =
        err instanceof Error
          ? err.message
          : 'Gagal menjalankan analisis AI OpenRouter';
      const status = message.includes('OPENROUTER_API_KEY') ? 503 : 502;
      return res.status(status).json({
        status: 'error',
        message,
      });
    }
  });

  app.post('/api/v1/ai/estimate-order', async (req, res) => {
    const { product_name, product_category, custom_spec, quantity } =
      req.body || {};
    if (!product_name || !custom_spec) {
      return res.status(400).json({
        status: 'fail',
        message: 'Nama produk dan spesifikasi custom wajib diisi untuk estimasi AI',
      });
    }

    try {
      const estimate = await estimateOrderWithAi({
        product_name: String(product_name),
        product_category: product_category ? String(product_category) : undefined,
        custom_spec: String(custom_spec),
        quantity: Math.max(1, Number(quantity) || 1),
      });
      return res.json({
        status: 'success',
        data: estimate,
      });
    } catch (err) {
      console.error('[OpenRouter Order Estimator Error]', err);
      const message =
        err instanceof Error ? err.message : 'Gagal menghitung estimasi PO via AI';
      const status = message.includes('OPENROUTER_API_KEY') ? 503 : 502;
      return res.status(status).json({
        status: 'error',
        message,
      });
    }
  });

  app.post('/api/v1/ai/chat', async (req, res) => {
    const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    if (messages.length === 0) {
      return res.status(400).json({
        status: 'fail',
        message: 'Pesan percakapan tidak boleh kosong',
      });
    }

    try {
      const orders = await repo.getOrders();
      const historicalSales = await repo.getHistoricalSales();
      const { selected, comparisons } = generateForecast({
        records: historicalSales,
        productCategory: null,
        horizonMonths: 6,
        modelType: 'ensemble',
      });

      const receivablesOrders = orders.filter((o) => o.remaining_amount > 0);
      const businessContext = [
        `Total PO Aktif: ${orders.filter((o) => o.status !== 'Siap Kirim').length} dari ${orders.length} PO.`,
        `Total Piutang Pelunasan: Rp${orders.reduce((s, o) => s + o.remaining_amount, 0).toLocaleString('id-ID')}.`,
        `Daftar PO dengan Sisa Tagihan:\n${receivablesOrders
          .map(
            (o) =>
              `- ${o.order_code} (${o.customer_name}): ${o.product_name} (${o.quantity} unit), Status=${o.status}, Total=Rp${o.total_price.toLocaleString('id-ID')}, Sisa=Rp${o.remaining_amount.toLocaleString('id-ID')}`
          )
          .join('\n')}`,
        `Ringkasan Forecasting 6 Bulan (${selected.model_name}, MAPE ${selected.metrics.mape}%):\n- Total Prediksi: Rp${selected.summary.total_predicted_revenue.toLocaleString('id-ID')}\n- Rata-rata/bulan: Rp${selected.summary.avg_monthly_revenue.toLocaleString('id-ID')}\n- Bulan Puncak: ${selected.summary.peak_month} (Rp${selected.summary.peak_revenue.toLocaleString('id-ID')})`,
        `Perbandingan Model:\n${comparisons
          .map((c) => `- ${c.model_name}: MAPE ${c.mape}%, R² ${c.r_squared}`)
          .join('\n')}`,
        `6 Bulan Historis Terakhir (Semua Kategori):\n${selected.historical_series
          .slice(-6)
          .map((h) => `- ${h.period}: Rp${h.revenue.toLocaleString('id-ID')} (${h.order_count} PO)`)
          .join('\n')}`,
      ].join('\n\n');

      const reply = await chatCopilotWithAi({
        messages,
        businessContext,
      });

      return res.json({
        status: 'success',
        data: { reply },
      });
    } catch (err) {
      console.error('[OpenRouter AI Chat Error]', err);
      const message =
        err instanceof Error ? err.message : 'Gagal menghubungi layanan AI KriyaTrack';
      const status = message.includes('OPENROUTER_API_KEY') ? 503 : 502;
      return res.status(status).json({
        status: 'error',
        message,
      });
    }
  });

  // ==========================================================================
  // 6. Forecasting Lab Dedicated API (/api/forecast*) — Supabase + RF (300 Trees) + OpenRouter
  // ==========================================================================
  app.post('/api/forecast', async (req, res) => {
    const horizon = Number(req.body?.horizon ?? 6);
    const whatIfPct = Number(req.body?.what_if_pct ?? 0);

    if (![3, 6, 9, 12].includes(horizon)) {
      return res.status(400).json({
        status: 'fail',
        message: 'Horizon prediksi harus 3, 6, 9, atau 12 bulan',
      });
    }

    try {
      const result = await runForecastLabPrediction({
        horizon,
        what_if_pct: whatIfPct,
      });
      return res.json({
        status: 'success',
        data: result,
      });
    } catch (err) {
      return res.status(500).json({
        status: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Gagal memuat data Forecasting Lab',
      });
    }
  });

  app.get('/api/forecast/history', async (_req, res) => {
    try {
      const result = await listForecastRunsFromDb();
      return res.json({
        status: 'success',
        count: result.runs.length,
        storage_source: result.storage_source,
        data: result.runs,
      });
    } catch (err) {
      return res.status(500).json({
        status: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Gagal mengambil riwayat Forecasting Lab',
      });
    }
  });

  app.post('/api/forecast/history', async (req, res) => {
    const horizon = Number(req.body?.horizon_months ?? 6);
    const whatIfPct = Number(req.body?.what_if_pct ?? 0);
    const items = Array.isArray(req.body?.items) ? req.body.items : [];

    if (![3, 6, 9, 12].includes(horizon) || items.length === 0) {
      return res.status(400).json({
        status: 'fail',
        message: 'Data horizon dan detail item prediksi bulanan wajib valid',
      });
    }

    try {
      const saved = await saveForecastRunToDb({
        horizon_months: horizon,
        what_if_pct: whatIfPct,
        total_projected_revenue: Number(req.body?.total_projected_revenue ?? 0),
        avg_monthly_revenue: Number(req.body?.avg_monthly_revenue ?? 0),
        estimated_total_po: Number(req.body?.estimated_total_po ?? 0),
        estimated_dp_inflow: Number(req.body?.estimated_dp_inflow ?? 0),
        ai_analysis:
          typeof req.body?.ai_analysis === 'string'
            ? req.body.ai_analysis
            : null,
        items,
      });
      return res.status(201).json({
        status: 'success',
        message: 'Riwayat prediksi Random Forest berhasil disimpan',
        storage_source: saved.storage_source,
        notice: saved.notice,
        data: saved.run,
      });
    } catch (err) {
      return res.status(500).json({
        status: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan riwayat Forecasting Lab',
      });
    }
  });

  app.post('/api/forecast/analyze', async (req, res) => {
    const horizon = Number(req.body?.horizon ?? 6);
    const whatIfPct = Number(req.body?.what_if_pct ?? 0);

    try {
      const forecastPayload = await runForecastLabPrediction({
        horizon: [3, 6, 9, 12].includes(horizon) ? horizon : 6,
        what_if_pct: whatIfPct,
      });

      const orders = await repo.getOrders();
      const activeOrders = orders.filter((o) => o.status !== 'Siap Kirim');

      const analysis = await analyzeRandomForestLabWithAi({
        model_name: forecastPayload.model_name,
        metrics: forecastPayload.metrics,
        horizon: forecastPayload.horizon,
        what_if_pct: forecastPayload.what_if_pct,
        actuals: forecastPayload.actuals,
        predictions: forecastPayload.predictions,
        summary: forecastPayload.summary,
        pipelineSummary: {
          active_orders: activeOrders.length,
          outstanding_receivables: orders.reduce(
            (s, o) => s + o.remaining_amount,
            0
          ),
          total_pipeline_value: activeOrders.reduce(
            (s, o) => s + o.total_price,
            0
          ),
        },
      });

      return res.json({
        status: 'success',
        data: analysis,
      });
    } catch (err) {
      console.error('[OpenRouter /api/forecast/analyze Error]', err);
      const message =
        err instanceof Error
          ? err.message
          : 'Gagal menjalankan analisis AI OpenRouter';
      const status = message.includes('OPENROUTER_API_KEY') ? 503 : 502;
      return res.status(status).json({
        status: 'error',
        message,
      });
    }
  });

  // JSON body rusak -> 400 (bukan 500)
  app.use(
    (
      err: any,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (err?.type === 'entity.parse.failed') {
        return res.status(400).json({ status: 'fail', message: 'Format JSON tidak valid' });
      }
      return next(err);
    }
  );

  // Error handler terpusat (Express 5 meneruskan error handler async ke sini).
  // Detail error internal hanya di log server, tidak dikirim ke klien.
  app.use(
    (
      err: any,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error('[server error]', err);
      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan internal pada server',
      });
    }
  );

  // Backend murni API: semua rute yang tidak dikenal -> 404 JSON.
  // Front-end dihosting terpisah (lihat folder frontend/ dan docs/API.md).
  app.use((_req, res) => {
    return res.status(404).json({
      status: 'fail',
      message: 'Endpoint tidak ditemukan',
    });
  });

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KriyaTrack API running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start KriyaTrack server:', err);
  process.exit(1);
});
