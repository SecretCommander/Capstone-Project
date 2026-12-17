import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export interface RfDecisionTree {
  children_left: number[];
  children_right: number[];
  feature: number[];
  threshold: number[];
  value: number[];
}

export interface FutureCalendarFeature {
  step_ahead: number;
  month_period: string;
  year: number;
  month: number;
  month_index: number;
  month_sin: number;
  month_cos: number;
}

// Relatif terhadap file ini (bukan process.cwd()) agar tidak bergantung folder asal server dijalankan.
const TREES_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'data',
  'rf_chiessewby_trees.json'
);

let cachedTrees: RfDecisionTree[] | null = null;

export function getRandomForestTrees(): RfDecisionTree[] {
  if (cachedTrees) return cachedTrees;

  const raw = fs.readFileSync(TREES_PATH, 'utf-8');
  const parsed = JSON.parse(raw) as RfDecisionTree[];
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('Model Random Forest (rf_chiessewby_trees.json) kosong atau tidak valid.');
  }

  cachedTrees = parsed;
  return cachedTrees;
}

function traverseTree(
  tree: RfDecisionTree,
  features: [number, number, number]
): number {
  let node = 0;
  let guard = 0;
  const maxNodes = tree.children_left.length;

  while (tree.children_left[node] !== -1) {
    if (guard++ > maxNodes) {
      throw new Error('Struktur decision tree tidak valid (loop terdeteksi).');
    }
    const featureIdx = tree.feature[node];
    const threshold = tree.threshold[node];
    const featureValue = features[featureIdx];

    if (featureValue <= threshold) {
      node = tree.children_left[node];
    } else {
      node = tree.children_right[node];
    }
  }

  return tree.value[node];
}

/**
 * Menjalankan inferensi Random Forest Regressor (300 decision trees)
 * dengan input fitur kalender: [month_index, month_sin, month_cos].
 */
export function predictRandomForest(features: [number, number, number]): number {
  const trees = getRandomForestTrees();
  let sum = 0;

  for (let i = 0; i < trees.length; i++) {
    sum += traverseTree(trees[i], features);
  }

  return sum / trees.length;
}

/**
 * Menghasilkan fitur kalender otomatis mulai dari bulan setelah data aktual terakhir
 * (misal data terakhir 2026-11 index 24 -> step 1 adalah 2026-12 index 25).
 */
export function generateFutureCalendarFeatures(params: {
  lastMonthIndex: number;
  lastMonthPeriod: string;
  horizon: number;
}): FutureCalendarFeature[] {
  const { lastMonthIndex, lastMonthPeriod, horizon } = params;
  const [yearStr, monthStr] = lastMonthPeriod.split('-');
  const baseYear = Number(yearStr);
  const baseMonthZeroIdx = Number(monthStr) - 1;

  if (!Number.isFinite(baseYear) || !Number.isFinite(baseMonthZeroIdx)) {
    throw new Error(`Format month_period terakhir tidak valid: ${lastMonthPeriod}`);
  }

  const features: FutureCalendarFeature[] = [];

  for (let step = 1; step <= horizon; step++) {
    const totalMonths = baseMonthZeroIdx + step;
    const year = baseYear + Math.floor(totalMonths / 12);
    const month = (((totalMonths % 12) + 12) % 12) + 1;
    const month_period = `${year}-${String(month).padStart(2, '0')}`;
    const month_index = lastMonthIndex + step;

    const angle = (2 * Math.PI * (month % 12)) / 12;
    const month_sin = Math.sin(angle);
    const month_cos = Math.cos(angle);

    features.push({
      step_ahead: step,
      month_period,
      year,
      month,
      month_index,
      month_sin,
      month_cos,
    });
  }

  return features;
}
