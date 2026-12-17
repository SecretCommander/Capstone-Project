export type OrderStatus = 'DP' | 'Produksi' | 'Pelunasan' | 'Siap Kirim';

export interface OrderRecord {
  id: string;
  order_code: string;
  customer_name: string;
  contact: string;
  product_name: string;
  product_category?: string;
  custom_spec: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  dp_amount: number;
  remaining_amount: number;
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

export interface OrderDetail extends OrderRecord {
  status_logs: OrderStatusLog[];
}

export interface HistoricalSaleRecord {
  id: string;
  period: string;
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

export interface OverviewData {
  kpis: {
    total_historical_revenue: number;
    total_pipeline_value: number;
    total_collected: number;
    outstanding_receivables: number;
    active_orders_count: number;
    total_orders_count: number;
    best_model_mape: number;
    best_model_name: string;
  };
  status_counts: Record<OrderStatus, number>;
  categories: string[];
  category_breakdown: Array<{
    category: string;
    total_revenue: number;
    total_orders: number;
    avg_order_value: number;
    momentum_pct: number;
  }>;
  monthly_totals: Array<{
    period: string;
    revenue: number;
    order_count: number;
  }>;
  overview_forecast: ForecastResultPayload;
}

export interface ForecastAiAnalysis {
  executive_summary: string;
  trend_diagnosis: string;
  seasonal_insights: string[];
  risk_warnings: string[];
  cashflow_recommendation: string;
  action_plan: Array<{
    priority: 'Tinggi' | 'Sedang' | 'Rendah';
    title: string;
    impact: string;
  }>;
}

export interface OrderAiEstimate {
  estimated_days: number;
  complexity_level: 'Rendah' | 'Menengah' | 'Tinggi';
  recommended_unit_price_min: number;
  recommended_unit_price_max: number;
  recommended_dp_percent: number;
  material_notes: string[];
  production_steps: string[];
  pricing_rationale: string;
}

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

export interface ForecastLabResponse {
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
}

export interface RandomForestLabAiAnalysis extends ForecastAiAnalysis {
  formatted_text: string;
}

