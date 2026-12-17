import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { normalizeSupabaseKey, normalizeSupabaseUrl } from './config/supabase.js';
import {
  generateFutureCalendarFeatures,
  getRandomForestTrees,
  predictRandomForest,
} from './rfModel.ts';

export interface FlMonthlyActual {
  id?: string;
  month_period: string;
  month_start: string;
  year: number;
  month: number;
  month_index: number;
  month_sin: number;
  month_cos: number;
  monthly_revenue: number;
  total_orders: number;
  total_units: number;
  avg_order_value: number;
  dataset_split: 'train' | 'test';
  created_at?: string;
}

export interface FlForecastItem {
  id?: string;
  run_id?: string;
  step_ahead: number;
  month_period: string;
  month_index: number;
  month_sin: number;
  month_cos: number;
  baseline_revenue: number;
  projected_revenue: number;
  lower_80: number;
  upper_80: number;
  estimated_po: number;
  estimated_dp: number;
}

export interface FlForecastRun {
  id: string;
  model_name: string;
  horizon_months: number;
  what_if_pct: number;
  total_projected_revenue: number;
  avg_monthly_revenue: number;
  estimated_total_po: number;
  estimated_dp_inflow: number;
  mape_score: number;
  mae_score: number;
  rmse_score: number;
  ai_analysis: string | null;
  created_at: string;
  items?: FlForecastItem[];
  storage_source?: 'supabase' | 'local_fallback';
}

export const RF_MODEL_CONFIG = {
  model_name: 'Random Forest Regressor (A_calendar)',
  mape_score: 7.23,
  mae_score: 786631.89,
  rmse_score: 973520.89,
  default_aov: 58200,
  default_dp_ratio: 0.42,
  z_score_80: 1.2816,
} as const;

export const FL_MONTHLY_ACTUALS_SEED: FlMonthlyActual[] = [
  { month_period: '2024-12', month_start: '2024-12-01', year: 2024, month: 12, month_index: 1, month_sin: 0.0, month_cos: 1.0, monthly_revenue: 9520500, total_orders: 169, total_units: 272, avg_order_value: 56334.32, dataset_split: 'train' },
  { month_period: '2025-01', month_start: '2025-01-01', year: 2025, month: 1, month_index: 2, month_sin: 0.5, month_cos: 0.87, monthly_revenue: 7750000, total_orders: 136, total_units: 224, avg_order_value: 56985.29, dataset_split: 'train' },
  { month_period: '2025-02', month_start: '2025-02-01', year: 2025, month: 2, month_index: 3, month_sin: 0.87, month_cos: 0.5, monthly_revenue: 8119000, total_orders: 150, total_units: 221, avg_order_value: 54126.67, dataset_split: 'train' },
  { month_period: '2025-03', month_start: '2025-03-01', year: 2025, month: 3, month_index: 4, month_sin: 1.0, month_cos: 0.0, monthly_revenue: 10315500, total_orders: 173, total_units: 302, avg_order_value: 59627.17, dataset_split: 'train' },
  { month_period: '2025-04', month_start: '2025-04-01', year: 2025, month: 4, month_index: 5, month_sin: 0.87, month_cos: -0.5, monthly_revenue: 9893000, total_orders: 171, total_units: 275, avg_order_value: 57853.8, dataset_split: 'train' },
  { month_period: '2025-05', month_start: '2025-05-01', year: 2025, month: 5, month_index: 6, month_sin: 0.5, month_cos: -0.87, monthly_revenue: 8903500, total_orders: 158, total_units: 250, avg_order_value: 56351.27, dataset_split: 'train' },
  { month_period: '2025-06', month_start: '2025-06-01', year: 2025, month: 6, month_index: 7, month_sin: 0.0, month_cos: -1.0, monthly_revenue: 8448000, total_orders: 145, total_units: 235, avg_order_value: 58262.07, dataset_split: 'train' },
  { month_period: '2025-07', month_start: '2025-07-01', year: 2025, month: 7, month_index: 8, month_sin: -0.5, month_cos: -0.87, monthly_revenue: 7348000, total_orders: 130, total_units: 210, avg_order_value: 56523.08, dataset_split: 'train' },
  { month_period: '2025-08', month_start: '2025-08-01', year: 2025, month: 8, month_index: 9, month_sin: -0.87, month_cos: -0.5, monthly_revenue: 8182500, total_orders: 142, total_units: 230, avg_order_value: 57623.24, dataset_split: 'train' },
  { month_period: '2025-09', month_start: '2025-09-01', year: 2025, month: 9, month_index: 10, month_sin: -1.0, month_cos: 0.0, monthly_revenue: 8290000, total_orders: 146, total_units: 238, avg_order_value: 56780.82, dataset_split: 'train' },
  { month_period: '2025-10', month_start: '2025-10-01', year: 2025, month: 10, month_index: 11, month_sin: -0.87, month_cos: 0.5, monthly_revenue: 9127000, total_orders: 159, total_units: 260, avg_order_value: 57402.52, dataset_split: 'train' },
  { month_period: '2025-11', month_start: '2025-11-01', year: 2025, month: 11, month_index: 12, month_sin: -0.5, month_cos: 0.87, monthly_revenue: 10678500, total_orders: 182, total_units: 305, avg_order_value: 58673.08, dataset_split: 'train' },
  { month_period: '2025-12', month_start: '2025-12-01', year: 2025, month: 12, month_index: 13, month_sin: 0.0, month_cos: 1.0, monthly_revenue: 9803000, total_orders: 170, total_units: 280, avg_order_value: 57664.71, dataset_split: 'train' },
  { month_period: '2026-01', month_start: '2026-01-01', year: 2026, month: 1, month_index: 14, month_sin: 0.5, month_cos: 0.87, monthly_revenue: 8261500, total_orders: 144, total_units: 232, avg_order_value: 57371.53, dataset_split: 'train' },
  { month_period: '2026-02', month_start: '2026-02-01', year: 2026, month: 2, month_index: 15, month_sin: 0.87, month_cos: 0.5, monthly_revenue: 10352500, total_orders: 176, total_units: 295, avg_order_value: 58821.02, dataset_split: 'train' },
  { month_period: '2026-03', month_start: '2026-03-01', year: 2026, month: 3, month_index: 16, month_sin: 1.0, month_cos: 0.0, monthly_revenue: 10661500, total_orders: 181, total_units: 304, avg_order_value: 58903.31, dataset_split: 'train' },
  { month_period: '2026-04', month_start: '2026-04-01', year: 2026, month: 4, month_index: 17, month_sin: 0.87, month_cos: -0.5, monthly_revenue: 11161500, total_orders: 189, total_units: 318, avg_order_value: 59055.56, dataset_split: 'train' },
  { month_period: '2026-05', month_start: '2026-05-01', year: 2026, month: 5, month_index: 18, month_sin: 0.5, month_cos: -0.87, monthly_revenue: 10133000, total_orders: 172, total_units: 288, avg_order_value: 58912.79, dataset_split: 'train' },
  { month_period: '2026-06', month_start: '2026-06-01', year: 2026, month: 6, month_index: 19, month_sin: 0.0, month_cos: -1.0, monthly_revenue: 9066000, total_orders: 156, total_units: 258, avg_order_value: 58115.38, dataset_split: 'train' },
  { month_period: '2026-07', month_start: '2026-07-01', year: 2026, month: 7, month_index: 20, month_sin: -0.5, month_cos: -0.87, monthly_revenue: 9523000, total_orders: 164, total_units: 270, avg_order_value: 58067.07, dataset_split: 'test' },
  { month_period: '2026-08', month_start: '2026-08-01', year: 2026, month: 8, month_index: 21, month_sin: -0.87, month_cos: -0.5, monthly_revenue: 10168000, total_orders: 174, total_units: 289, avg_order_value: 58436.78, dataset_split: 'test' },
  { month_period: '2026-09', month_start: '2026-09-01', year: 2026, month: 9, month_index: 22, month_sin: -1.0, month_cos: 0.0, monthly_revenue: 10172500, total_orders: 175, total_units: 291, avg_order_value: 58128.57, dataset_split: 'test' },
  { month_period: '2026-10', month_start: '2026-10-01', year: 2026, month: 10, month_index: 23, month_sin: -0.87, month_cos: 0.5, monthly_revenue: 10926500, total_orders: 185, total_units: 310, avg_order_value: 59062.16, dataset_split: 'test' },
  { month_period: '2026-11', month_start: '2026-11-01', year: 2026, month: 11, month_index: 24, month_sin: -0.5, month_cos: 0.87, monthly_revenue: 11360500, total_orders: 192, total_units: 322, avg_order_value: 59169.27, dataset_split: 'test' },
];

const localForecastRuns: FlForecastRun[] = [];

export function getSupabaseAdmin(): SupabaseClient | null {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL);
  const key = normalizeSupabaseKey(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!url || !key || url.includes('your-project-id')) {
    return null;
  }
  try {
    return createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  } catch (err) {
    // Konfigurasi salah tidak boleh membuat endpoint 500: jatuh ke data lokal.
    console.error('[forecastingLab] Gagal membuat klien Supabase:', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function fetchMonthlyActuals(): Promise<{
  rows: FlMonthlyActual[];
  supabase_connected: boolean;
  notice?: string;
}> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return {
      rows: FL_MONTHLY_ACTUALS_SEED,
      supabase_connected: false,
      notice:
        'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diatur — memakai 24 data lokal Chiessewby.',
    };
  }

  try {
    const { data, error } = await supabase
      .from('fl_monthly_actuals')
      .select('*')
      .order('month_index', { ascending: true });

    if (error) {
      return {
        rows: FL_MONTHLY_ACTUALS_SEED,
        supabase_connected: false,
        notice: `Tabel fl_monthly_actuals belum tersedia di Supabase (${error.message}). Menjalankan fallback 24 data lokal Chiessewby.`,
      };
    }

    if (!data || data.length === 0) {
      return {
        rows: FL_MONTHLY_ACTUALS_SEED,
        supabase_connected: false,
        notice:
          'Tabel fl_monthly_actuals di Supabase masih kosong — jalankan SQL seed di supabase/forecasting_lab_schema.sql. Memakai 24 data lokal Chiessewby.',
      };
    }

    const normalized: FlMonthlyActual[] = data.map((row) => ({
      id: row.id,
      month_period: String(row.month_period),
      month_start: String(row.month_start),
      year: Number(row.year),
      month: Number(row.month),
      month_index: Number(row.month_index),
      month_sin: Number(row.month_sin),
      month_cos: Number(row.month_cos),
      monthly_revenue: Number(row.monthly_revenue),
      total_orders: Number(row.total_orders),
      total_units: Number(row.total_units),
      avg_order_value: Number(row.avg_order_value),
      dataset_split: row.dataset_split === 'test' ? 'test' : 'train',
      created_at: row.created_at,
    }));

    return { rows: normalized, supabase_connected: true };
  } catch (err) {
    return {
      rows: FL_MONTHLY_ACTUALS_SEED,
      supabase_connected: false,
      notice: `Gagal membaca Supabase (${err instanceof Error ? err.message : 'unknown error'}). Memakai 24 data lokal Chiessewby.`,
    };
  }
}

export async function runForecastLabPrediction(input: {
  horizon: number;
  what_if_pct: number;
}): Promise<{
  model_name: string;
  metrics: {
    mape_score: number;
    mae_score: number;
    rmse_score: number;
  };
  horizon: number;
  what_if_pct: number;
  last_month_index: number;
  last_month_period: string;
  actuals: FlMonthlyActual[];
  predictions: FlForecastItem[];
  summary: {
    total_projected_revenue: number;
    avg_monthly_revenue: number;
    estimated_total_po: number;
    estimated_dp_inflow: number;
    peak_month: string;
    peak_revenue: number;
  };
  status_flags: {
    supabase_connected: boolean;
    rf_trees_count: number;
    notices: string[];
  };
}> {
  const horizon = [3, 6, 9, 12].includes(input.horizon) ? input.horizon : 6;
  const what_if_pct = Math.max(-30, Math.min(50, Number(input.what_if_pct) || 0));

  const actualsRes = await fetchMonthlyActuals();
  const actuals = actualsRes.rows;
  const lastRow = actuals[actuals.length - 1];
  const last_month_index = lastRow?.month_index ?? 24;
  const last_month_period = lastRow?.month_period ?? '2026-11';

  const notices: string[] = [];
  if (actualsRes.notice) notices.push(actualsRes.notice);

  const rfTreesCount = getRandomForestTrees().length;
  const futureCalendar = generateFutureCalendarFeatures({
    lastMonthIndex: last_month_index,
    lastMonthPeriod: last_month_period,
    horizon,
  });

  const upliftMultiplier = 1 + what_if_pct / 100;
  const halfBand80 = RF_MODEL_CONFIG.z_score_80 * RF_MODEL_CONFIG.rmse_score;

  const predictions: FlForecastItem[] = futureCalendar.map((feat) => {
    const rawBaseline = predictRandomForest([
      feat.month_index,
      feat.month_sin,
      feat.month_cos,
    ]);
    const baseline_revenue = Math.round(rawBaseline);
    const projected_revenue = Math.round(rawBaseline * upliftMultiplier);
    const lower_80 = Math.max(0, Math.round(projected_revenue - halfBand80));
    const upper_80 = Math.round(projected_revenue + halfBand80);
    const estimated_po = Math.max(
      1,
      Math.round(projected_revenue / RF_MODEL_CONFIG.default_aov)
    );
    const estimated_dp = Math.round(
      projected_revenue * RF_MODEL_CONFIG.default_dp_ratio
    );

    return {
      step_ahead: feat.step_ahead,
      month_period: feat.month_period,
      month_index: feat.month_index,
      month_sin: Number(feat.month_sin.toFixed(2)),
      month_cos: Number(feat.month_cos.toFixed(2)),
      baseline_revenue,
      projected_revenue,
      lower_80,
      upper_80,
      estimated_po,
      estimated_dp,
    };
  });

  const total_projected_revenue = predictions.reduce(
    (s, p) => s + p.projected_revenue,
    0
  );
  const avg_monthly_revenue = Math.round(
    total_projected_revenue / Math.max(1, predictions.length)
  );
  const estimated_total_po = predictions.reduce((s, p) => s + p.estimated_po, 0);
  const estimated_dp_inflow = predictions.reduce(
    (s, p) => s + p.estimated_dp,
    0
  );

  let peakItem = predictions[0];
  for (const p of predictions) {
    if (p.projected_revenue > peakItem.projected_revenue) {
      peakItem = p;
    }
  }

  return {
    model_name: RF_MODEL_CONFIG.model_name,
    metrics: {
      mape_score: RF_MODEL_CONFIG.mape_score,
      mae_score: RF_MODEL_CONFIG.mae_score,
      rmse_score: RF_MODEL_CONFIG.rmse_score,
    },
    horizon,
    what_if_pct,
    last_month_index,
    last_month_period,
    actuals,
    predictions,
    summary: {
      total_projected_revenue,
      avg_monthly_revenue,
      estimated_total_po,
      estimated_dp_inflow,
      peak_month: peakItem.month_period,
      peak_revenue: peakItem.projected_revenue,
    },
    status_flags: {
      supabase_connected: actualsRes.supabase_connected,
      rf_trees_count: rfTreesCount,
      notices,
    },
  };
}

export async function saveForecastRunToDb(input: {
  horizon_months: number;
  what_if_pct: number;
  total_projected_revenue: number;
  avg_monthly_revenue: number;
  estimated_total_po: number;
  estimated_dp_inflow: number;
  ai_analysis?: string | null;
  items: FlForecastItem[];
}): Promise<{
  run: FlForecastRun;
  storage_source: 'supabase' | 'local_fallback';
  notice?: string;
}> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    try {
      const { data: runRow, error: runErr } = await supabase
        .from('fl_forecast_runs')
        .insert([
          {
            model_name: RF_MODEL_CONFIG.model_name,
            horizon_months: input.horizon_months,
            what_if_pct: input.what_if_pct,
            total_projected_revenue: input.total_projected_revenue,
            avg_monthly_revenue: input.avg_monthly_revenue,
            estimated_total_po: input.estimated_total_po,
            estimated_dp_inflow: input.estimated_dp_inflow,
            mape_score: RF_MODEL_CONFIG.mape_score,
            mae_score: RF_MODEL_CONFIG.mae_score,
            rmse_score: RF_MODEL_CONFIG.rmse_score,
            ai_analysis: input.ai_analysis ?? null,
          },
        ])
        .select()
        .single();

      if (!runErr && runRow) {
        const itemsPayload = input.items.map((item) => ({
          run_id: runRow.id,
          step_ahead: item.step_ahead,
          month_period: item.month_period,
          month_index: item.month_index,
          month_sin: item.month_sin,
          month_cos: item.month_cos,
          baseline_revenue: item.baseline_revenue,
          projected_revenue: item.projected_revenue,
          lower_80: item.lower_80,
          upper_80: item.upper_80,
          estimated_po: item.estimated_po,
          estimated_dp: item.estimated_dp,
        }));

        const { data: insertedItems, error: itemsErr } = await supabase
          .from('fl_forecast_items')
          .insert(itemsPayload)
          .select();

        if (!itemsErr) {
          return {
            run: {
              id: runRow.id,
              model_name: runRow.model_name,
              horizon_months: Number(runRow.horizon_months),
              what_if_pct: Number(runRow.what_if_pct),
              total_projected_revenue: Number(runRow.total_projected_revenue),
              avg_monthly_revenue: Number(runRow.avg_monthly_revenue),
              estimated_total_po: Number(runRow.estimated_total_po),
              estimated_dp_inflow: Number(runRow.estimated_dp_inflow),
              mape_score: Number(runRow.mape_score),
              mae_score: Number(runRow.mae_score),
              rmse_score: Number(runRow.rmse_score),
              ai_analysis: runRow.ai_analysis,
              created_at: runRow.created_at,
              items: insertedItems ?? input.items,
              storage_source: 'supabase',
            },
            storage_source: 'supabase',
          };
        }
      }
    } catch {
      // Fall through to local store
    }
  }

  const fallbackRun: FlForecastRun = {
    id: `fl-run-${crypto.randomUUID().slice(0, 8)}`,
    model_name: RF_MODEL_CONFIG.model_name,
    horizon_months: input.horizon_months,
    what_if_pct: input.what_if_pct,
    total_projected_revenue: input.total_projected_revenue,
    avg_monthly_revenue: input.avg_monthly_revenue,
    estimated_total_po: input.estimated_total_po,
    estimated_dp_inflow: input.estimated_dp_inflow,
    mape_score: RF_MODEL_CONFIG.mape_score,
    mae_score: RF_MODEL_CONFIG.mae_score,
    rmse_score: RF_MODEL_CONFIG.rmse_score,
    ai_analysis: input.ai_analysis ?? null,
    created_at: new Date().toISOString(),
    items: input.items,
    storage_source: 'local_fallback',
  };
  localForecastRuns.unshift(fallbackRun);

  return {
    run: fallbackRun,
    storage_source: 'local_fallback',
    notice:
      'Disimpan ke riwayat lokal sementara (tabel fl_forecast_runs di Supabase belum aktif).',
  };
}

export async function listForecastRunsFromDb(): Promise<{
  runs: FlForecastRun[];
  storage_source: 'supabase' | 'local_fallback';
}> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    try {
      const { data: runsData, error: runsErr } = await supabase
        .from('fl_forecast_runs')
        .select('*, fl_forecast_items(*)')
        .order('created_at', { ascending: false })
        .limit(20);

      if (!runsErr && Array.isArray(runsData)) {
        const mapped: FlForecastRun[] = runsData.map((r) => ({
          id: r.id,
          model_name: r.model_name,
          horizon_months: Number(r.horizon_months),
          what_if_pct: Number(r.what_if_pct),
          total_projected_revenue: Number(r.total_projected_revenue),
          avg_monthly_revenue: Number(r.avg_monthly_revenue),
          estimated_total_po: Number(r.estimated_total_po),
          estimated_dp_inflow: Number(r.estimated_dp_inflow),
          mape_score: Number(r.mape_score),
          mae_score: Number(r.mae_score),
          rmse_score: Number(r.rmse_score),
          ai_analysis: r.ai_analysis,
          created_at: r.created_at,
          items: Array.isArray(r.fl_forecast_items)
            ? [...r.fl_forecast_items]
                .map((it) => ({
                  id: it.id,
                  run_id: it.run_id,
                  step_ahead: Number(it.step_ahead),
                  month_period: String(it.month_period),
                  month_index: Number(it.month_index),
                  month_sin: Number(it.month_sin),
                  month_cos: Number(it.month_cos),
                  baseline_revenue: Number(it.baseline_revenue),
                  projected_revenue: Number(it.projected_revenue),
                  lower_80: Number(it.lower_80),
                  upper_80: Number(it.upper_80),
                  estimated_po: Number(it.estimated_po),
                  estimated_dp: Number(it.estimated_dp),
                }))
                .sort((a, b) => a.step_ahead - b.step_ahead)
            : [],
          storage_source: 'supabase',
        }));

        return { runs: mapped, storage_source: 'supabase' };
      }
    } catch {
      // Fall through to local store
    }
  }

  return { runs: localForecastRuns, storage_source: 'local_fallback' };
}
