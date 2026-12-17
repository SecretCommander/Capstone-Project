import type { OrderStatus } from '../types';

export function formatIDR(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

export function formatCompactIDR(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) {
    return `Rp${(value / 1_000_000_000).toFixed(2)} M`;
  }
  if (abs >= 1_000_000) {
    return `Rp${(value / 1_000_000).toFixed(1)} Jt`;
  }
  if (abs >= 1_000) {
    return `Rp${(value / 1_000).toFixed(0)} Rb`;
  }
  return `Rp${Math.round(value)}`;
}

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export function formatPeriodLabel(period: string): string {
  const [y, m] = period.split('-');
  const idx = Number(m) - 1;
  const monthName = MONTH_NAMES[idx] ?? m;
  return `${monthName} ${y}`;
}

export function formatDateShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const ORDER_STATUS_STYLES: Record<
  OrderStatus,
  { text: string; dot: string; label: string }
> = {
  DP: {
    text: 'text-amber-700',
    dot: 'bg-amber-500',
    label: 'DP Diterima',
  },
  Produksi: {
    text: 'text-sky-700',
    dot: 'bg-sky-600',
    label: 'Produksi',
  },
  Pelunasan: {
    text: 'text-orange-700',
    dot: 'bg-orange-600',
    label: 'Menunggu Pelunasan',
  },
  'Siap Kirim': {
    text: 'text-emerald-700',
    dot: 'bg-emerald-600',
    label: 'Siap Kirim',
  },
};
