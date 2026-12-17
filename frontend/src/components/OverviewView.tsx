import { ArrowRight, TrendingUp } from 'lucide-react';
import React from 'react';
import {
  ORDER_STATUS_STYLES,
  formatCompactIDR,
  formatIDR,
  formatPeriodLabel,
} from '../lib/format';
import type { OrderRecord, OverviewData } from '../types';
import { ForecastChart } from './ForecastChart';

interface OverviewViewProps {
  overview: OverviewData | null;
  orders: OrderRecord[];
  loading: boolean;
  onNavigate: (tab: 'overview' | 'forecasting' | 'orders' | 'copilot') => void;
  onSelectOrder: (orderId: string) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  overview,
  orders,
  loading,
  onNavigate,
  onSelectOrder,
}) => {
  if (loading || !overview) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-28 rounded-xl border border-slate-200 bg-white animate-pulse"
            />
          ))}
        </div>
        <div className="h-96 rounded-xl border border-slate-200 bg-white animate-pulse" />
      </div>
    );
  }

  const { kpis, status_counts, category_breakdown, overview_forecast } = overview;
  const activeOrders = orders.filter((o) => o.status !== 'Siap Kirim');

  return (
    <div className="space-y-6">
      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">
            Akumulasi Pendapatan 24 Bulan
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatCompactIDR(kpis.total_historical_revenue)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Proyeksi 6 bln ke depan:{' '}
            <span className="font-mono font-medium text-teal-700">
              {formatCompactIDR(overview_forecast.summary.total_predicted_revenue)}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">
            Nilai Pipeline Pre-Order
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatIDR(kpis.total_pipeline_value)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {kpis.active_orders_count} PO aktif · {kpis.total_orders_count} total PO
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">
            Sisa Piutang Pelunasan
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {formatIDR(kpis.outstanding_receivables)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Sudah masuk (DP/Lunas): {formatCompactIDR(kpis.total_collected)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">
            Akurasi Model Forecasting (MAPE)
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
              {kpis.best_model_mape}%
            </span>
            <span className="text-xs text-slate-500">error backtest</span>
          </div>
          <div className="mt-1.5 truncate text-xs text-slate-500">
            {overview_forecast.model_name}
          </div>
        </div>
      </div>

      {/* Main Forecast Trajectory Chart */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Lintasan Pendapatan Aktual &amp; Proyeksi 6 Bulan
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Model aktif: {overview_forecast.model_name} · Puncak prediksi pada{' '}
              <span className="font-medium text-slate-700">
                {formatPeriodLabel(overview_forecast.summary.peak_month)}
              </span>{' '}
              ({formatIDR(overview_forecast.summary.peak_revenue)})
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('forecasting')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Buka Lab Forecasting
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <ForecastChart forecast={overview_forecast} height={320} />
      </section>

      {/* Bottom Split: Category Performance + Active Pre-Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Category Performance Table */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Performa Kategori Produk Kriya
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Agregasi 24 bulan terakhir dan momentum kuartalan
              </p>
            </div>
            <TrendingUp className="h-4 w-4 text-slate-400" />
          </div>

          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 pr-3">Kategori</th>
                  <th className="py-2.5 px-3 text-right">Total Pendapatan</th>
                  <th className="py-2.5 px-3 text-right">Volume PO</th>
                  <th className="py-2.5 px-3 text-right">Rata-rata / PO</th>
                  <th className="py-2.5 pl-3 text-right">Momentum 3B</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {category_breakdown.map((cat) => (
                  <tr key={cat.category} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-3 font-medium text-slate-900">
                      {cat.category}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-800 tabular-nums">
                      {formatIDR(cat.total_revenue)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                      {cat.total_orders}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                      {formatIDR(cat.avg_order_value)}
                    </td>
                    <td
                      className={`py-3 pl-3 text-right font-mono text-xs font-medium tabular-nums ${
                        cat.momentum_pct >= 0
                          ? 'text-emerald-700'
                          : 'text-red-600'
                      }`}
                    >
                      {cat.momentum_pct >= 0 ? '+' : ''}
                      {cat.momentum_pct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Active PO Queue */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Antrean Pre-Order Aktif
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                DP: {status_counts.DP} · Produksi: {status_counts.Produksi} ·
                Pelunasan: {status_counts.Pelunasan}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              Lihat Semua
            </button>
          </div>

          <div className="mt-2 divide-y divide-slate-100">
            {activeOrders.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Semua pesanan Pre-Order sudah siap kirim.
              </p>
            ) : (
              activeOrders.slice(0, 5).map((order) => {
                const st = ORDER_STATUS_STYLES[order.status];
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => {
                      onSelectOrder(order.id);
                      onNavigate('orders');
                    }}
                    className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 -mx-2 px-2 rounded-lg transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-medium text-slate-900">
                          {order.order_code}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="truncate font-medium text-slate-700">
                          {order.customer_name}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-xs text-slate-500">
                        {order.product_name} ({order.quantity} unit)
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className={`text-xs font-medium ${st.text}`}>
                        {order.status}
                      </div>
                      <div className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                        Sisa {formatCompactIDR(order.remaining_amount)}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
