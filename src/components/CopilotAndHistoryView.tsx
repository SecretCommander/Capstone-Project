import { BrainCircuit, Database, Plus, Send } from 'lucide-react';
import React, { useState } from 'react';
import { formatIDR, formatPeriodLabel } from '../lib/format';
import type { HistoricalSaleRecord } from '../types';

interface CopilotAndHistoryViewProps {
  categories: string[];
  historicalSales: HistoricalSaleRecord[];
  onRecordAdded: () => Promise<void>;
}

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

const QUICK_PROMPTS = [
  'Berapa total piutang pelunasan PO yang masih terbuka saat ini?',
  'Model forecasting mana yang paling akurat dan apa alasan bisnisnya?',
  'Kapan puncak penjualan musiman dan kapan harus stok bahan baku?',
  'Berikan 3 strategi meningkatkan konversi DP ke Pelunasan tepat waktu.',
];

export const CopilotAndHistoryView: React.FC<CopilotAndHistoryViewProps> = ({
  categories,
  historicalSales,
  onRecordAdded,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'model',
      text: 'Halo! Saya KriyaTrack Copilot. Saya terhubung langsung dengan data Pre-Order aktif, piutang pelunasan, dan seri historis penjualan 24 bulan terakhir. Silakan ajukan pertanyaan tentang strategi produksi, cashflow PO, atau interpretasi model forecasting.',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Historical Data Form & Filter
  const [histFilter, setHistFilter] = useState<string>('Semua');
  const [newPeriod, setNewPeriod] = useState<string>('2027-01');
  const [newCategory, setNewCategory] = useState<string>(
    categories[0] || 'Tas Anyaman'
  );
  const [newRevenue, setNewRevenue] = useState<string>('24500000');
  const [newOrderCount, setNewOrderCount] = useState<string>('62');
  const [savingHist, setSavingHist] = useState(false);
  const [histError, setHistError] = useState<string | null>(null);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;

    const updated: ChatMessage[] = [
      ...messages,
      { role: 'user', text: trimmed },
    ];
    setMessages(updated);
    setInput('');
    setSending(true);
    setChatError(null);

    try {
      const res = await fetch('/api/v1/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: updated }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || 'Gagal menghubungi Copilot AI');
      }
      setMessages([
        ...updated,
        { role: 'model', text: json.data.reply },
      ]);
    } catch (err) {
      setChatError(
        err instanceof Error
          ? err.message
          : 'Terjadi gangguan pada layanan OpenRouter AI'
      );
    } finally {
      setSending(false);
    }
  };

  const handleAddHistorical = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingHist(true);
    setHistError(null);
    try {
      const res = await fetch('/api/v1/analytics/historical-sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          period: newPeriod,
          product_category: newCategory,
          revenue: Number(newRevenue),
          order_count: Number(newOrderCount),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = Array.isArray(json.errors)
          ? json.errors.join(', ')
          : json.message;
        throw new Error(msg || 'Gagal menambah data historis');
      }
      await onRecordAdded();
    } catch (err) {
      setHistError(
        err instanceof Error ? err.message : 'Gagal menyimpan data historis'
      );
    } finally {
      setSavingHist(false);
    }
  };

  const visibleHistory =
    histFilter === 'Semua'
      ? historicalSales
      : historicalSales.filter((h) => h.product_category === histFilter);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      {/* Left: AI Business & Forecasting Copilot */}
      <section className="xl:col-span-7 flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden min-h-[620px]">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <BrainCircuit className="h-4 w-4 text-teal-700" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                KriyaTrack AI Business &amp; Forecasting Copilot
              </h2>
              <p className="text-xs text-slate-500">
                Tanya jawab berbasis data PO aktif, piutang pelunasan, dan model
                forecasting
              </p>
            </div>
          </div>
        </div>

        {/* Quick Prompts */}
        <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-3">
          <div className="text-[11px] font-medium text-slate-500 mb-2">
            Pertanyaan Cepat
          </div>
          <div className="flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void sendMessage(q)}
                disabled={sending}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-[11px] text-slate-700 hover:border-teal-600 hover:text-teal-800 transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Messages Thread */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex ${
                m.role === 'user' ? 'justify-end' : 'justify-start'
              }`}
            >
              <div
                className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-teal-700 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-800'
                }`}
              >
                {m.text}
              </div>
            </div>
          ))}
          {sending && (
            <div className="flex justify-start">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
                Sedang menganalisis data KriyaTrack...
              </div>
            </div>
          )}
          {chatError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {chatError}
            </div>
          )}
        </div>

        {/* Input Box */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="border-t border-slate-200 p-4 flex items-center gap-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Tanyakan soal tren pendapatan, stok bahan, atau piutang PO..."
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            Kirim
          </button>
        </form>
      </section>

      {/* Right: Historical Sales Dataset Manager */}
      <section className="xl:col-span-5 flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-teal-700" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Dataset Penjualan Historis
              </h2>
              <p className="text-xs text-slate-500">
                Data input untuk pelatihan model forecasting
              </p>
            </div>
          </div>

          <select
            value={histFilter}
            onChange={(e) => setHistFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-600 focus:outline-none"
          >
            <option value="Semua">Semua Kategori</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {/* Add Monthly Entry Form */}
        <form
          onSubmit={handleAddHistorical}
          className="border-b border-slate-200 bg-slate-50/60 p-4 space-y-3"
        >
          <div className="text-xs font-semibold text-slate-700">
            Tambah / Perbarui Realisasi Bulanan
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                Periode (YYYY-MM)
              </label>
              <input
                required
                value={newPeriod}
                onChange={(e) => setNewPeriod(e.target.value)}
                placeholder="2027-01"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                Kategori
              </label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                Pendapatan (Rp)
              </label>
              <input
                required
                type="number"
                min={0}
                step={50000}
                value={newRevenue}
                onChange={(e) => setNewRevenue(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                Jumlah PO
              </label>
              <div className="flex gap-2">
                <input
                  required
                  type="number"
                  min={1}
                  value={newOrderCount}
                  onChange={(e) => setNewOrderCount(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={savingHist}
                  className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Simpan
                </button>
              </div>
            </div>
          </div>
          {histError && (
            <div className="text-xs text-red-600">{histError}</div>
          )}
        </form>

        {/* Historical Sales Table */}
        <div className="flex-1 max-h-[400px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-white border-b border-slate-200 text-[11px] font-medium text-slate-500">
              <tr>
                <th className="py-2.5 px-4">Periode</th>
                <th className="py-2.5 px-3">Kategori</th>
                <th className="py-2.5 px-3 text-right">PO</th>
                <th className="py-2.5 px-4 text-right">Pendapatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs tabular-nums">
              {visibleHistory.slice(0, 32).map((row) => (
                <tr key={row.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono text-slate-700">
                    {formatPeriodLabel(row.period)}
                  </td>
                  <td className="py-2.5 px-3 text-slate-900">
                    {row.product_category}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                    {row.order_count}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-medium text-slate-900">
                    {formatIDR(row.revenue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
