import {
  BarChart3,
  BotMessageSquare,
  ClipboardList,
  LayoutDashboard,
  Menu,
  Plus,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { CopilotAndHistoryView } from './components/CopilotAndHistoryView';
import { ForecastingLabView } from './components/ForecastingLabView';
import { OrdersView } from './components/OrdersView';
import { OverviewView } from './components/OverviewView';
import type {
  HistoricalSaleRecord,
  OrderRecord,
  OverviewData,
} from './types';

type ActiveTab = 'overview' | 'forecasting' | 'orders' | 'copilot';

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'overview',
    label: 'Ringkasan',
    breadcrumb: 'Ringkasan & Pipeline',
    icon: LayoutDashboard,
  },
  {
    id: 'forecasting',
    label: 'Forecasting Lab',
    breadcrumb: 'Model Forecasting & AI',
    icon: BarChart3,
  },
  {
    id: 'orders',
    label: 'Pesanan PO',
    breadcrumb: 'Manajemen Pre-Order',
    icon: ClipboardList,
  },
  {
    id: 'copilot',
    label: 'AI Copilot & Data',
    breadcrumb: 'Copilot & Data Historis',
    icon: BotMessageSquare,
  },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [historicalSales, setHistoricalSales] = useState<HistoricalSaleRecord[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(true);

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [isCreateOrderOpen, setIsCreateOrderOpen] = useState(false);

  const fetchOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const res = await fetch('/api/v1/analytics/overview');
      const json = await res.json();
      if (res.ok && json.data) {
        setOverview(json.data);
      }
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const fetchOrders = useCallback(
    async (filters?: { status?: string; search?: string }) => {
      const params = new URLSearchParams();
      if (filters?.status) params.set('status', filters.status);
      if (filters?.search) params.set('search', filters.search);
      const qs = params.toString();
      const res = await fetch(`/api/v1/orders${qs ? `?${qs}` : ''}`);
      const json = await res.json();
      if (res.ok && json.data) {
        setOrders(json.data);
      }
    },
    []
  );

  const fetchHistoricalSales = useCallback(async () => {
    const res = await fetch('/api/v1/analytics/historical-sales');
    const json = await res.json();
    if (res.ok && json.data) {
      setHistoricalSales(json.data);
    }
  }, []);

  useEffect(() => {
    void Promise.all([
      fetchOverview(),
      fetchOrders(),
      fetchHistoricalSales(),
    ]);
  }, [fetchOverview, fetchOrders, fetchHistoricalSales]);

  const handleOrdersRefresh = async (filters?: {
    status?: string;
    search?: string;
  }) => {
    await Promise.all([fetchOrders(filters), fetchOverview()]);
  };

  const handleHistoricalAdded = async () => {
    await Promise.all([fetchHistoricalSales(), fetchOverview()]);
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];
  const categories = overview?.categories ?? [
    'Tas Anyaman',
    'Batik & Tenun',
    'Keramik Gerabah',
    'Ukiran Kayu',
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 bg-white">
        <div className="h-16 flex items-center px-6 border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            KriyaTrack
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-teal-700' : 'text-slate-400'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 px-6 py-4 text-xs text-slate-500">
          <div className="font-medium text-slate-700">Studio Kriya Samarinda</div>
          <div className="mt-0.5">Manajemen PO &amp; Forecasting</div>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-full bg-white border-r border-slate-200 flex flex-col z-10">
            <div className="h-16 flex items-center justify-between px-5 border-b border-slate-200">
              <span className="font-display text-lg font-bold text-slate-900">
                KriyaTrack
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      active
                        ? 'bg-teal-50 text-teal-800'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar Contract */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Buka navigasi"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">KriyaTrack</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate">
                {currentNav.breadcrumb}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveTab('orders');
              setIsCreateOrderOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Buat Pesanan PO
          </button>
        </header>

        {/* Viewport Content */}
        <main className="flex-1 px-4 sm:px-8 py-6 max-w-[1400px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              overview={overview}
              orders={orders}
              loading={loadingOverview}
              onNavigate={setActiveTab}
              onSelectOrder={setSelectedOrderId}
            />
          )}

          {activeTab === 'forecasting' && <ForecastingLabView />}

          {activeTab === 'orders' && (
            <OrdersView
              orders={orders}
              categories={categories}
              selectedOrderId={selectedOrderId}
              isCreateOpen={isCreateOrderOpen}
              onCloseCreate={() => setIsCreateOrderOpen(false)}
              onOpenCreate={() => setIsCreateOrderOpen(true)}
              onSelectOrder={setSelectedOrderId}
              onRefreshOrders={handleOrdersRefresh}
            />
          )}

          {activeTab === 'copilot' && (
            <CopilotAndHistoryView
              categories={categories}
              historicalSales={historicalSales}
              onRecordAdded={handleHistoricalAdded}
            />
          )}
        </main>
      </div>
    </div>
  );
}
