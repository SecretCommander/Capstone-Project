import {
  AlertCircle,
  BrainCircuit,
  CheckCircle2,
  Plus,
  Search,
  X,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  ORDER_STATUS_STYLES,
  formatDateShort,
  formatIDR,
} from '../lib/format';
import type {
  OrderAiEstimate,
  OrderDetail,
  OrderRecord,
  OrderStatus,
} from '../types';

interface OrdersViewProps {
  orders: OrderRecord[];
  categories: string[];
  selectedOrderId: string | null;
  isCreateOpen: boolean;
  onCloseCreate: () => void;
  onOpenCreate: () => void;
  onSelectOrder: (id: string | null) => void;
  onRefreshOrders: (filters?: { status?: string; search?: string }) => Promise<void>;
}

const STATUS_TABS: Array<'Semua' | OrderStatus> = [
  'Semua',
  'DP',
  'Produksi',
  'Pelunasan',
  'Siap Kirim',
];

export const OrdersView: React.FC<OrdersViewProps> = ({
  orders,
  categories,
  selectedOrderId,
  isCreateOpen,
  onCloseCreate,
  onOpenCreate,
  onSelectOrder,
  onRefreshOrders,
}) => {
  const [statusFilter, setStatusFilter] = useState<'Semua' | OrderStatus>('Semua');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Order Detail State
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);
  const [nextStatus, setNextStatus] = useState<OrderStatus>('Produksi');
  const [additionalPayment, setAdditionalPayment] = useState<string>('0');
  const [statusNote, setStatusNote] = useState<string>('');
  const [updatingStatus, setUpdatingStatus] = useState<boolean>(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateSuccess, setUpdateSuccess] = useState<string | null>(null);

  // Create Order Form State
  const [customerName, setCustomerName] = useState('');
  const [contact, setContact] = useState('');
  const [productName, setProductName] = useState('');
  const [productCategory, setProductCategory] = useState(
    categories[0] || 'Tas Anyaman'
  );
  const [customSpec, setCustomSpec] = useState('');
  const [quantity, setQuantity] = useState('5');
  const [unitPrice, setUnitPrice] = useState('250000');
  const [dpAmount, setDpAmount] = useState('500000');
  const [shippingAddress, setShippingAddress] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // AI Spec Estimator State
  const [aiEstimate, setAiEstimate] = useState<OrderAiEstimate | null>(null);
  const [loadingEstimate, setLoadingEstimate] = useState(false);
  const [estimateError, setEstimateError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      void onRefreshOrders({
        status: statusFilter === 'Semua' ? undefined : statusFilter,
        search: searchQuery || undefined,
      });
    }, 200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, searchQuery]);

  const loadOrderDetail = async (id: string) => {
    setLoadingDetail(true);
    setUpdateError(null);
    setUpdateSuccess(null);
    try {
      const res = await fetch(`/api/v1/orders/${id}`);
      const json = await res.json();
      if (res.ok && json.data) {
        setDetail(json.data);
        setNextStatus(json.data.status);
        setAdditionalPayment('0');
        setStatusNote('');
      }
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    if (selectedOrderId) {
      void loadOrderDetail(selectedOrderId);
    } else {
      setDetail(null);
    }
  }, [selectedOrderId]);

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setUpdatingStatus(true);
    setUpdateError(null);
    setUpdateSuccess(null);
    try {
      const res = await fetch(`/api/v1/orders/${detail.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatus,
          additional_payment: Math.max(0, Number(additionalPayment) || 0),
          note: statusNote,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || 'Gagal memperbarui status pesanan');
      }
      await Promise.all([
        loadOrderDetail(detail.id),
        onRefreshOrders({
          status: statusFilter === 'Semua' ? undefined : statusFilter,
          search: searchQuery || undefined,
        }),
      ]);
      setUpdateSuccess('Status dan pembayaran PO berhasil diperbarui.');
    } catch (err) {
      setUpdateError(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat memperbarui status'
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleRunAiEstimate = async () => {
    if (!productName.trim() || !customSpec.trim()) {
      setEstimateError(
        'Isi nama produk dan spesifikasi custom terlebih dahulu sebelum estimasi AI.'
      );
      return;
    }
    setLoadingEstimate(true);
    setEstimateError(null);
    try {
      const res = await fetch('/api/v1/ai/estimate-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_name: productName,
          product_category: productCategory,
          custom_spec: customSpec,
          quantity: Math.max(1, Number(quantity) || 1),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || 'Gagal menjalankan estimasi AI');
      }
      setAiEstimate(json.data);
    } catch (err) {
      setEstimateError(
        err instanceof Error ? err.message : 'Layanan AI gagal merespons'
      );
    } finally {
      setLoadingEstimate(false);
    }
  };

  const applyAiPricing = () => {
    if (!aiEstimate) return;
    const midPrice = Math.round(
      (aiEstimate.recommended_unit_price_min +
        aiEstimate.recommended_unit_price_max) /
        2 /
        5000
    ) * 5000;
    const qty = Math.max(1, Number(quantity) || 1);
    const total = midPrice * qty;
    const suggestedDp =
      Math.round(((total * aiEstimate.recommended_dp_percent) / 100) / 10000) *
      10000;
    setUnitPrice(String(midPrice));
    setDpAmount(String(suggestedDp));
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      const res = await fetch('/api/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: customerName,
          contact,
          product_name: productName,
          product_category: productCategory,
          custom_spec: customSpec,
          quantity: Number(quantity),
          unit_price: Number(unitPrice),
          dp_amount: Number(dpAmount) || 0,
          shipping_address: shippingAddress,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = Array.isArray(json.errors)
          ? json.errors.join(', ')
          : json.message;
        throw new Error(msg || 'Gagal membuat pesanan PO');
      }

      setCustomerName('');
      setContact('');
      setProductName('');
      setCustomSpec('');
      setQuantity('5');
      setUnitPrice('250000');
      setDpAmount('500000');
      setShippingAddress('');
      setAiEstimate(null);
      onCloseCreate();
      await onRefreshOrders({
        status: statusFilter === 'Semua' ? undefined : statusFilter,
        search: searchQuery || undefined,
      });
      if (json.data?.id) {
        onSelectOrder(json.data.id);
      }
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Gagal menyimpan pesanan baru'
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Search & Status Filter Toolbar */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-64 sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kode PO, pelanggan, produk..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === tab
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Buat Pesanan PO
          </button>
        </div>
      </section>

      {/* Orders Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                <th className="py-3 px-4">Kode PO</th>
                <th className="py-3 px-4">Pelanggan</th>
                <th className="py-3 px-4">Produk &amp; Spesifikasi</th>
                <th className="py-3 px-4 text-right">Qty</th>
                <th className="py-3 px-4 text-right">Total Harga</th>
                <th className="py-3 px-4 text-right">Sisa Bayar</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    Tidak ada pesanan PO yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                orders.map((ord) => {
                  const st = ORDER_STATUS_STYLES[ord.status];
                  const isSelected = ord.id === selectedOrderId;
                  return (
                    <tr
                      key={ord.id}
                      onClick={() => onSelectOrder(ord.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {ord.order_code}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {ord.customer_name}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {ord.contact}
                        </div>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-medium text-slate-900 truncate">
                          {ord.product_name}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {ord.custom_spec}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums">
                        {ord.quantity}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        {formatIDR(ord.total_price)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-medium tabular-nums whitespace-nowrap ${
                          ord.remaining_amount > 0
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {ord.remaining_amount > 0
                          ? formatIDR(ord.remaining_amount)
                          : 'Lunas'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`font-medium ${st.text}`}>
                          {ord.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectOrder(ord.id);
                          }}
                          className="font-medium text-teal-700 hover:text-teal-800"
                        >
                          Kelola
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Order Detail & Payment Transition Drawer/Modal */}
      {selectedOrderId && (
        <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/35 backdrop-blur-[1px]">
          <div className="h-full w-full max-w-xl overflow-y-auto bg-white border-l border-slate-200 p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <div className="font-mono text-xs font-medium text-slate-500">
                  {detail?.order_code || 'Memuat...'}
                </div>
                <h3 className="mt-0.5 text-lg font-semibold text-slate-900">
                  {detail?.product_name || 'Detail Pesanan PO'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onSelectOrder(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {loadingDetail || !detail ? (
              <div className="py-12 text-center text-sm text-slate-500">
                Memuat detail pesanan dan riwayat status...
              </div>
            ) : (
              <div className="mt-5 space-y-6">
                {/* Summary Spec & Customer */}
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <div className="text-slate-500">Pelanggan</div>
                    <div className="mt-0.5 font-medium text-slate-900">
                      {detail.customer_name}
                    </div>
                    <div className="font-mono text-slate-500">
                      {detail.contact}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Alamat Pengiriman</div>
                    <div className="mt-0.5 text-slate-800">
                      {detail.shipping_address}
                    </div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-slate-500">Spesifikasi Custom</div>
                    <div className="mt-0.5 text-slate-800">
                      {detail.custom_spec} ({detail.quantity} unit @{' '}
                      {formatIDR(detail.unit_price)})
                    </div>
                  </div>
                </div>

                {/* Payment Progress */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      Progres Pembayaran
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatIDR(detail.total_price - detail.remaining_amount)} /{' '}
                      {formatIDR(detail.total_price)}
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full bg-teal-700 transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            ((detail.total_price - detail.remaining_amount) /
                              Math.max(1, detail.total_price)) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="mt-2 flex justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>DP Awal: {formatIDR(detail.dp_amount)}</span>
                    <span
                      className={
                        detail.remaining_amount > 0
                          ? 'font-medium text-amber-700'
                          : 'font-medium text-emerald-700'
                      }
                    >
                      Sisa: {formatIDR(detail.remaining_amount)}
                    </span>
                  </div>
                </div>

                {/* Update Status & Payment Form */}
                <form
                  onSubmit={handleUpdateStatus}
                  className="rounded-xl border border-slate-200 p-4 space-y-4"
                >
                  <div className="text-sm font-semibold text-slate-900">
                    Perbarui Status &amp; Catat Pembayaran
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Status Baru
                      </label>
                      <select
                        value={nextStatus}
                        onChange={(e) =>
                          setNextStatus(e.target.value as OrderStatus)
                        }
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                      >
                        <option value="DP">DP</option>
                        <option value="Produksi">Produksi</option>
                        <option value="Pelunasan">Pelunasan</option>
                        <option value="Siap Kirim">Siap Kirim</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Pembayaran Tambahan (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={10000}
                        value={additionalPayment}
                        onChange={(e) => setAdditionalPayment(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Catatan Progres
                    </label>
                    <input
                      type="text"
                      value={statusNote}
                      onChange={(e) => setStatusNote(e.target.value)}
                      placeholder="Contoh: Pelunasan transfer BCA diterima"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>

                  {detail.remaining_amount > 0 && (
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        Aturan bisnis: status Siap Kirim mewajibkan sisa bayar
                        Rp0.
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setAdditionalPayment(String(detail.remaining_amount))
                        }
                        className="font-medium text-teal-700 hover:underline whitespace-nowrap"
                      >
                        Isi Lunas ({formatIDR(detail.remaining_amount)})
                      </button>
                    </div>
                  )}

                  {updateError && (
                    <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{updateError}</span>
                    </div>
                  )}

                  {updateSuccess && (
                    <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>{updateSuccess}</span>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={updatingStatus}
                      className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
                    >
                      {updatingStatus ? 'Menyimpan...' : 'Simpan Perubahan'}
                    </button>
                  </div>
                </form>

                {/* Status Log Timeline */}
                <div>
                  <h4 className="text-xs font-semibold text-slate-500 mb-3">
                    Riwayat Status &amp; Pembayaran
                  </h4>
                  <div className="space-y-3 border-l border-slate-200 pl-4 ml-1">
                    {detail.status_logs.map((log) => (
                      <div key={log.id} className="text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">
                            {log.old_status
                              ? `${log.old_status} -> ${log.new_status}`
                              : log.new_status}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {formatDateShort(log.created_at)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-slate-600">{log.note}</p>
                        {log.payment_added ? (
                          <div className="mt-0.5 font-mono text-[11px] text-emerald-700">
                            +{formatIDR(log.payment_added)} diterima
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create PO Modal + AI Spec Estimator */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Buat Pesanan Pre-Order (PO) Baru
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Gunakan AI Estimator untuk menyusun estimasi harga satuan,
                  waktu produksi, dan DP optimal dari spesifikasi custom.
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseCreate}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateOrder} className="mt-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Pelanggan *
                  </label>
                  <input
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Contoh: Rina Wijaya"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kontak (WhatsApp / Telp) *
                  </label>
                  <input
                    required
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="081234567890"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Produk Kriya *
                  </label>
                  <input
                    required
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="Contoh: Tas Anyaman Rotan Custom"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kategori Produk
                  </label>
                  <select
                    value={productCategory}
                    onChange={(e) => setProductCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-700">
                      Spesifikasi Custom *
                    </label>
                    <button
                      type="button"
                      onClick={handleRunAiEstimate}
                      disabled={loadingEstimate}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-800 disabled:opacity-50"
                    >
                      <BrainCircuit className="h-3.5 w-3.5" />
                      {loadingEstimate
                        ? 'Menghitung Estimasi...'
                        : 'Estimasi Harga & Waktu via AI'}
                    </button>
                  </div>
                  <textarea
                    required
                    rows={2}
                    value={customSpec}
                    onChange={(e) => setCustomSpec(e.target.value)}
                    placeholder="Contoh: Ukuran medium 32cm, motif geometris cokelat tua, lapisan kain katun, emboss logo"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              {estimateError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  {estimateError}
                </div>
              )}

              {aiEstimate && (
                <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-teal-900">
                      Rekomendasi Estimator AI · Kompleksitas{' '}
                      {aiEstimate.complexity_level}
                    </div>
                    <button
                      type="button"
                      onClick={applyAiPricing}
                      className="rounded-md bg-teal-700 px-3 py-1 text-[11px] font-medium text-white hover:bg-teal-800"
                    >
                      Terapkan Harga &amp; DP ke Form
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-xs tabular-nums">
                    <div>
                      <div className="text-slate-500">Estimasi Lead Time</div>
                      <div className="font-mono font-semibold text-slate-900">
                        {aiEstimate.estimated_days} hari kerja
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Rentang Harga / Unit</div>
                      <div className="font-mono font-semibold text-slate-900">
                        {formatIDR(aiEstimate.recommended_unit_price_min)} –{' '}
                        {formatIDR(aiEstimate.recommended_unit_price_max)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">DP Aman Disarankan</div>
                      <div className="font-mono font-semibold text-teal-800">
                        {aiEstimate.recommended_dp_percent}% dari total
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700">
                    {aiEstimate.pricing_rationale}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] text-slate-600">
                    <div>
                      <span className="font-semibold text-slate-700">
                        Catatan Material:{' '}
                      </span>
                      {aiEstimate.material_notes.join('; ')}
                    </div>
                    <div>
                      <span className="font-semibold text-slate-700">
                        Alur Produksi:{' '}
                      </span>
                      {aiEstimate.production_steps.join(' -> ')}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kuantitas (Unit) *
                  </label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Harga Satuan (Rp) *
                  </label>
                  <input
                    required
                    type="number"
                    min={1000}
                    step={1000}
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nominal DP Awal (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={5000}
                    value={dpAmount}
                    onChange={(e) => setDpAmount(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Alamat Pengiriman *
                </label>
                <input
                  required
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="Jl. Pahlawan No. 12, Samarinda"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4">
                <div className="text-xs text-slate-600 tabular-nums">
                  Total:{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    {formatIDR(
                      (Number(quantity) || 0) * (Number(unitPrice) || 0)
                    )}
                  </span>{' '}
                  · Sisa Pelunasan:{' '}
                  <span className="font-mono font-semibold text-amber-700">
                    {formatIDR(
                      Math.max(
                        0,
                        (Number(quantity) || 0) * (Number(unitPrice) || 0) -
                          (Number(dpAmount) || 0)
                      )
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onCloseCreate}
                    className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    {creating ? 'Menyimpan...' : 'Simpan Pesanan PO'}
                  </button>
                </div>
              </div>

              {createError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  {createError}
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
