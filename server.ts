import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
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
import { store } from './server/store.ts';
import type { ForecastModelId, OrderStatus } from './server/types.ts';
import {
  createOrderSchema,
  historicalSaleSchema,
  predictRevenueSchema,
  updateStatusSchema,
} from './server/validation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function createServer() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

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
    });
  });

  // 2. Orders CRUD & Status Flow (preserving original KriyaTrack business rules)
  app.post('/api/v1/orders', (req, res) => {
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

    const order = store.createOrder(value);
    return res.status(201).json({
      status: 'success',
      message: 'Pesanan PO berhasil dibuat',
      data: order,
    });
  });

  app.get('/api/v1/orders', (req, res) => {
    const status =
      typeof req.query.status === 'string' ? req.query.status : undefined;
    const search =
      typeof req.query.search === 'string' ? req.query.search : undefined;
    const data = store.getOrders({ status, search });
    return res.json({
      status: 'success',
      count: data.length,
      data,
    });
  });

  app.get('/api/v1/orders/:id', (req, res) => {
    const found = store.getOrderById(req.params.id);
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

  app.patch('/api/v1/orders/:id/status', (req, res) => {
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

    const result = store.updateOrderStatus(req.params.id, {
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
  app.get('/api/v1/analytics/overview', (_req, res) => {
    const orders = store.getOrders();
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

    const categories = Array.from(
      new Set(store.historicalSales.map((h) => h.product_category))
    );
    const categoryBreakdown = categories.map((cat) => {
      const rows = store.historicalSales.filter(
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

    const monthlyTotals = aggregateHistoricalSeries(store.historicalSales, null);
    const totalHistoricalRevenue = monthlyTotals.reduce(
      (s, m) => s + m.revenue,
      0
    );

    const quickForecast = generateForecast({
      records: store.historicalSales,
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

  app.get('/api/v1/analytics/historical-sales', (req, res) => {
    const category =
      typeof req.query.product_category === 'string'
        ? req.query.product_category
        : undefined;
    const rows =
      category && category !== 'Semua'
        ? store.historicalSales.filter((h) => h.product_category === category)
        : store.historicalSales;
    const sorted = [...rows].sort((a, b) => b.period.localeCompare(a.period));
    return res.json({
      status: 'success',
      count: sorted.length,
      data: sorted,
    });
  });

  app.post('/api/v1/analytics/historical-sales', (req, res) => {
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
    const created = store.addHistoricalSale(value);
    return res.status(201).json({
      status: 'success',
      message: 'Data penjualan historis berhasil disimpan',
      data: created,
    });
  });

  // 4. Forecasting Endpoints (compatible with original contract + extended model comparison)
  app.post('/api/v1/predictions/compare', (req, res) => {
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

    try {
      const result = generateForecast({
        records: store.historicalSales,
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

    const category = value.product_category || null;
    const filteredHistory = category
      ? store.historicalSales.filter((h) => h.product_category === category)
      : store.historicalSales;

    try {
      const { selected, comparisons } = generateForecast({
        records: store.historicalSales,
        productCategory: category,
        horizonMonths: value.horizon_months,
        modelType: value.model_type as ForecastModelId,
        scenarioUpliftPct: value.scenario_uplift_pct,
      });

      const savedLog = store.savePredictionLog({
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

  app.get('/api/v1/predictions/history', (_req, res) => {
    const data = store.predictionLogs.slice(0, 20);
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

      const { selected, comparisons } = generateForecast({
        records: store.historicalSales,
        productCategory,
        horizonMonths,
        modelType,
        scenarioUpliftPct,
      });

      const orders = store.getOrders();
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
      const orders = store.getOrders();
      const { selected, comparisons } = generateForecast({
        records: store.historicalSales,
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

      const orders = store.getOrders();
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

  // Fallback for unknown API routes
  app.use('/api', (_req, res) => {
    return res.status(404).json({
      status: 'fail',
      message: 'Endpoint tidak ditemukan',
    });
  });

  // Vite dev middleware or production static assets
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');
  if (!isProd || !fs.existsSync(distDir)) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KriyaTrack server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start KriyaTrack server:', err);
  process.exit(1);
});
