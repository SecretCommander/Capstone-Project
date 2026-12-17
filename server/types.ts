export type OrderStatus = 'DP' | 'Produksi' | 'Pelunasan' | 'Siap Kirim' | 'Selesai';

export interface OrderRecord {
  id: string;
  order_code: string;
  customer_name: string;
  contact: string;
  product_name: string;
  product_category?: string;
  custom_spec: string;
  /** Diturunkan dari custom_spec (format "Size · Warna | Catatan"). */
  size?: string;
  color?: string;
  variant?: string;
  notes?: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  dp_amount: number;
  remaining_amount: number;
  /** Total yang sudah dibayar = total_price - remaining_amount (padanan `dp` di front-end). */
  paid_amount?: number;
  shipping_address: string;
  status: OrderStatus;
  created_at: string;
  updated_at: string;
}

export interface OrderStatusLog {
  id: string;
  order_id: string;
  old_status: OrderStatus | null;
  new_status: OrderStatus;
  note: string;
  payment_added?: number;
  created_at: string;
}

export interface HistoricalSaleRecord {
  id: string;
  period: string; // YYYY-MM
  product_category: string;
  revenue: number;
  order_count: number;
}

export type ForecastModelId =
  | 'ensemble'
  | 'holt_winters'
  | 'seasonal_linear'
  | 'weighted_ma';

export interface ForecastPoint {
  period: string;
  baseline_revenue: number;
  forecast_revenue: number;
  lower_80: number;
  upper_80: number;
  lower_95: number;
  upper_95: number;
  projected_orders: number;
  estimated_dp_inflow: number;
}

export interface BacktestPoint {
  period: string;
  actual: number;
  predicted: number;
}

export interface ModelMetrics {
  model_id: ForecastModelId;
  model_name: string;
  description: string;
  mape: number;
  rmse: number;
  mae: number;
  r_squared: number;
  is_recommended: boolean;
}

export interface ForecastResultPayload {
  model_id: ForecastModelId;
  model_name: string;
  product_category: string;
  horizon_months: number;
  scenario_uplift_pct: number;
  historical_series: Array<{
    period: string;
    revenue: number;
    order_count: number;
    fitted?: number;
  }>;
  backtest_series: BacktestPoint[];
  forecast_series: ForecastPoint[];
  metrics: ModelMetrics;
  summary: {
    total_predicted_revenue: number;
    avg_monthly_revenue: number;
    growth_vs_last_period_pct: number;
    peak_month: string;
    peak_revenue: number;
    total_projected_orders: number;
  };
  source: 'builtin_engine' | 'random_forest_trees';
}

export interface PredictionLogRecord {
  id: string;
  horizon_months: number;
  product_category: string | null;
  model_type: ForecastModelId;
  scenario_uplift_pct: number;
  input_summary: {
    total_records: number;
    last_period: string;
  };
  prediction_result: ForecastResultPayload;
  created_at: string;
}
