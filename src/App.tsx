import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Gauge, Home, List, PieChart, Plus, Settings } from 'lucide-react';
import { DashboardTab } from './components/DashboardTab';
import { ExpenseModal } from './components/ExpenseModal';
import { ExpensesTab } from './components/ExpensesTab';
import { JourneyModal } from './components/JourneyModal';
import { JourneyTab } from './components/JourneyTab';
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
import {
  calculateGpsLegDistance,
  computeJourneyAnalytics,
  exportJourneyToCSV,
  exportJourneyToGPX,
  formatDuration,
} from './journeyEngine';
import type {
  AppData,
  AppSettings,
  CategoryItem,
  Expense,
  JourneyEntry,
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

  const [journeyModalOpen, setJourneyModalOpen] = useState<boolean>(false);
  const [editingJourney, setEditingJourney] = useState<JourneyEntry | null>(null);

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

  const journeyAnalytics = useMemo(() => {
    if (!activeTrip) return null;
    return computeJourneyAnalytics(activeTrip, data.journeyEntries, data.expenses);
  }, [activeTrip, data.journeyEntries, data.expenses]);

  const prevJourneyForModal = useMemo(() => {
    if (!journeyAnalytics || journeyAnalytics.legs.length === 0) return null;
    if (editingJourney) {
      const idx = journeyAnalytics.legs.findIndex((l) => l.entry.id === editingJourney.id);
      return idx > 0 ? journeyAnalytics.legs[idx - 1].entry : null;
    }
    return journeyAnalytics.legs[journeyAnalytics.legs.length - 1].entry;
  }, [journeyAnalytics, editingJourney]);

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


  // --- Journey CRUD ---
  const handleOpenAddJourney = () => {
    if (!activeTrip) {
      setEditingTrip(null);
      setTripModalOpen(true);
      return;
    }
    setEditingJourney(null);
    setJourneyModalOpen(true);
  };

  const handleSaveJourney = (
    payload: Omit<JourneyEntry, 'id' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    const now = new Date().toISOString();
    setData((prev) => {
      if (existingId) {
        return {
          ...prev,
          journeyEntries: prev.journeyEntries.map((j) =>
            j.id === existingId ? { ...j, ...payload, updatedAt: now } : j
          ),
        };
      }
      const created: JourneyEntry = {
        ...payload,
        id: generateId('jrn'),
        createdAt: now,
        updatedAt: now,
      };
      return { ...prev, journeyEntries: [created, ...prev.journeyEntries] };
    });
    setJourneyModalOpen(false);
    setEditingJourney(null);
  };

  const handleDeleteJourney = (id: string) => {
    setData((prev) => ({
      ...prev,
      journeyEntries: prev.journeyEntries.filter((j) => j.id !== id),
    }));
    setJourneyModalOpen(false);
    setEditingJourney(null);
  };

  const handleRecalculateRoadDistances = async () => {
    if (!activeTrip) return;
    const gpsList = data.journeyEntries
      .filter(
        (j) =>
          j.tripId === activeTrip.id &&
          typeof j.lat === 'number' &&
          typeof j.lon === 'number'
      )
      .sort((a, b) =>
        `${a.date} ${a.time} ${a.createdAt}`.localeCompare(`${b.date} ${b.time} ${b.createdAt}`)
      );

    if (gpsList.length < 2) return;
    const updates = new Map<string, { km: number; mode: 'road' | 'direct' }>();
    for (let i = 1; i < gpsList.length; i += 1) {
      const prev = gpsList[i - 1];
      const curr = gpsList[i];
      if (
        typeof prev.lat === 'number' &&
        typeof prev.lon === 'number' &&
        typeof curr.lat === 'number' &&
        typeof curr.lon === 'number'
      ) {
        const res = await calculateGpsLegDistance(prev.lat, prev.lon, curr.lat, curr.lon);
        updates.set(curr.id, { km: res.distanceKm, mode: res.mode });
      }
    }

    setData((prev) => ({
      ...prev,
      journeyEntries: prev.journeyEntries.map((j) => {
        const u = updates.get(j.id);
        if (!u) return j;
        return {
          ...j,
          gpsDistanceKm: u.km,
          gpsDistanceMode: u.mode,
          distanceKm: j.source === 'gps_checkpoint' ? u.km : j.distanceKm,
        };
      }),
    }));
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
        journeyEntries: prev.journeyEntries.filter((j) => j.tripId !== tripId),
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
        journeyEntries: [...sample.journeyEntries, ...prev.journeyEntries],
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
      : activeTab === 'journey'
      ? 'Journey'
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
                {activeTrip && activeTab !== 'trips' && (
                  <button
                    type="button"
                    className="ios-nav-trip-btn"
                    onClick={() => setActiveTab('trips')}
                    title="Switch Trip"
                  >
                    <span>{activeTrip.name}</span>
                    <ChevronRight size={13} />
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              className="ios-nav-add-btn"
              onClick={activeTab === 'journey' ? handleOpenAddJourney : handleOpenAddExpense}
              aria-label={activeTab === 'journey' ? 'Add journey log' : 'Add expense'}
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
              journeyAnalytics={journeyAnalytics}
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

          {activeTab === 'journey' && (
            <JourneyTab
              trip={activeTrip}
              analytics={journeyAnalytics}
              onAddEntry={handleOpenAddJourney}
              onEditEntry={(j) => {
                setEditingJourney(j);
                setJourneyModalOpen(true);
              }}
              onQuickSaveEntry={(payload) => handleSaveJourney(payload)}
              onRecalculateRoadDistances={handleRecalculateRoadDistances}
              onExportJourneyCSV={() => {
                if (activeTrip && journeyAnalytics) {
                  exportJourneyToCSV(activeTrip, journeyAnalytics);
                }
              }}
              onExportJourneyGPX={() => {
                if (activeTrip && journeyAnalytics) {
                  exportJourneyToGPX(activeTrip, journeyAnalytics);
                }
              }}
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
              onOpenTrips={() => setActiveTab('trips')}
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
            className={`ios-tab-btn ${activeTab === 'journey' ? 'active' : ''}`}
            onClick={() => setActiveTab('journey')}
          >
            <Gauge size={22} strokeWidth={activeTab === 'journey' ? 2.3 : 1.8} />
            <span>Journey</span>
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

        {journeyModalOpen && activeTrip && (
          <JourneyModal
            tripId={activeTrip.id}
            entry={editingJourney}
            prevEntry={prevJourneyForModal}
            firstOdoKm={journeyAnalytics?.startOdometerKm ?? activeTrip.startOdometer ?? null}
            lastFuelPrice={journeyAnalytics?.latestFuelPrice ?? null}
            onClose={() => {
              setJourneyModalOpen(false);
              setEditingJourney(null);
            }}
            onSave={handleSaveJourney}
            onDelete={handleDeleteJourney}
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

          {journeyAnalytics && journeyAnalytics.entryCount > 0 && (
            <>
              <h3>Journey, Odometer &amp; Fuel Cost Summary</h3>
              <table className="print-table">
                <thead>
                  <tr>
                    <th>Total Distance</th>
                    <th>Mileage (km/L)</th>
                    <th>Avg Speed &amp; Time</th>
                    <th>Petrol Rate</th>
                    <th className="num">Fuel Cost / km</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      {journeyAnalytics.totalDistanceKm} km
                      {journeyAnalytics.startOdometerKm !== null &&
                      journeyAnalytics.latestOdometerKm !== null
                        ? ` (${journeyAnalytics.startOdometerKm} → ${journeyAnalytics.latestOdometerKm})`
                        : ''}
                    </td>
                    <td>
                      {journeyAnalytics.currentKmpl !== null
                        ? `${journeyAnalytics.currentKmpl} km/L (${journeyAnalytics.currentL100} L/100km)`
                        : '—'}
                    </td>
                    <td>
                      {journeyAnalytics.overallAvgSpeedKmh !== null
                        ? `${journeyAnalytics.overallAvgSpeedKmh} km/h`
                        : '—'}{' '}
                      · {formatDuration(journeyAnalytics.totalDrivingMin)}
                    </td>
                    <td>
                      {journeyAnalytics.latestFuelPrice !== null
                        ? `${formatINR(journeyAnalytics.latestFuelPrice, true)}/L`
                        : '—'}
                    </td>
                    <td className="num">
                      {journeyAnalytics.runningFuelCostPerKm !== null
                        ? `${formatINR(journeyAnalytics.runningFuelCostPerKm, true)}/km`
                        : '—'}
                    </td>
                  </tr>
                </tbody>
              </table>

              <table className="print-table">
                <thead>
                  <tr>
                    <th># &amp; Checkpoint</th>
                    <th>Time</th>
                    <th>Odometer</th>
                    <th>Leg km / Speed</th>
                    <th>L/100km → km/L</th>
                    <th className="num">Fuel ₹/km</th>
                  </tr>
                </thead>
                <tbody>
                  {journeyAnalytics.legs.map((leg) => (
                    <tr key={leg.entry.id}>
                      <td>
                        #{leg.index + 1} {leg.entry.label}
                      </td>
                      <td>
                        {leg.entry.date} {formatDisplayTime(leg.entry.time)}
                      </td>
                      <td>{leg.entry.odometerKm ?? '—'}</td>
                      <td>
                        {leg.index === 0
                          ? 'Start'
                          : `+${leg.legDistanceKm} km${
                              leg.legAvgSpeedKmh ? ` · ${leg.legAvgSpeedKmh} km/h` : ''
                            }`}
                      </td>
                      <td>
                        {leg.effectiveKmpl !== null
                          ? `${leg.effectiveL100} → ${leg.effectiveKmpl}`
                          : '—'}
                      </td>
                      <td className="num">
                        {leg.runningFuelCostPerKm !== null
                          ? formatINR(leg.runningFuelCostPerKm, true)
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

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
