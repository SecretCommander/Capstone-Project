import crypto from 'crypto';
import { generateForecast } from './forecasting.ts';
import type {
  HistoricalSaleRecord,
  OrderRecord,
  OrderStatus,
  OrderStatusLog,
  PredictionLogRecord,
} from './types.ts';

function buildSeedHistoricalSales(): HistoricalSaleRecord[] {
  const categories: Array<{
    name: string;
    base: number;
    monthlyGrowth: number;
    avgPrice: number;
  }> = [
    { name: 'Tote Bag Kanvas Sulam', base: 14500000, monthlyGrowth: 380000, avgPrice: 285000 },
    { name: 'Blouse Linen Sage', base: 18200000, monthlyGrowth: 420000, avgPrice: 385000 },
    { name: 'Kemeja Cropped Butter', base: 9400000, monthlyGrowth: 240000, avgPrice: 245000 },
    { name: 'Set 3 Jepit Pita Satin', base: 5200000, monthlyGrowth: 140000, avgPrice: 45000 },
  ];

  // Realistic Indonesian retail/craft seasonality multipliers (Jan..Dec)
  // Peak around Mar-Apr (Ramadan/Lebaran hampers) & Nov-Dec (year-end corporate gifting)
  const seasonalProfile = [
    0.88, 0.94, 1.24, 1.32, 0.96, 0.91, 0.98, 1.04, 1.01, 1.07, 1.21, 1.36,
  ];

  const records: HistoricalSaleRecord[] = [];
  const startYear = 2025;
  for (let mOffset = 0; mOffset < 24; mOffset++) {
    const year = startYear + Math.floor(mOffset / 12);
    const monthIdx = mOffset % 12;
    const period = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
    const seasonal = seasonalProfile[monthIdx];

    categories.forEach((cat, cIdx) => {
      // Deterministic gentle variance per month + category
      const wave = Math.sin((mOffset + 1) * 1.3 + cIdx * 2.1) * 0.055;
      const trendVal = cat.base + mOffset * cat.monthlyGrowth;
      const revenue = Math.round((trendVal * seasonal * (1 + wave)) / 10000) * 10000;
      const orderCount = Math.max(6, Math.round(revenue / cat.avgPrice));

      records.push({
        id: `hs-${period}-${cIdx}`,
        period,
        product_category: cat.name,
        revenue,
        order_count: orderCount,
      });
    });
  }
  return records;
}

function buildSeedOrders(): {
  orders: OrderRecord[];
  logs: OrderStatusLog[];
} {
  const rawOrders: Array<
    Omit<OrderRecord, 'total_price' | 'remaining_amount'> & {
      paid_extra?: number;
    }
  > = [
    {
      id: 'ord-101',
      order_code: 'PO-842910',
      customer_name: 'Rina Wijaya',
      contact: '081234567890',
      product_name: 'Tote Bag Kanvas Sulam',
      product_category: 'Tote Bag Kanvas Sulam',
      custom_spec: 'Ukuran medium 32cm, motif geometris cokelat tua, tali kulit nabati',
      quantity: 12,
      unit_price: 285000,
      dp_amount: 1400000,
      shipping_address: 'Jl. Pahlawan No. 12, Samarinda',
      status: 'Produksi',
      created_at: '2026-12-02T09:15:00.000Z',
      updated_at: '2026-12-06T14:20:00.000Z',
    },
    {
      id: 'ord-102',
      order_code: 'PO-842915',
      customer_name: 'PT Borneo Hospitality',
      contact: '08115809221',
      product_name: 'Blouse Linen Sage',
      product_category: 'Blouse Linen Sage',
      custom_spec: 'Box bambu ukir logo perusahaan, 25 set kain tenun motif Dayak',
      quantity: 25,
      unit_price: 540000,
      dp_amount: 6750000,
      shipping_address: 'Jl. Jend. Sudirman Kav. 88, Balikpapan',
      status: 'Pelunasan',
      created_at: '2026-11-26T10:00:00.000Z',
      updated_at: '2026-12-10T11:30:00.000Z',
    },
    {
      id: 'ord-103',
      order_code: 'PO-842921',
      customer_name: 'Dimas Pratama',
      contact: '085247110034',
      product_name: 'Kemeja Cropped Butter',
      product_category: 'Kemeja Cropped Butter',
      custom_spec: 'Tinggi 40cm, finishing glasir pasir halus, grafir inisial D&S',
      quantity: 8,
      unit_price: 310000,
      dp_amount: 1000000,
      shipping_address: 'Perum Bukit Indah Blok C4, Yogyakarta',
      status: 'DP',
      created_at: '2026-12-11T08:40:00.000Z',
      updated_at: '2026-12-11T08:40:00.000Z',
    },
    {
      id: 'ord-104',
      order_code: 'PO-842904',
      customer_name: 'Sari Kusuma',
      contact: '081398765432',
      product_name: 'Set 3 Jepit Pita Satin',
      product_category: 'Set 3 Jepit Pita Satin',
      custom_spec: 'Kayu jati perhutani 120x60cm, finishing natural oil doff',
      quantity: 4,
      unit_price: 1650000,
      dp_amount: 2600000,
      paid_extra: 4000000,
      shipping_address: 'Jl. Kemang Timur No. 45, Jakarta Selatan',
      status: 'Siap Kirim',
      created_at: '2026-11-18T13:10:00.000Z',
      updated_at: '2026-12-09T16:45:00.000Z',
    },
    {
      id: 'ord-105',
      order_code: 'PO-842928',
      customer_name: 'Kafe Kopi Mahakam',
      contact: '082155678901',
      product_name: 'Tote Bag Kanvas Sulam',
      product_category: 'Tote Bag Kanvas Sulam',
      custom_spec: '40 set nampan oval + tatakan gelas warna natural & hitam arang',
      quantity: 40,
      unit_price: 145000,
      dp_amount: 2500000,
      shipping_address: 'Jl. Tepian Sungai Mahakam No. 7, Samarinda',
      status: 'Produksi',
      created_at: '2026-12-07T11:20:00.000Z',
      updated_at: '2026-12-08T15:05:00.000Z',
    },
    {
      id: 'ord-106',
      order_code: 'PO-842933',
      customer_name: 'Nadia Larasati',
      contact: '081788990012',
      product_name: 'Blouse Linen Sage',
      product_category: 'Blouse Linen Sage',
      custom_spec: 'Motif Parang kombinasi warna indigo & sogan, panjang 220cm',
      quantity: 6,
      unit_price: 875000,
      dp_amount: 2000000,
      shipping_address: 'Jl. Diponegoro No. 19, Bandung',
      status: 'DP',
      created_at: '2026-12-12T14:50:00.000Z',
      updated_at: '2026-12-12T14:50:00.000Z',
    },
    {
      id: 'ord-107',
      order_code: 'PO-842899',
      customer_name: 'Galeri Nusantara',
      contact: '081900112233',
      product_name: 'Kemeja Cropped Butter',
      product_category: 'Kemeja Cropped Butter',
      custom_spec: '30 pasang cangkir + saucer stoneware speckled krem',
      quantity: 30,
      unit_price: 175000,
      dp_amount: 2250000,
      paid_extra: 3000000,
      shipping_address: 'Jl. Raya Ubud No. 102, Gianyar, Bali',
      status: 'Siap Kirim',
      created_at: '2026-11-12T07:30:00.000Z',
      updated_at: '2026-12-04T09:10:00.000Z',
    },
  ];

  const orders: OrderRecord[] = [];
  const logs: OrderStatusLog[] = [];

  for (const item of rawOrders) {
    const totalPrice = item.quantity * item.unit_price;
    const paidTotal = item.dp_amount + (item.paid_extra ?? 0);
    const remaining = Math.max(0, totalPrice - paidTotal);

    const order: OrderRecord = {
      id: item.id,
      order_code: item.order_code,
      customer_name: item.customer_name,
      contact: item.contact,
      product_name: item.product_name,
      product_category: item.product_category,
      custom_spec: item.custom_spec,
      quantity: item.quantity,
      unit_price: item.unit_price,
      total_price: totalPrice,
      dp_amount: item.dp_amount,
      remaining_amount: remaining,
      shipping_address: item.shipping_address,
      status: item.status,
      created_at: item.created_at,
      updated_at: item.updated_at,
    };
    orders.push(order);

    logs.push({
      id: `log-${item.id}-1`,
      order_id: item.id,
      old_status: null,
      new_status: 'DP',
      note: `Pesanan PO dibuat (DP Rp${item.dp_amount.toLocaleString('id-ID')})`,
      created_at: item.created_at,
    });

    if (item.status === 'Produksi' || item.status === 'Pelunasan' || item.status === 'Siap Kirim') {
      logs.push({
        id: `log-${item.id}-2`,
        order_id: item.id,
        old_status: 'DP',
        new_status: 'Produksi',
        note: 'Material disiapkan dan masuk antrean perajin',
        created_at: item.updated_at,
      });
    }
    if (item.status === 'Pelunasan' || item.status === 'Siap Kirim') {
      logs.push({
        id: `log-${item.id}-3`,
        order_id: item.id,
        old_status: 'Produksi',
        new_status: 'Pelunasan',
        note: 'Produksi selesai QC, menunggu konfirmasi pelunasan',
        created_at: item.updated_at,
      });
    }
    if (item.status === 'Siap Kirim') {
      logs.push({
        id: `log-${item.id}-4`,
        order_id: item.id,
        old_status: 'Pelunasan',
        new_status: 'Siap Kirim',
        note: 'Pelunasan diterima lunas, dikemas dan siap dikirim',
        payment_added: item.paid_extra,
        created_at: item.updated_at,
      });
    }
  }

  return { orders, logs };
}

class KriyaStore {
  orders: OrderRecord[];
  orderLogs: OrderStatusLog[];
  historicalSales: HistoricalSaleRecord[];
  predictionLogs: PredictionLogRecord[];

  constructor() {
    const seededOrders = buildSeedOrders();
    this.orders = seededOrders.orders;
    this.orderLogs = seededOrders.logs;
    this.historicalSales = buildSeedHistoricalSales();

    // Seed initial prediction logs using our real forecasting engine
    const initAll = generateForecast({
      records: this.historicalSales,
      productCategory: null,
      horizonMonths: 6,
      modelType: 'ensemble',
      scenarioUpliftPct: 0,
    });
    const initAnyaman = generateForecast({
      records: this.historicalSales,
      productCategory: 'Tote Bag Kanvas Sulam',
      horizonMonths: 3,
      modelType: 'holt_winters',
      scenarioUpliftPct: 5,
    });

    this.predictionLogs = [
      {
        id: 'pred-init-1',
        horizon_months: 6,
        product_category: null,
        model_type: 'ensemble',
        scenario_uplift_pct: 0,
        input_summary: {
          total_records: this.historicalSales.length,
          last_period: '2026-12',
        },
        prediction_result: initAll.selected,
        created_at: '2026-12-13T08:00:00.000Z',
      },
      {
        id: 'pred-init-2',
        horizon_months: 3,
        product_category: 'Tote Bag Kanvas Sulam',
        model_type: 'holt_winters',
        scenario_uplift_pct: 5,
        input_summary: {
          total_records: this.historicalSales.filter(
            (s) => s.product_category === 'Tote Bag Kanvas Sulam'
          ).length,
          last_period: '2026-12',
        },
        prediction_result: initAnyaman.selected,
        created_at: '2026-12-12T15:30:00.000Z',
      },
    ];
  }

  getOrders(filters?: { status?: string; search?: string }): OrderRecord[] {
    let list = [...this.orders];
    if (filters?.status && filters.status !== 'Semua') {
      list = list.filter((o) => o.status === filters.status);
    }
    if (filters?.search && filters.search.trim() !== '') {
      const q = filters.search.trim().toLowerCase();
      list = list.filter(
        (o) =>
          o.customer_name.toLowerCase().includes(q) ||
          o.order_code.toLowerCase().includes(q) ||
          o.product_name.toLowerCase().includes(q)
      );
    }
    return list.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  getOrderById(id: string): { order: OrderRecord; status_logs: OrderStatusLog[] } | null {
    const order = this.orders.find((o) => o.id === id);
    if (!order) return null;
    const status_logs = this.orderLogs
      .filter((l) => l.order_id === id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    return { order, status_logs };
  }

  createOrder(input: {
    customer_name: string;
    contact: string;
    product_name: string;
    product_category?: string;
    custom_spec: string;
    quantity: number;
    unit_price: number;
    dp_amount: number;
    shipping_address: string;
  }): OrderRecord {
    const now = new Date().toISOString();
    const totalPrice = input.quantity * input.unit_price;
    const remaining = Math.max(0, totalPrice - input.dp_amount);
    const id = `ord-${crypto.randomUUID().slice(0, 8)}`;
    const orderCode = `PO-${Date.now().toString().slice(-6)}`;

    const order: OrderRecord = {
      id,
      order_code: orderCode,
      customer_name: input.customer_name,
      contact: input.contact,
      product_name: input.product_name,
      product_category: input.product_category || input.product_name.trim(),
      custom_spec: input.custom_spec,
      quantity: input.quantity,
      unit_price: input.unit_price,
      total_price: totalPrice,
      dp_amount: input.dp_amount,
      remaining_amount: remaining,
      shipping_address: input.shipping_address,
      status: 'DP',
      created_at: now,
      updated_at: now,
    };

    this.orders.unshift(order);
    this.orderLogs.push({
      id: `log-${crypto.randomUUID().slice(0, 8)}`,
      order_id: id,
      old_status: null,
      new_status: 'DP',
      note: 'Pesanan PO dibuat',
      created_at: now,
    });
    return order;
  }

  updateOrderStatus(
    id: string,
    payload: { status: OrderStatus; additional_payment: number; note?: string | null }
  ): { error?: string; statusCode?: number; data?: OrderRecord } {
    const idx = this.orders.findIndex((o) => o.id === id);
    if (idx === -1) {
      return { error: 'Pesanan tidak ditemukan', statusCode: 404 };
    }
    const existing = this.orders[idx];
    const newRemaining = Math.max(
      0,
      Number(existing.remaining_amount) - payload.additional_payment
    );

    if (payload.status === 'Siap Kirim' && newRemaining > 0) {
      return {
        error: `Status Siap Kirim ditolak karena sisa pembayaran masih Rp${newRemaining.toLocaleString('id-ID')}`,
        statusCode: 400,
      };
    }

    const now = new Date().toISOString();
    const updated: OrderRecord = {
      ...existing,
      status: payload.status,
      remaining_amount: newRemaining,
      updated_at: now,
    };
    this.orders[idx] = updated;

    this.orderLogs.push({
      id: `log-${crypto.randomUUID().slice(0, 8)}`,
      order_id: id,
      old_status: existing.status,
      new_status: payload.status,
      note: payload.note?.trim() || `Status diubah menjadi ${payload.status}`,
      payment_added: payload.additional_payment > 0 ? payload.additional_payment : undefined,
      created_at: now,
    });

    return { data: updated };
  }

  addHistoricalSale(input: {
    period: string;
    product_category: string;
    revenue: number;
    order_count: number;
  }): HistoricalSaleRecord {
    const existingIdx = this.historicalSales.findIndex(
      (r) =>
        r.period === input.period && r.product_category === input.product_category
    );
    if (existingIdx !== -1) {
      this.historicalSales[existingIdx] = {
        ...this.historicalSales[existingIdx],
        revenue: input.revenue,
        order_count: input.order_count,
      };
      return this.historicalSales[existingIdx];
    }

    const row: HistoricalSaleRecord = {
      id: `hs-${crypto.randomUUID().slice(0, 8)}`,
      period: input.period,
      product_category: input.product_category,
      revenue: input.revenue,
      order_count: input.order_count,
    };
    this.historicalSales.push(row);
    this.historicalSales.sort((a, b) => a.period.localeCompare(b.period));
    return row;
  }

  savePredictionLog(log: Omit<PredictionLogRecord, 'id' | 'created_at'>): PredictionLogRecord {
    const record: PredictionLogRecord = {
      ...log,
      id: `pred-${crypto.randomUUID().slice(0, 8)}`,
      created_at: new Date().toISOString(),
    };
    this.predictionLogs.unshift(record);
    if (this.predictionLogs.length > 50) {
      this.predictionLogs = this.predictionLogs.slice(0, 50);
    }
    return record;
  }
}

export const store = new KriyaStore();
