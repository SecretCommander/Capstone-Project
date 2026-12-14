import {
  AlertTriangle,
  BookmarkCheck,
  BrainCircuit,
  CheckCircle2,
  Database,
  Info,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import {
  formatCompactIDR,
  formatDateShort,
  formatIDR,
  formatPeriodLabel,
} from '../lib/format';
import type {
  FlForecastRun,
  ForecastLabResponse,
  ForecastResultPayload,
  RandomForestLabAiAnalysis,
} from '../types';
import { ForecastChart } from './ForecastChart';

export const ForecastingLabView: React.FC = () => {
  const [horizon, setHorizon] = useState<number>(6);
  const [whatIfPct, setWhatIfPct] = useState<number>(0);
  const [showBands, setShowBands] = useState<boolean>(true);

  const [labData, setLabData] = useState<ForecastLabResponse | null>(null);
  const [historyRuns, setHistoryRuns] = useState<FlForecastRun[]>([]);
  const [selectedRun, setSelectedRun] = useState<FlForecastRun | null>(null);

  const [loadingForecast, setLoadingForecast] = useState<boolean>(false);
  const [savingLog, setSavingLog] = useState<boolean>(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [aiAnalysis, setAiAnalysis] =
    useState<RandomForestLabAiAnalysis | null>(null);
  const [loadingAi, setLoadingAi] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const loadHistory = async () => {
    try {
      const res = await fetch('/api/forecast/history');
      const json = await res.json();
      if (res.ok && Array.isArray(json.data)) {
        setHistoryRuns(json.data);
      }
    } catch {
      // Keep existing history if network glitch occurs
    }
  };

  const runForecast = async (targetHorizon = horizon, targetWhatIf = whatIfPct) => {
    setLoadingForecast(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/forecast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          horizon: targetHorizon,
          what_if_pct: targetWhatIf,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || 'Gagal menjalankan model forecasting');
      }
      setLabData(json.data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat forecasting'
      );
    } finally {
      setLoadingForecast(false);
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  useEffect(() => {
    void runForecast(horizon, whatIfPct);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [horizon, whatIfPct]);

  const chartPayload = useMemo<ForecastResultPayload | null>(() => {
    if (!labData) return null;
    return {
      model_id: 'ensemble',
      model_name: labData.model_name,
      product_category: 'Chiessewby',
      horizon_months: labData.horizon,
      scenario_uplift_pct: labData.what_if_pct,
      historical_series: labData.actuals.map((a) => ({
        period: a.month_period,
        revenue: a.monthly_revenue,
        order_count: a.total_orders,
      })),
      backtest_series: [],
      forecast_series: labData.predictions.map((p) => ({
        period: p.month_period,
        baseline_revenue: p.baseline_revenue,
        forecast_revenue: p.projected_revenue,
        lower_80: p.lower_80,
        upper_80: p.upper_80,
        lower_95: p.lower_80,
        upper_95: p.upper_80,
        projected_orders: p.estimated_po,
        estimated_dp_inflow: p.estimated_dp,
      })),
      metrics: {
        model_id: 'ensemble',
        model_name: labData.model_name,
        description:
          'Model tunggal Random Forest Regressor dengan fitur kalender (month_index, month_sin, month_cos).',
        mape: labData.metrics.mape_score,
        rmse: Math.round(labData.metrics.rmse_score),
        mae: Math.round(labData.metrics.mae_score),
        r_squared: 0.89,
        is_recommended: true,
      },
      summary: {
        total_predicted_revenue: labData.summary.total_projected_revenue,
        avg_monthly_revenue: labData.summary.avg_monthly_revenue,
        growth_vs_last_period_pct: 0,
        peak_month: labData.summary.peak_month,
        peak_revenue: labData.summary.peak_revenue,
        total_projected_orders: labData.summary.estimated_total_po,
      },
      source: 'random_forest_trees',
    };
  }, [labData]);

  const handleSaveRun = async () => {
    if (!labData) return;
    setSavingLog(true);
    setSaveNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/forecast/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          horizon_months: labData.horizon,
          what_if_pct: labData.what_if_pct,
          total_projected_revenue: labData.summary.total_projected_revenue,
          avg_monthly_revenue: labData.summary.avg_monthly_revenue,
          estimated_total_po: labData.summary.estimated_total_po,
          estimated_dp_inflow: labData.summary.estimated_dp_inflow,
          ai_analysis: aiAnalysis?.formatted_text ?? null,
          items: labData.predictions,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || 'Gagal menyimpan riwayat prediksi');
      }
      await loadHistory();
      setSaveNotice(
        json.notice ||
          'Hasil prediksi Random Forest berhasil disimpan ke database.'
      );
      setTimeout(() => setSaveNotice(null), 5000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menyimpan hasil prediksi'
      );
    } finally {
      setSavingLog(false);
    }
  };

  const handleRunAiAnalysis = async () => {
    setLoadingAi(true);
    setAiError(null);
    try {
      const res = await fetch('/api/forecast/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          horizon,
          what_if_pct: whatIfPct,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || 'Gagal menjalankan analisis AI');
      }
      setAiAnalysis(json.data);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Layanan AI tidak dapat dijangkau'
      );
    } finally {
      setLoadingAi(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Supabase Notice Banner (when Supabase env/tables are not yet configured) */}
      {labData && labData.status_flags.notices.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-start gap-2.5">
            <Info className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold">
                Mode Penyimpanan Lokal Sementara (Inferensi Model Tetap Aktif)
              </div>
              <ul className="space-y-0.5 text-amber-800">
                {labData.status_flags.notices.map((msg, idx) => (
                  <li key={idx}>· {msg}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Single Locked Model Header & Fixed Evaluation Metrics */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="text-[11px] font-medium text-slate-500">
              Model Machine Learning Aktif ·{' '}
              {labData?.status_flags.rf_trees_count ?? 300} Decision Trees
              (rf_chiessewby_trees.json)
            </div>
            <h2 className="mt-0.5 text-base font-semibold text-slate-900">
              Random Forest Regressor (A_calendar)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs tabular-nums">
            <div>
              <span className="text-slate-500">MAPE</span>
              <div className="font-mono text-sm font-semibold text-emerald-700">
                7,23%
              </div>
            </div>
            <div className="h-7 w-px bg-slate-200" />
            <div>
              <span className="text-slate-500">MAE</span>
              <div className="font-mono text-sm font-semibold text-slate-900">
                Rp786.632
              </div>
            </div>
            <div className="h-7 w-px bg-slate-200" />
            <div>
              <span className="text-slate-500">RMSE</span>
              <div className="font-mono text-sm font-semibold text-slate-900">
                Rp973.521
              </div>
            </div>
          </div>
        </div>

        {/* Parameter Controls: Horizon + What-If + Actions */}
        <div className="mt-4 flex flex-wrap items-end justify-between gap-5">
          <div className="flex flex-wrap items-end gap-6 flex-1 min-w-[280px]">
            {/* Horizon Segmented Buttons */}
            <div>
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 mb-1.5">
                <SlidersHorizontal className="h-3.5 w-3.5 text-teal-700" />
                <span>Horizon Prediksi</span>
              </div>
              <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1 w-64">
                {[3, 6, 9, 12].map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHorizon(h)}
                    className={`rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      horizon === h
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {h} Bln
                  </button>
                ))}
              </div>
            </div>

            {/* What-If Uplift Slider */}
            <div className="w-64 sm:w-72">
              <div className="flex items-center justify-between text-xs font-medium text-slate-600 mb-1.5">
                <span>Simulasi What-If Permintaan</span>
                <span
                  className={`font-mono tabular-nums ${
                    whatIfPct > 0
                      ? 'text-emerald-700'
                      : whatIfPct < 0
                      ? 'text-red-600'
                      : 'text-slate-700'
                  }`}
                >
                  {whatIfPct > 0 ? `+${whatIfPct}%` : `${whatIfPct}%`}
                </span>
              </div>
              <input
                type="range"
                min={-20}
                max={40}
                step={5}
                value={whatIfPct}
                onChange={(e) => setWhatIfPct(Number(e.target.value))}
                className="w-full accent-teal-700 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>-20%</span>
                <span>0% (Baseline)</span>
                <span>+40%</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleSaveRun}
              disabled={savingLog || loadingForecast || !labData}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <BookmarkCheck className="h-3.5 w-3.5 text-teal-700" />
              {savingLog ? 'Menyimpan...' : 'Simpan ke Riwayat'}
            </button>
            <button
              type="button"
              onClick={handleRunAiAnalysis}
              disabled={loadingAi || !labData}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <BrainCircuit className="h-3.5 w-3.5" />
              {loadingAi ? 'Menganalisis...' : 'Analisis Prediksi dengan AI'}
            </button>
          </div>
        </div>

        {saveNotice && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{saveNotice}</span>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {/* Main Forecast Chart & Summary Strip */}
      {labData && chartPayload && (
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Lintasan 24 Bulan Aktual Chiessewby &amp; Proyeksi {labData.horizon} Bulan
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Periode historis: 2024-12 s.d. {labData.last_month_period} (index 1–
                {labData.last_month_index}) · Bulan puncak proyeksi:{' '}
                <span className="font-medium text-slate-700">
                  {formatPeriodLabel(labData.summary.peak_month)}
                </span>
              </p>
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={showBands}
                onChange={(e) => setShowBands(e.target.checked)}
                className="rounded border-slate-300 accent-teal-700"
              />
              Interval Kepercayaan 80%
            </label>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-4 border-b border-slate-100 mb-5 tabular-nums">
            <div>
              <div className="text-xs text-slate-500">
                Total Proyeksi ({labData.horizon} Bln)
              </div>
              <div className="mt-1 font-mono text-lg font-semibold text-slate-900">
                {formatIDR(labData.summary.total_projected_revenue)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Rata-rata / Bulan</div>
              <div className="mt-1 font-mono text-lg font-semibold text-slate-900">
                {formatIDR(labData.summary.avg_monthly_revenue)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Estimasi Total PO</div>
              <div className="mt-1 font-mono text-lg font-semibold text-teal-800">
                {labData.summary.estimated_total_po} PO
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Estimasi Arus DP Masuk</div>
              <div className="mt-1 font-mono text-lg font-semibold text-emerald-700">
                {formatIDR(labData.summary.estimated_dp_inflow)}
              </div>
            </div>
          </div>

          <ForecastChart
            forecast={chartPayload}
            showConfidenceBands={showBands}
            showFittedLine={false}
            height={360}
          />
        </section>
      )}

      {/* OpenRouter AI Forecast Analyst Output */}
      {(loadingAi || aiError || aiAnalysis) && (
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <BrainCircuit className="h-4 w-4 text-teal-700" />
              <h3 className="text-base font-semibold text-slate-900">
                Analisis Eksekutif AI
              </h3>
            </div>
            {aiAnalysis && (
              <button
                type="button"
                onClick={handleRunAiAnalysis}
                disabled={loadingAi}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-800"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingAi ? 'animate-spin' : ''}`}
                />
                Perbarui Analisis
              </button>
            )}
          </div>

          {loadingAi && (
            <div className="py-8 text-center text-sm text-slate-500">
              AI sedang mengevaluasi hasil Random Forest Regressor
              (A_calendar) dan pipeline PO aktif...
            </div>
          )}

          {aiError && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700">
              <div className="font-semibold">Analisis AI gagal dijalankan</div>
              <p className="mt-1">{aiError}</p>
            </div>
          )}

          {aiAnalysis && !loadingAi && (
            <div className="mt-4 space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div>
                  <h4 className="text-xs font-semibold text-slate-500">
                    Ringkasan Eksekutif
                  </h4>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
                    {aiAnalysis.executive_summary}
                  </p>
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-slate-500">
                    Diagnosis Model Random Forest (A_calendar)
                  </h4>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
                    {aiAnalysis.trend_diagnosis}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-4 border-t border-slate-100">
                <div>
                  <h4 className="text-xs font-semibold text-slate-500 mb-2">
                    Temuan Musiman
                  </h4>
                  <ul className="space-y-2 text-xs leading-relaxed text-slate-700">
                    {aiAnalysis.seasonal_insights.map((item, idx) => (
                      <li key={idx} className="flex gap-2">
                        <span className="font-mono text-teal-700">0{idx + 1}.</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-500 mb-2">
                    Peringatan Risiko &amp; Kapasitas
                  </h4>
                  <ul className="space-y-2 text-xs leading-relaxed text-slate-700">
                    {aiAnalysis.risk_warnings.map((item, idx) => (
                      <li key={idx} className="flex gap-2">
                        <span className="font-mono text-amber-700">!</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-500 mb-2">
                    Strategi Cashflow DP &amp; Pelunasan
                  </h4>
                  <p className="text-xs leading-relaxed text-slate-700">
                    {aiAnalysis.cashflow_recommendation}
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <h4 className="text-xs font-semibold text-slate-500 mb-3">
                  Rencana Aksi Operasional
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {aiAnalysis.action_plan.map((act, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5"
                    >
                      <div className="flex items-center justify-between text-[11px] font-medium">
                        <span className="text-slate-500">Langkah {idx + 1}</span>
                        <span
                          className={
                            act.priority === 'Tinggi'
                              ? 'text-red-700'
                              : act.priority === 'Sedang'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                          }
                        >
                          Prioritas {act.priority}
                        </span>
                      </div>
                      <div className="mt-1.5 text-sm font-semibold text-slate-900">
                        {act.title}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        {act.impact}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Monthly Forecast Projection Table (fl_forecast_items schema) */}
      {labData && (
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="pb-4 border-b border-slate-100">
            <h3 className="text-base font-semibold text-slate-900">
              Rincian Proyeksi Bulanan (`fl_forecast_items`)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Fitur kalender (`month_index`, `month_sin`, `month_cos`), baseline,
              proyeksi skenario, interval 80%, serta estimasi PO &amp; DP
            </p>
          </div>

          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 pr-3">Step</th>
                  <th className="py-2.5 px-3">Periode</th>
                  <th className="py-2.5 px-3 text-right">Idx / Sin · Cos</th>
                  <th className="py-2.5 px-3 text-right">Baseline</th>
                  <th className="py-2.5 px-3 text-right">Proyeksi</th>
                  <th className="py-2.5 px-3 text-right">Rentang 80%</th>
                  <th className="py-2.5 px-3 text-right">Est. PO</th>
                  <th className="py-2.5 pl-3 text-right">Est. DP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs tabular-nums">
                {labData.predictions.map((pt) => (
                  <tr key={pt.month_period} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-3 font-mono text-slate-500">
                      +{pt.step_ahead}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {formatPeriodLabel(pt.month_period)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[11px] text-slate-500">
                      #{pt.month_index} ({pt.month_sin}, {pt.month_cos})
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-500">
                      {formatIDR(pt.baseline_revenue)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-teal-800">
                      {formatIDR(pt.projected_revenue)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                      {formatCompactIDR(pt.lower_80)} –{' '}
                      {formatCompactIDR(pt.upper_80)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                      {pt.estimated_po}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono text-slate-700">
                      {formatIDR(pt.estimated_dp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Saved Prediction Runs History (fl_forecast_runs) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Riwayat Eksekusi Tersimpan (`fl_forecast_runs`)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Klik baris riwayat untuk meninjau rincian item bulanan dan analisis
              AI tersimpan
            </p>
          </div>
          <Database className="h-4 w-4 text-slate-400" />
        </div>

        <div className="mt-2 overflow-x-auto">
          {historyRuns.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Belum ada riwayat tersimpan. Klik &quot;Simpan ke Riwayat&quot;
              untuk menyimpan eksekusi Random Forest saat ini.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 pr-3">Tanggal</th>
                  <th className="py-2.5 px-3">Model</th>
                  <th className="py-2.5 px-3 text-right">Horizon</th>
                  <th className="py-2.5 px-3 text-right">What-If</th>
                  <th className="py-2.5 px-3 text-right">Total Proyeksi</th>
                  <th className="py-2.5 px-3 text-right">Est. PO</th>
                  <th className="py-2.5 pl-3 text-right">Sumber</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs tabular-nums">
                {historyRuns.map((run) => {
                  const isSelected = selectedRun?.id === run.id;
                  return (
                    <tr
                      key={run.id}
                      onClick={() =>
                        setSelectedRun(isSelected ? null : run)
                      }
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 pr-3 font-mono text-slate-500">
                        {formatDateShort(run.created_at)}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">
                        {run.model_name}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                        {run.horizon_months} bln
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                        {run.what_if_pct > 0
                          ? `+${run.what_if_pct}%`
                          : `${run.what_if_pct}%`}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-teal-800">
                        {formatIDR(run.total_projected_revenue)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                        {run.estimated_total_po} PO
                      </td>
                      <td className="py-2.5 pl-3 text-right text-slate-500">
                        {run.storage_source === 'supabase' ? 'Supabase' : 'Lokal'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {selectedRun && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
            <div className="flex items-center justify-between font-semibold text-slate-900">
              <span>
                Detail Eksekusi {formatDateShort(selectedRun.created_at)} ·{' '}
                {selectedRun.horizon_months} Bulan
              </span>
              <span className="font-mono text-slate-500">
                MAPE {selectedRun.mape_score}%
              </span>
            </div>
            {selectedRun.ai_analysis && (
              <p className="whitespace-pre-line leading-relaxed text-slate-700">
                {selectedRun.ai_analysis}
              </p>
            )}
            {selectedRun.items && selectedRun.items.length > 0 && (
              <div className="pt-2 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 tabular-nums">
                {selectedRun.items.map((it) => (
                  <div
                    key={it.month_period}
                    className="rounded border border-slate-200 bg-white px-2.5 py-2"
                  >
                    <div className="font-mono text-[11px] text-slate-500">
                      {it.month_period}
                    </div>
                    <div className="font-mono font-semibold text-slate-900">
                      {formatCompactIDR(it.projected_revenue)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
