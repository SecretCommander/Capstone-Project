-- ============================================================================
-- KriyaTrack Forecasting Lab — Supabase PostgreSQL Schema & Initial Seed
-- Model Target: Random Forest Regressor (A_calendar) [rf_chiessewby.joblib]
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- A. Tabel fl_monthly_actuals (Data Historis Aktual untuk Grafik & Konteks Model)
CREATE TABLE IF NOT EXISTS fl_monthly_actuals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month_period varchar(7) UNIQUE NOT NULL,
  month_start date UNIQUE NOT NULL,
  year int NOT NULL,
  month int NOT NULL,
  month_index int UNIQUE NOT NULL,
  month_sin double precision NOT NULL,
  month_cos double precision NOT NULL,
  monthly_revenue numeric(15, 2) NOT NULL,
  total_orders int NOT NULL,
  total_units int NOT NULL,
  avg_order_value numeric(12, 2) NOT NULL,
  dataset_split varchar(10) NOT NULL DEFAULT 'train' CHECK (dataset_split IN ('train', 'test')),
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fl_monthly_actuals_month_index
  ON fl_monthly_actuals (month_index);

-- B. Tabel fl_forecast_runs (Header Riwayat Eksekusi Model Random Forest)
CREATE TABLE IF NOT EXISTS fl_forecast_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  model_name varchar(100) NOT NULL DEFAULT 'Random Forest Regressor (A_calendar)',
  horizon_months int NOT NULL CHECK (horizon_months IN (3, 6, 9, 12)),
  what_if_pct numeric(5, 2) NOT NULL DEFAULT 0,
  total_projected_revenue numeric(15, 2) NOT NULL,
  avg_monthly_revenue numeric(15, 2) NOT NULL,
  estimated_total_po int NOT NULL,
  estimated_dp_inflow numeric(15, 2) NOT NULL,
  mape_score numeric(5, 2) NOT NULL DEFAULT 7.23,
  mae_score numeric(12, 2) NOT NULL DEFAULT 786631.89,
  rmse_score numeric(12, 2) NOT NULL DEFAULT 973520.89,
  ai_analysis text NULL,
  created_at timestamptz DEFAULT now()
);

-- C. Tabel fl_forecast_items (Detail Prediksi Bulanan per Eksekusi)
CREATE TABLE IF NOT EXISTS fl_forecast_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES fl_forecast_runs(id) ON DELETE CASCADE,
  step_ahead int NOT NULL,
  month_period varchar(7) NOT NULL,
  month_index int NOT NULL,
  month_sin double precision NOT NULL,
  month_cos double precision NOT NULL,
  baseline_revenue numeric(15, 2) NOT NULL,
  projected_revenue numeric(15, 2) NOT NULL,
  lower_80 numeric(15, 2) NOT NULL,
  upper_80 numeric(15, 2) NOT NULL,
  estimated_po int NOT NULL,
  estimated_dp numeric(15, 2) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fl_forecast_items_run_id
  ON fl_forecast_items (run_id, step_ahead);

-- ============================================================================
-- Seed Data Awal 24 Bulan (Chiessewby: 2024-12 s.d. 2026-11)
-- ============================================================================
INSERT INTO fl_monthly_actuals (
  month_period,
  month_start,
  year,
  month,
  month_index,
  month_sin,
  month_cos,
  monthly_revenue,
  total_orders,
  total_units,
  avg_order_value,
  dataset_split
) VALUES
  ('2024-12', '2024-12-01', 2024, 12,  1,  0.00,  1.00,  9520500.00, 169, 272, 56334.32, 'train'),
  ('2025-01', '2025-01-01', 2025,  1,  2,  0.50,  0.87,  7750000.00, 136, 224, 56985.29, 'train'),
  ('2025-02', '2025-02-01', 2025,  2,  3,  0.87,  0.50,  8119000.00, 150, 221, 54126.67, 'train'),
  ('2025-03', '2025-03-01', 2025,  3,  4,  1.00,  0.00, 10315500.00, 173, 302, 59627.17, 'train'),
  ('2025-04', '2025-04-01', 2025,  4,  5,  0.87, -0.50,  9893000.00, 171, 275, 57853.80, 'train'),
  ('2025-05', '2025-05-01', 2025,  5,  6,  0.50, -0.87,  8903500.00, 158, 250, 56351.27, 'train'),
  ('2025-06', '2025-06-01', 2025,  6,  7,  0.00, -1.00,  8448000.00, 145, 235, 58262.07, 'train'),
  ('2025-07', '2025-07-01', 2025,  7,  8, -0.50, -0.87,  7348000.00, 130, 210, 56523.08, 'train'),
  ('2025-08', '2025-08-01', 2025,  8,  9, -0.87, -0.50,  8182500.00, 142, 230, 57623.24, 'train'),
  ('2025-09', '2025-09-01', 2025,  9, 10, -1.00,  0.00,  8290000.00, 146, 238, 56780.82, 'train'),
  ('2025-10', '2025-10-01', 2025, 10, 11, -0.87,  0.50,  9127000.00, 159, 260, 57402.52, 'train'),
  ('2025-11', '2025-11-01', 2025, 11, 12, -0.50,  0.87, 10678500.00, 182, 305, 58673.08, 'train'),
  ('2025-12', '2025-12-01', 2025, 12, 13,  0.00,  1.00,  9803000.00, 170, 280, 57664.71, 'train'),
  ('2026-01', '2026-01-01', 2026,  1, 14,  0.50,  0.87,  8261500.00, 144, 232, 57371.53, 'train'),
  ('2026-02', '2026-02-01', 2026,  2, 15,  0.87,  0.50, 10352500.00, 176, 295, 58821.02, 'train'),
  ('2026-03', '2026-03-01', 2026,  3, 16,  1.00,  0.00, 10661500.00, 181, 304, 58903.31, 'train'),
  ('2026-04', '2026-04-01', 2026,  4, 17,  0.87, -0.50, 11161500.00, 189, 318, 59055.56, 'train'),
  ('2026-05', '2026-05-01', 2026,  5, 18,  0.50, -0.87, 10133000.00, 172, 288, 58912.79, 'train'),
  ('2026-06', '2026-06-01', 2026,  6, 19,  0.00, -1.00,  9066000.00, 156, 258, 58115.38, 'train'),
  ('2026-07', '2026-07-01', 2026,  7, 20, -0.50, -0.87,  9523000.00, 164, 270, 58067.07, 'test'),
  ('2026-08', '2026-08-01', 2026,  8, 21, -0.87, -0.50, 10168000.00, 174, 289, 58436.78, 'test'),
  ('2026-09', '2026-09-01', 2026,  9, 22, -1.00,  0.00, 10172500.00, 175, 291, 58128.57, 'test'),
  ('2026-10', '2026-10-01', 2026, 10, 23, -0.87,  0.50, 10926500.00, 185, 310, 59062.16, 'test'),
  ('2026-11', '2026-11-01', 2026, 11, 24, -0.50,  0.87, 11360500.00, 192, 322, 59169.27, 'test')
ON CONFLICT (month_period) DO NOTHING;
