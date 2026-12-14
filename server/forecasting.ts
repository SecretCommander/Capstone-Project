import type {
  BacktestPoint,
  ForecastModelId,
  ForecastPoint,
  ForecastResultPayload,
  HistoricalSaleRecord,
  ModelMetrics,
} from './types.ts';

interface AggregatedPoint {
  period: string;
  revenue: number;
  order_count: number;
}

const MODEL_META: Record<
  ForecastModelId,
  { name: string; description: string }
> = {
  ensemble: {
    name: 'Adaptive Ensemble (Holt-Winters + Regresi)',
    description:
      'Kombinasi terbobot otomatis berdasarkan inverse-error backtest dari tiga model statistik untuk stabilitas lintas musim.',
  },
  holt_winters: {
    name: 'Holt-Winters Triple Exponential',
    description:
      'Menangkap level dasar, tren pertumbuhan, serta pola musiman 12-bulanan (lonjakan Lebaran & akhir tahun).',
  },
  seasonal_linear: {
    name: 'Seasonal Linear Decomposition',
    description:
      'Regresi linier OLS yang dikalibrasi dengan indeks musiman bulanan historis untuk tren jangka menengah.',
  },
  weighted_ma: {
    name: 'Weighted Moving Average + Drift',
    description:
      'Rata-rata bergerak terbobot 6 bulan terakhir dengan momentum drift untuk respons cepat terhadap perubahan terbaru.',
  },
};

export function aggregateHistoricalSeries(
  records: HistoricalSaleRecord[],
  productCategory?: string | null
): AggregatedPoint[] {
  const filtered =
    productCategory && productCategory !== 'Semua'
      ? records.filter((r) => r.product_category === productCategory)
      : records;

  const byPeriod = new Map<string, AggregatedPoint>();
  for (const row of filtered) {
    const existing = byPeriod.get(row.period);
    if (existing) {
      existing.revenue += Number(row.revenue);
      existing.order_count += Number(row.order_count);
    } else {
      byPeriod.set(row.period, {
        period: row.period,
        revenue: Number(row.revenue),
        order_count: Number(row.order_count),
      });
    }
  }

  return Array.from(byPeriod.values()).sort((a, b) =>
    a.period.localeCompare(b.period)
  );
}

function addMonths(period: string, offset: number): string {
  const [yStr, mStr] = period.split('-');
  const year = Number(yStr);
  const monthIndex = Number(mStr) - 1 + offset;
  const targetYear = year + Math.floor(monthIndex / 12);
  const targetMonth = ((monthIndex % 12) + 12) % 12;
  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}`;
}

function computeSeasonalIndices(values: number[], seasonLength: number): number[] {
  const n = values.length;
  if (n < seasonLength) {
    return new Array(seasonLength).fill(1);
  }
  const meanAll =
    values.reduce((acc, val) => acc + val, 0) / Math.max(1, n);
  if (meanAll <= 0) return new Array(seasonLength).fill(1);

  const buckets: number[][] = Array.from({ length: seasonLength }, () => []);
  for (let i = 0; i < n; i++) {
    buckets[i % seasonLength].push(values[i] / meanAll);
  }

  const raw = buckets.map((b) =>
    b.length > 0 ? b.reduce((s, v) => s + v, 0) / b.length : 1
  );
  const rawAvg = raw.reduce((s, v) => s + v, 0) / seasonLength;
  return raw.map((v) => (rawAvg > 0 ? v / rawAvg : 1));
}

function runHoltWinters(
  values: number[],
  horizon: number
): { fitted: number[]; forecast: number[] } {
  const n = values.length;
  if (n === 0) {
    return { fitted: [], forecast: new Array(horizon).fill(0) };
  }
  if (n === 1) {
    return { fitted: [values[0]], forecast: new Array(horizon).fill(values[0]) };
  }

  const seasonLen = n >= 24 ? 12 : n >= 12 ? 6 : 0;
  const alpha = 0.34;
  const beta = 0.14;
  const gamma = 0.28;

  if (seasonLen === 0) {
    // Double exponential smoothing (Holt linear trend)
    let level = values[0];
    let trend = values[1] - values[0];
    const fitted: number[] = [values[0]];
    for (let t = 1; t < n; t++) {
      const prevLevel = level;
      level = alpha * values[t] + (1 - alpha) * (level + trend);
      trend = beta * (level - prevLevel) + (1 - beta) * trend;
      fitted.push(Math.max(0, prevLevel + trend));
    }
    const forecast: number[] = [];
    for (let k = 1; k <= horizon; k++) {
      forecast.push(Math.max(0, level + k * trend));
    }
    return { fitted, forecast };
  }

  // Multiplicative Holt-Winters
  const initialSeasonAvg =
    values.slice(0, seasonLen).reduce((s, v) => s + v, 0) / seasonLen;
  const safeBase = Math.max(1, initialSeasonAvg);
  const seasonals = new Array<number>(seasonLen);
  for (let i = 0; i < seasonLen; i++) {
    seasonals[i] = Math.max(0.4, Math.min(2.2, values[i] / safeBase));
  }

  let level = safeBase;
  let trend =
    n >= seasonLen * 2
      ? (values
          .slice(seasonLen, seasonLen * 2)
          .reduce((s, v) => s + v, 0) /
          seasonLen -
          initialSeasonAvg) /
        seasonLen
      : (values[n - 1] - values[0]) / Math.max(1, n - 1);

  const fitted: number[] = [];
  for (let t = 0; t < n; t++) {
    const sIdx = t % seasonLen;
    const prevSeason = seasonals[sIdx];
    const pred = Math.max(0, (level + trend) * prevSeason);
    fitted.push(pred);

    const prevLevel = level;
    level =
      alpha * (values[t] / Math.max(0.2, prevSeason)) +
      (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
    seasonals[sIdx] =
      gamma * (values[t] / Math.max(1, level)) + (1 - gamma) * prevSeason;
  }

  const forecast: number[] = [];
  for (let k = 1; k <= horizon; k++) {
    const sIdx = (n + k - 1) % seasonLen;
    forecast.push(Math.max(0, (level + k * trend) * seasonals[sIdx]));
  }

  return { fitted, forecast };
}

function runSeasonalLinear(
  values: number[],
  horizon: number
): { fitted: number[]; forecast: number[] } {
  const n = values.length;
  if (n === 0) return { fitted: [], forecast: new Array(horizon).fill(0) };

  // OLS Linear Regression: y = a + b*t
  let sumT = 0;
  let sumY = 0;
  let sumTT = 0;
  let sumTY = 0;
  for (let t = 0; t < n; t++) {
    sumT += t;
    sumY += values[t];
    sumTT += t * t;
    sumTY += t * values[t];
  }
  const denom = n * sumTT - sumT * sumT;
  const slope = denom !== 0 ? (n * sumTY - sumT * sumY) / denom : 0;
  const intercept = (sumY - slope * sumT) / n;

  const seasonLen = n >= 12 ? 12 : Math.max(1, Math.min(6, n));
  const detrendedRatios = values.map((v, t) => {
    const tr = Math.max(1, intercept + slope * t);
    return v / tr;
  });

  const seasonFactors = new Array<number>(seasonLen).fill(1);
  if (n >= 12) {
    const buckets: number[][] = Array.from({ length: seasonLen }, () => []);
    detrendedRatios.forEach((r, idx) => buckets[idx % seasonLen].push(r));
    const raw = buckets.map((b) =>
      b.length > 0 ? b.reduce((s, v) => s + v, 0) / b.length : 1
    );
    const avg = raw.reduce((s, v) => s + v, 0) / seasonLen;
    for (let i = 0; i < seasonLen; i++) {
      seasonFactors[i] = avg > 0 ? raw[i] / avg : 1;
    }
  }

  const fitted = values.map((_, t) =>
    Math.max(0, (intercept + slope * t) * seasonFactors[t % seasonLen])
  );
  const forecast: number[] = [];
  for (let k = 0; k < horizon; k++) {
    const t = n + k;
    forecast.push(
      Math.max(0, (intercept + slope * t) * seasonFactors[t % seasonLen])
    );
  }
  return { fitted, forecast };
}

function runWeightedMA(
  values: number[],
  horizon: number
): { fitted: number[]; forecast: number[] } {
  const n = values.length;
  if (n === 0) return { fitted: [], forecast: new Array(horizon).fill(0) };

  const baseWeights = [0.06, 0.1, 0.14, 0.18, 0.22, 0.3];
  const seasonal = n >= 12 ? computeSeasonalIndices(values, 12) : new Array(12).fill(1);

  const fitted: number[] = [];
  for (let t = 0; t < n; t++) {
    if (t === 0) {
      fitted.push(values[0]);
      continue;
    }
    const windowSize = Math.min(6, t);
    const slice = values.slice(t - windowSize, t);
    const wSlice = baseWeights.slice(baseWeights.length - windowSize);
    const wSum = wSlice.reduce((s, w) => s + w, 0);
    const wma = slice.reduce((s, v, idx) => s + v * (wSlice[idx] / wSum), 0);
    fitted.push(Math.max(0, wma));
  }

  // Momentum drift from recent 4 months
  const recentWindow = values.slice(-Math.min(6, n));
  const wSlice = baseWeights.slice(baseWeights.length - recentWindow.length);
  const wSum = wSlice.reduce((s, w) => s + w, 0);
  const level = recentWindow.reduce(
    (s, v, idx) => s + v * (wSlice[idx] / wSum),
    0
  );
  const drift =
    n >= 4
      ? ((values[n - 1] - values[n - 4]) / 3) * 0.35
      : n >= 2
      ? (values[n - 1] - values[n - 2]) * 0.3
      : 0;

  const forecast: number[] = [];
  for (let k = 1; k <= horizon; k++) {
    const dampedDrift = drift * Math.pow(0.85, k - 1) * k;
    const sFactor = 0.7 + 0.3 * seasonal[(n + k - 1) % seasonal.length];
    forecast.push(Math.max(0, (level + dampedDrift) * sFactor));
  }
  return { fitted, forecast };
}

function executeSingleModel(
  modelId: Exclude<ForecastModelId, 'ensemble'>,
  values: number[],
  horizon: number
): { fitted: number[]; forecast: number[] } {
  switch (modelId) {
    case 'holt_winters':
      return runHoltWinters(values, horizon);
    case 'seasonal_linear':
      return runSeasonalLinear(values, horizon);
    case 'weighted_ma':
      return runWeightedMA(values, horizon);
  }
}

function calculateMetrics(
  actuals: number[],
  predicted: number[],
  inSampleActuals: number[],
  inSampleFitted: number[],
  modelId: ForecastModelId,
  isRecommended = false
): ModelMetrics {
  const n = Math.min(actuals.length, predicted.length);
  let absPctSum = 0;
  let sqErrSum = 0;
  let absErrSum = 0;
  let validPctCount = 0;

  for (let i = 0; i < n; i++) {
    const err = actuals[i] - predicted[i];
    sqErrSum += err * err;
    absErrSum += Math.abs(err);
    if (actuals[i] > 0) {
      absPctSum += Math.abs(err) / actuals[i];
      validPctCount++;
    }
  }

  const mape =
    validPctCount > 0 ? Number(((absPctSum / validPctCount) * 100).toFixed(2)) : 0;
  const rmse = n > 0 ? Math.round(Math.sqrt(sqErrSum / n)) : 0;
  const mae = n > 0 ? Math.round(absErrSum / n) : 0;

  // R-squared on in-sample fit
  const meanY =
    inSampleActuals.reduce((s, v) => s + v, 0) /
    Math.max(1, inSampleActuals.length);
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < inSampleActuals.length; i++) {
    const diff = inSampleActuals[i] - (inSampleFitted[i] ?? inSampleActuals[i]);
    ssRes += diff * diff;
    const tot = inSampleActuals[i] - meanY;
    ssTot += tot * tot;
  }
  const rSquared =
    ssTot > 0 ? Number(Math.max(0, 1 - ssRes / ssTot).toFixed(3)) : 0.85;

  return {
    model_id: modelId,
    model_name: MODEL_META[modelId].name,
    description: MODEL_META[modelId].description,
    mape,
    rmse,
    mae,
    r_squared: rSquared,
    is_recommended: isRecommended,
  };
}

function evaluateBaseModel(
  modelId: Exclude<ForecastModelId, 'ensemble'>,
  values: number[],
  periods: string[],
  holdoutSize: number
): {
  metrics: ModelMetrics;
  backtest: BacktestPoint[];
  fullFitted: number[];
} {
  const n = values.length;
  const trainLen = Math.max(4, n - holdoutSize);
  const trainValues = values.slice(0, trainLen);
  const testValues = values.slice(trainLen);
  const testPeriods = periods.slice(trainLen);

  const btRun = executeSingleModel(modelId, trainValues, testValues.length);
  const backtest: BacktestPoint[] = testPeriods.map((period, idx) => ({
    period,
    actual: Math.round(testValues[idx]),
    predicted: Math.round(btRun.forecast[idx] ?? testValues[idx]),
  }));

  const fullRun = executeSingleModel(modelId, values, 1);
  const metrics = calculateMetrics(
    testValues,
    btRun.forecast,
    values,
    fullRun.fitted,
    modelId
  );

  return { metrics, backtest, fullFitted: fullRun.fitted };
}

export function generateForecast(options: {
  records: HistoricalSaleRecord[];
  productCategory?: string | null;
  horizonMonths: number;
  modelType?: ForecastModelId;
  scenarioUpliftPct?: number;
}): {
  selected: ForecastResultPayload;
  comparisons: ModelMetrics[];
} {
  const categoryLabel =
    options.productCategory && options.productCategory.trim() !== ''
      ? options.productCategory.trim()
      : 'Semua';
  const horizon = Math.max(1, Math.min(12, options.horizonMonths || 6));
  const modelType: ForecastModelId = options.modelType || 'ensemble';
  const upliftPct = Math.max(-30, Math.min(50, options.scenarioUpliftPct ?? 0));

  const series = aggregateHistoricalSeries(options.records, categoryLabel);
  if (series.length < 3) {
    throw new Error(
      `Data historis untuk kategori "${categoryLabel}" kurang dari 3 periode.`
    );
  }

  const values = series.map((s) => s.revenue);
  const periods = series.map((s) => s.period);
  const holdoutSize = Math.min(4, Math.max(2, Math.floor(series.length / 5)));

  const baseIds: Array<Exclude<ForecastModelId, 'ensemble'>> = [
    'holt_winters',
    'seasonal_linear',
    'weighted_ma',
  ];

  const baseEvals = baseIds.map((id) => ({
    id,
    ...evaluateBaseModel(id, values, periods, holdoutSize),
    full: executeSingleModel(id, values, horizon),
  }));

  // Compute inverse-MAPE^2 weights for Ensemble
  const rawWeights = baseEvals.map((e) => {
    const err = Math.max(0.8, e.metrics.mape);
    return 1 / (err * err);
  });
  const weightSum = rawWeights.reduce((s, w) => s + w, 0);
  const normWeights = rawWeights.map((w) => w / weightSum);

  const ensembleBacktest: BacktestPoint[] = baseEvals[0].backtest.map(
    (pt, idx) => {
      const pred = baseEvals.reduce(
        (sum, ev, mIdx) => sum + (ev.backtest[idx]?.predicted ?? 0) * normWeights[mIdx],
        0
      );
      return {
        period: pt.period,
        actual: pt.actual,
        predicted: Math.round(pred),
      };
    }
  );

  const ensembleFitted = values.map((_, idx) =>
    baseEvals.reduce(
      (sum, ev, mIdx) => sum + (ev.fullFitted[idx] ?? values[idx]) * normWeights[mIdx],
      0
    )
  );

  const ensembleForecast = Array.from({ length: horizon }, (_, k) =>
    baseEvals.reduce(
      (sum, ev, mIdx) => sum + (ev.full.forecast[k] ?? 0) * normWeights[mIdx],
      0
    )
  );

  const ensembleMetrics = calculateMetrics(
    ensembleBacktest.map((b) => b.actual),
    ensembleBacktest.map((b) => b.predicted),
    values,
    ensembleFitted,
    'ensemble'
  );

  // Rank all 4 models by lowest MAPE
  const allMetrics: ModelMetrics[] = [
    ensembleMetrics,
    ...baseEvals.map((b) => b.metrics),
  ];
  let bestIdx = 0;
  for (let i = 1; i < allMetrics.length; i++) {
    if (allMetrics[i].mape < allMetrics[bestIdx].mape) {
      bestIdx = i;
    }
  }
  allMetrics[bestIdx] = { ...allMetrics[bestIdx], is_recommended: true };

  // Select chosen model's output
  let chosenFitted: number[];
  let chosenForecast: number[];
  let chosenBacktest: BacktestPoint[];
  let chosenMetrics: ModelMetrics;

  if (modelType === 'ensemble') {
    chosenFitted = ensembleFitted;
    chosenForecast = ensembleForecast;
    chosenBacktest = ensembleBacktest;
    chosenMetrics = allMetrics[0];
  } else {
    const idx = baseEvals.findIndex((b) => b.id === modelType);
    const picked = baseEvals[idx === -1 ? 0 : idx];
    chosenFitted = picked.fullFitted;
    chosenForecast = picked.full.forecast;
    chosenBacktest = picked.backtest;
    chosenMetrics =
      allMetrics.find((m) => m.model_id === picked.id) ?? picked.metrics;
  }

  // Residual standard deviation for confidence bands
  const residuals = values.map((v, i) => v - (chosenFitted[i] ?? v));
  const variance =
    residuals.reduce((s, r) => s + r * r, 0) / Math.max(1, residuals.length - 2);
  const stdDev = Math.max(
    Math.sqrt(variance),
    values[values.length - 1] * 0.045
  );

  // Average order value (AOV) from last 6 months
  const recent6 = series.slice(-Math.min(6, series.length));
  const recentRevSum = recent6.reduce((s, r) => s + r.revenue, 0);
  const recentOrdSum = recent6.reduce((s, r) => s + r.order_count, 0);
  const avgOrderValue =
    recentOrdSum > 0 ? recentRevSum / recentOrdSum : 450000;

  const lastPeriod = series[series.length - 1].period;
  const lastRevenue = series[series.length - 1].revenue;
  const upliftMultiplier = 1 + upliftPct / 100;

  const forecastSeries: ForecastPoint[] = chosenForecast.map((baseVal, idx) => {
    const step = idx + 1;
    const baseline = Math.round(baseVal);
    const adjusted = Math.round(baseVal * upliftMultiplier);
    const horizonSpread = Math.sqrt(1 + 0.16 * (step - 1));
    const band80 = stdDev * 1.2816 * horizonSpread;
    const band95 = stdDev * 1.96 * horizonSpread;

    const projectedOrders = Math.max(1, Math.round(adjusted / avgOrderValue));
    const estimatedDpInflow = Math.round(adjusted * 0.42); // ~42% typical PO DP ratio

    return {
      period: addMonths(lastPeriod, step),
      baseline_revenue: baseline,
      forecast_revenue: adjusted,
      lower_80: Math.max(0, Math.round(adjusted - band80)),
      upper_80: Math.round(adjusted + band80),
      lower_95: Math.max(0, Math.round(adjusted - band95)),
      upper_95: Math.round(adjusted + band95),
      projected_orders: projectedOrders,
      estimated_dp_inflow: estimatedDpInflow,
    };
  });

  const totalPredicted = forecastSeries.reduce(
    (s, p) => s + p.forecast_revenue,
    0
  );
  const avgPredicted = Math.round(totalPredicted / forecastSeries.length);
  const growthPct =
    lastRevenue > 0
      ? Number((((avgPredicted - lastRevenue) / lastRevenue) * 100).toFixed(1))
      : 0;

  let peakPoint = forecastSeries[0];
  for (const pt of forecastSeries) {
    if (pt.forecast_revenue > peakPoint.forecast_revenue) {
      peakPoint = pt;
    }
  }

  const totalProjectedOrders = forecastSeries.reduce(
    (s, p) => s + p.projected_orders,
    0
  );

  const selected: ForecastResultPayload = {
    model_id: chosenMetrics.model_id,
    model_name: chosenMetrics.model_name,
    product_category: categoryLabel,
    horizon_months: horizon,
    scenario_uplift_pct: upliftPct,
    historical_series: series.map((pt, i) => ({
      period: pt.period,
      revenue: Math.round(pt.revenue),
      order_count: pt.order_count,
      fitted: Math.round(chosenFitted[i] ?? pt.revenue),
    })),
    backtest_series: chosenBacktest,
    forecast_series: forecastSeries,
    metrics: chosenMetrics,
    summary: {
      total_predicted_revenue: totalPredicted,
      avg_monthly_revenue: avgPredicted,
      growth_vs_last_period_pct: growthPct,
      peak_month: peakPoint.period,
      peak_revenue: peakPoint.forecast_revenue,
      total_projected_orders: totalProjectedOrders,
    },
    source: 'builtin_engine',
  };

  return { selected, comparisons: allMetrics };
}
