import { useEffect, useMemo, useState } from 'react';
import { Home, List, Map as MapIcon, PieChart, Plus, Settings } from 'lucide-react';
import { DashboardTab } from './components/DashboardTab';
import { ExpenseModal } from './components/ExpenseModal';
import { ExpensesTab } from './components/ExpensesTab';
import { ReportsTab } from './components/ReportsTab';
import { SettingsTab } from './components/SettingsTab';
import { TripModal } from './components/TripModal';
import { TripsTab } from './components/TripsTab';
import {
  createEmptyAppData,
  createSampleAppData,
  DEFAULT_CATEGORIES,
  DEFAULT_PAYERS,
  DEFAULT_PAYMENT_MODES,
  TRIP_TYPE_META,
} from './defaults';
import {
  computeTripAnalytics,
  exportBackupJSON,
  exportTripToCSV,
  formatDisplayTime,
  formatINR,
  formatShortDate,
  generateId,
  loadAppData,
  parseBackupJSON,
  saveAppData,
} from './engine';
import type {
  AppData,
  AppSettings,
  CategoryItem,
  Expense,
  PayerItem,
  PaymentModeItem,
  TabId,
  Trip,
} from './types';

export default function App() {
  const [data, setData] = useState<AppData>(() => loadAppData());
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');

  const [expenseModalOpen, setExpenseModalOpen] = useState<boolean>(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);

  const [tripModalOpen, setTripModalOpen] = useState<boolean>(false);
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null);

  useEffect(() => {
    saveAppData(data);
  }, [data]);

  const activeTrip = useMemo(
    () => data.trips.find((t) => t.id === data.activeTripId) || data.trips[0] || null,
    [data.trips, data.activeTripId]
  );

  const analytics = useMemo(() => {
    if (!activeTrip) return null;
    return computeTripAnalytics(
      activeTrip,
      data.expenses,
      data.categories,
      data.payers,
      data.paymentModes
    );
  }, [activeTrip, data.expenses, data.categories, data.payers, data.paymentModes]);

  // --- Expense CRUD ---
  const handleOpenAddExpense = () => {
    if (!activeTrip) {
      setEditingTrip(null);
      setTripModalOpen(true);
      return;
    }
    setEditingExpense(null);
    setExpenseModalOpen(true);
  };

  const handleOpenEditExpense = (exp: Expense) => {
    setEditingExpense(exp);
    setExpenseModalOpen(true);
  };

  const handleSaveExpense = (
    payload: Omit<Expense, 'id' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    const now = new Date().toISOString();
    setData((prev) => {
      if (existingId) {
        return {
          ...prev,
          expenses: prev.expenses.map((e) =>
            e.id === existingId ? { ...e, ...payload, updatedAt: now } : e
          ),
        };
      }
      const created: Expense = {
        ...payload,
        id: generateId('exp'),
        createdAt: now,
        updatedAt: now,
      };
      return { ...prev, expenses: [created, ...prev.expenses] };
    });
    setExpenseModalOpen(false);
    setEditingExpense(null);
  };

  const handleDeleteExpense = (id: string) => {
    setData((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== id),
    }));
    setExpenseModalOpen(false);
    setEditingExpense(null);
  };

  // --- Trip CRUD ---
  const handleSaveTrip = (payload: Omit<Trip, 'id' | 'createdAt'>, existingId?: string) => {
    const now = new Date().toISOString();
    setData((prev) => {
      if (existingId) {
        return {
          ...prev,
          trips: prev.trips.map((t) => (t.id === existingId ? { ...t, ...payload } : t)),
        };
      }
      const created: Trip = {
        ...payload,
        id: generateId('trip'),
        createdAt: now,
      };
      return {
        ...prev,
        activeTripId: created.id,
        trips: [created, ...prev.trips],
      };
    });
    setTripModalOpen(false);
    setEditingTrip(null);
  };

  const handleDeleteTrip = (tripId: string) => {
    setData((prev) => {
      const remainingTrips = prev.trips.filter((t) => t.id !== tripId);
      const nextActive =
        prev.activeTripId === tripId ? remainingTrips[0]?.id ?? null : prev.activeTripId;
      return {
        ...prev,
        activeTripId: nextActive,
        trips: remainingTrips,
        expenses: prev.expenses.filter((e) => e.tripId !== tripId),
      };
    });
    setTripModalOpen(false);
    setEditingTrip(null);
  };

  const handleSelectTrip = (tripId: string) => {
    setData((prev) => ({ ...prev, activeTripId: tripId }));
    setActiveTab('dashboard');
  };

  // --- Masters & Settings ---
  const handleUpdateSettings = (patch: Partial<AppSettings>) => {
    setData((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
  };

  const handleSaveCategories = (items: CategoryItem[]) => {
    setData((prev) => ({ ...prev, categories: items }));
  };

  const handleSavePayers = (items: PayerItem[]) => {
    setData((prev) => ({ ...prev, payers: items }));
  };

  const handleSavePaymentModes = (items: PaymentModeItem[]) => {
    setData((prev) => ({ ...prev, paymentModes: items }));
  };

  const handleResetDefaultMasters = (kind: 'categories' | 'payers' | 'modes') => {
    setData((prev) => {
      if (kind === 'categories') {
        return { ...prev, categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })) };
      }
      if (kind === 'payers') {
        return { ...prev, payers: DEFAULT_PAYERS.map((p) => ({ ...p })) };
      }
      return { ...prev, paymentModes: DEFAULT_PAYMENT_MODES.map((m) => ({ ...m })) };
    });
  };

  const handleLoadSample = () => {
    const sample = createSampleAppData();
    setData((prev) => {
      const existingIds = new Set(prev.trips.map((t) => t.id));
      const sampleTrip = sample.trips[0];
      if (existingIds.has(sampleTrip.id)) {
        return { ...prev, activeTripId: sampleTrip.id };
      }
      return {
        ...prev,
        activeTripId: sampleTrip.id,
        trips: [sampleTrip, ...prev.trips],
        expenses: [...sample.expenses, ...prev.expenses],
      };
    });
    setActiveTab('dashboard');
  };

  const handleImportJSON = (text: string) => {
    const restored = parseBackupJSON(text);
    setData(restored);
    setActiveTab('dashboard');
  };

  const handleClearAll = () => {
    setData(createEmptyAppData());
    setActiveTab('dashboard');
  };

  const navTitle =
    activeTab === 'dashboard'
      ? 'NSN Trip Ledger'
      : activeTab === 'expenses'
      ? 'Expenses'
      : activeTab === 'reports'
      ? 'Reports'
      : activeTab === 'trips'
      ? 'My Trips'
      : 'Masters & Settings';

  // Lookup maps for print report
  const catMap = useMemo(
    () => new Map(data.categories.map((c) => [c.id, c])),
    [data.categories]
  );
  const payerMap = useMemo(
    () => new Map(data.payers.map((p) => [p.id, p])),
    [data.payers]
  );
  const pmMap = useMemo(
    () => new Map(data.paymentModes.map((m) => [m.id, m])),
    [data.paymentModes]
  );

  const printExpenses = useMemo(() => {
    if (!activeTrip) return [];
    return data.expenses
      .filter((e) => e.tripId === activeTrip.id)
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  }, [activeTrip, data.expenses]);

  return (
    <>
      <div className="app-shell no-print">
        {/* iOS Translucent Top Navigation Bar */}
        <header className="ios-navbar">
          <div className="ios-navbar-inner">
            <div className="ios-nav-brand">
              <img
                src="./apple-touch-icon.png?v=2"
                alt="NSN Crest"
                className="ios-nav-logo"
              />
              <div>
                <h1 className="ios-nav-title">{navTitle}</h1>
                {activeTrip && activeTab !== 'trips' && activeTab !== 'settings' && (
                  <div className="ios-nav-sub">{activeTrip.name}</div>
                )}
              </div>
            </div>
            <button
              type="button"
              className="ios-nav-add-btn"
              onClick={handleOpenAddExpense}
              aria-label="Add expense"
            >
              <Plus size={20} strokeWidth={2.4} />
            </button>
          </div>
        </header>

        {/* Main Scroll Container */}
        <main className="ios-main">
          {activeTab === 'dashboard' && (
            <DashboardTab
              trip={activeTrip}
              analytics={analytics}
              expenses={data.expenses}
              categories={data.categories}
              payers={data.payers}
              paymentModes={data.paymentModes}
              onAddExpense={handleOpenAddExpense}
              onEditExpense={handleOpenEditExpense}
              onCreateTrip={() => {
                setEditingTrip(null);
                setTripModalOpen(true);
              }}
              onEditTrip={(t) => {
                setEditingTrip(t);
                setTripModalOpen(true);
              }}
              onLoadSample={handleLoadSample}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'expenses' && (
            <ExpensesTab
              trip={activeTrip}
              expenses={data.expenses}
              categories={data.categories}
              payers={data.payers}
              paymentModes={data.paymentModes}
              onAddExpense={handleOpenAddExpense}
              onEditExpense={handleOpenEditExpense}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsTab
              trip={activeTrip}
              analytics={analytics}
              settings={data.settings}
              onExportCSV={() => {
                if (activeTrip) {
                  exportTripToCSV(
                    activeTrip,
                    data.expenses,
                    data.categories,
                    data.payers,
                    data.paymentModes
                  );
                }
              }}
              onPrintPDF={() => window.print()}
            />
          )}

          {activeTab === 'trips' && (
            <TripsTab
              trips={data.trips}
              activeTripId={activeTrip?.id ?? null}
              expenses={data.expenses}
              onSelectTrip={handleSelectTrip}
              onCreateTrip={() => {
                setEditingTrip(null);
                setTripModalOpen(true);
              }}
              onEditTrip={(t) => {
                setEditingTrip(t);
                setTripModalOpen(true);
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsTab
              data={data}
              onUpdateSettings={handleUpdateSettings}
              onSaveCategories={handleSaveCategories}
              onSavePayers={handleSavePayers}
              onSavePaymentModes={handleSavePaymentModes}
              onResetDefaultMasters={handleResetDefaultMasters}
              onExportJSON={() => exportBackupJSON(data)}
              onImportJSON={handleImportJSON}
              onLoadSample={handleLoadSample}
              onClearAll={handleClearAll}
            />
          )}
        </main>

        {/* iOS Translucent Bottom Tab Bar */}
        <nav className="ios-tabbar" aria-label="Primary Navigation">
          <button
            type="button"
            className={`ios-tab-btn ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            <Home size={22} strokeWidth={activeTab === 'dashboard' ? 2.3 : 1.8} />
            <span>Home</span>
          </button>
          <button
            type="button"
            className={`ios-tab-btn ${activeTab === 'expenses' ? 'active' : ''}`}
            onClick={() => setActiveTab('expenses')}
          >
            <List size={22} strokeWidth={activeTab === 'expenses' ? 2.3 : 1.8} />
            <span>Expenses</span>
          </button>
          <button
            type="button"
            className={`ios-tab-btn ${activeTab === 'reports' ? 'active' : ''}`}
            onClick={() => setActiveTab('reports')}
          >
            <PieChart size={22} strokeWidth={activeTab === 'reports' ? 2.3 : 1.8} />
            <span>Reports</span>
          </button>
          <button
            type="button"
            className={`ios-tab-btn ${activeTab === 'trips' ? 'active' : ''}`}
            onClick={() => setActiveTab('trips')}
          >
            <MapIcon size={22} strokeWidth={activeTab === 'trips' ? 2.3 : 1.8} />
            <span>Trips</span>
          </button>
          <button
            type="button"
            className={`ios-tab-btn ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <Settings size={22} strokeWidth={activeTab === 'settings' ? 2.3 : 1.8} />
            <span>Masters</span>
          </button>
        </nav>

        {/* Modals */}
        {expenseModalOpen && activeTrip && (
          <ExpenseModal
            tripId={activeTrip.id}
            expense={editingExpense}
            categories={data.categories}
            payers={data.payers}
            paymentModes={data.paymentModes}
            settings={data.settings}
            recentPlaces={analytics?.recentPlaces || []}
            onClose={() => {
              setExpenseModalOpen(false);
              setEditingExpense(null);
            }}
            onSave={handleSaveExpense}
            onDelete={handleDeleteExpense}
          />
        )}

        {tripModalOpen && (
          <TripModal
            trip={editingTrip}
            onClose={() => {
              setTripModalOpen(false);
              setEditingTrip(null);
            }}
            onSave={handleSaveTrip}
            onDelete={handleDeleteTrip}
          />
        )}
      </div>

      {/* Print-Only Statement View for Native iOS Save-as-PDF */}
      {activeTrip && analytics && (
        <div className="print-only-report">
          <div className="print-header">
            <div className="print-brand-row">
              <img src="./nsn-crest.png" alt="NSN Coat of Arms" className="print-logo" />
              <div>
                <h1>NSN Trip Ledger · {activeTrip.name}</h1>
            <p>
              {TRIP_TYPE_META[activeTrip.type].label} · {formatShortDate(activeTrip.startDate)}
              {activeTrip.endDate ? ` to ${formatShortDate(activeTrip.endDate)}` : ''}
              {activeTrip.vehicle ? ` · Vehicle: ${activeTrip.vehicle}` : ''}
              {analytics.totalKm !== null ? ` · Distance: ${analytics.totalKm} km` : ''}
            </p>
              </div>
            </div>
          </div>

          <div className="print-kpis">
            <div>
              <span>Total Spent</span>
              <strong>{formatINR(analytics.totalSpent)}</strong>
            </div>
            <div>
              <span>Budget</span>
              <strong>{activeTrip.budget > 0 ? formatINR(activeTrip.budget) : '—'}</strong>
            </div>
            <div>
              <span>Daily Average</span>
              <strong>{formatINR(analytics.dailyAverage)}</strong>
            </div>
            <div>
              <span>Cost / km</span>
              <strong>
                {analytics.costPerKm !== null ? formatINR(analytics.costPerKm, true) : '—'}
              </strong>
            </div>
          </div>

          <h3>Who Spent Summary</h3>
          <table className="print-table">
            <thead>
              <tr>
                <th>Person</th>
                <th>Transactions</th>
                <th>Share %</th>
                <th className="num">Total (INR)</th>
              </tr>
            </thead>
            <tbody>
              {analytics.byPayer.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td>{p.count}</td>
                  <td>{p.pct.toFixed(1)}%</td>
                  <td className="num">{formatINR(p.total, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3>Category Summary</h3>
          <table className="print-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Count</th>
                <th>Share %</th>
                <th className="num">Total (INR)</th>
              </tr>
            </thead>
            <tbody>
              {analytics.byCategory.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td>{c.count}</td>
                  <td>{c.pct.toFixed(1)}%</td>
                  <td className="num">{formatINR(c.total, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3>Itemized Expense Ledger</h3>
          <table className="print-table">
            <thead>
              <tr>
                <th>Date / Time</th>
                <th>Description & Place</th>
                <th>Category</th>
                <th>Who</th>
                <th>Mode</th>
                <th className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {printExpenses.map((e) => (
                <tr key={e.id}>
                  <td>
                    {e.date} {e.time ? formatDisplayTime(e.time) : ''}
                  </td>
                  <td>
                    {e.title}
                    {e.place ? ` (${e.place})` : ''}
                  </td>
                  <td>{catMap.get(e.categoryId)?.name || 'Other'}</td>
                  <td>{payerMap.get(e.payerId)?.name || 'Other'}</td>
                  <td>{pmMap.get(e.paymentModeId)?.name || 'Other'}</td>
                  <td className="num">{formatINR(e.amount, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
