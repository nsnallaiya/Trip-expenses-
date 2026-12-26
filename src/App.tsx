import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Gauge, Home, List, PieChart, Plus, Settings } from 'lucide-react';
import { DashboardTab } from './components/DashboardTab';
import { ExpenseModal } from './components/ExpenseModal';
import { ExpensesTab } from './components/ExpensesTab';
import { JourneyModal, type RefuelExpenseSync } from './components/JourneyModal';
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
  DEFAULT_VEHICLES,
} from './defaults';
import {
  computeTripAnalytics,
  exportBackupJSON,
  exportSingleTripJSON,
  exportTripToCSV,
  generateId,
  loadAppData,
  mergeTripOrBackupJSON,
  parseBackupJSON,
  saveAppData,
} from './engine';
import {
  calculateGpsLegDistance,
  computeJourneyAnalytics,
  exportJourneyToCSV,
  exportJourneyToGPX,
  fetchElevationAndWeather,
} from './journeyEngine';
import type {
  AppData,
  AppSettings,
  BookingNote,
  CategoryItem,
  ChecklistItem,
  Expense,
  JourneyEntry,
  PayerItem,
  PaymentModeItem,
  SavedPlace,
  TabId,
  Trip,
  VehicleItem,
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
    return computeJourneyAnalytics(
      activeTrip,
      data.journeyEntries,
      data.expenses,
      data.settings.homeLocation,
      data.vehicles
    );
  }, [activeTrip, data.journeyEntries, data.expenses, data.settings.homeLocation, data.vehicles]);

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

  // --- Journey CRUD (with optional 1-tap Refuel Sync to Expenses) ---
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
    existingId?: string,
    refuelSync?: RefuelExpenseSync
  ) => {
    const now = new Date().toISOString();
    setData((prev) => {
      const nextJourney = existingId
        ? prev.journeyEntries.map((j) =>
            j.id === existingId ? { ...j, ...payload, updatedAt: now } : j
          )
        : [
            {
              ...payload,
              id: generateId('jrn'),
              createdAt: now,
              updatedAt: now,
            },
            ...prev.journeyEntries,
          ];

      let nextExpenses = prev.expenses;
      if (refuelSync && refuelSync.amount > 0) {
        const fuelCatId =
          prev.categories.find((c) => c.id === 'cat_fuel')?.id ||
          prev.categories.find((c) => c.name.toLowerCase().includes('fuel'))?.id ||
          prev.categories[0]?.id ||
          'cat_fuel';
        const syncedExpense: Expense = {
          id: generateId('exp'),
          tripId: payload.tripId,
          amount: refuelSync.amount,
          categoryId: fuelCatId,
          payerId: refuelSync.payerId,
          paymentModeId: refuelSync.paymentModeId,
          title: refuelSync.title,
          date: refuelSync.date,
          time: refuelSync.time,
          place: refuelSync.place,
          notes: refuelSync.notes,
          createdAt: now,
          updatedAt: now,
        };
        nextExpenses = [syncedExpense, ...prev.expenses];
      }

      return {
        ...prev,
        journeyEntries: nextJourney,
        expenses: nextExpenses,
      };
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

    if (gpsList.length === 0) return;

    const updates = new Map<
      string,
      {
        km?: number;
        mode?: 'road' | 'direct';
        elevationM?: number;
        weatherTempC?: number;
        weatherCode?: number;
        weatherDesc?: string;
        weatherWindKmh?: number;
      }
    >();

    for (let i = 0; i < gpsList.length; i += 1) {
      const curr = gpsList[i];
      if (typeof curr.lat !== 'number' || typeof curr.lon !== 'number') continue;

      const patch: {
        km?: number;
        mode?: 'road' | 'direct';
        elevationM?: number;
        weatherTempC?: number;
        weatherCode?: number;
        weatherDesc?: string;
        weatherWindKmh?: number;
      } = {};

      if (curr.elevationM === undefined || curr.weatherTempC === undefined) {
        const env = await fetchElevationAndWeather(curr.lat, curr.lon);
        if (curr.elevationM === undefined && env.elevationM !== undefined) {
          patch.elevationM = env.elevationM;
        }
        if (curr.weatherTempC === undefined && env.weatherTempC !== undefined) {
          patch.weatherTempC = env.weatherTempC;
          patch.weatherCode = env.weatherCode;
          patch.weatherDesc = env.weatherDesc;
          patch.weatherWindKmh = env.weatherWindKmh;
        }
      }

      if (i > 0) {
        const prev = gpsList[i - 1];
        if (typeof prev.lat === 'number' && typeof prev.lon === 'number') {
          const res = await calculateGpsLegDistance(prev.lat, prev.lon, curr.lat, curr.lon);
          patch.km = res.distanceKm;
          patch.mode = res.mode;
        }
      }

      if (
        patch.km !== undefined ||
        patch.elevationM !== undefined ||
        patch.weatherTempC !== undefined
      ) {
        updates.set(curr.id, patch);
      }
    }

    setData((prev) => ({
      ...prev,
      journeyEntries: prev.journeyEntries.map((j) => {
        const u = updates.get(j.id);
        if (!u) return j;
        return {
          ...j,
          gpsDistanceKm: u.km ?? j.gpsDistanceKm,
          gpsDistanceMode: u.mode ?? j.gpsDistanceMode,
          distanceKm: j.source === 'gps_checkpoint' && u.km !== undefined ? u.km : j.distanceKm,
          elevationM: u.elevationM ?? j.elevationM,
          elevationSource: u.elevationM !== undefined ? 'dem' : j.elevationSource,
          weatherTempC: u.weatherTempC ?? j.weatherTempC,
          weatherCode: u.weatherCode ?? j.weatherCode,
          weatherDesc: u.weatherDesc ?? j.weatherDesc,
          weatherWindKmh: u.weatherWindKmh ?? j.weatherWindKmh,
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

  const handleUpdateTripDestination = (tripId: string, dest: SavedPlace | undefined) => {
    setData((prev) => ({
      ...prev,
      trips: prev.trips.map((t) =>
        t.id === tripId ? { ...t, currentDestination: dest } : t
      ),
    }));
  };

  const handleUpdateTripKit = (
    tripId: string,
    patch: { checklist?: ChecklistItem[]; bookings?: BookingNote[] }
  ) => {
    setData((prev) => ({
      ...prev,
      trips: prev.trips.map((t) => (t.id === tripId ? { ...t, ...patch } : t)),
    }));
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

  const handleSaveVehicles = (items: VehicleItem[]) => {
    setData((prev) => ({ ...prev, vehicles: items }));
  };

  const handleResetDefaultMasters = (
    kind: 'categories' | 'payers' | 'modes' | 'vehicles'
  ) => {
    setData((prev) => {
      if (kind === 'categories') {
        return { ...prev, categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })) };
      }
      if (kind === 'payers') {
        return { ...prev, payers: DEFAULT_PAYERS.map((p) => ({ ...p })) };
      }
      if (kind === 'modes') {
        return { ...prev, paymentModes: DEFAULT_PAYMENT_MODES.map((m) => ({ ...m })) };
      }
      return { ...prev, vehicles: DEFAULT_VEHICLES.map((v) => ({ ...v })) };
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

  const handleMergeJSON = (text: string): string => {
    const { mergedData, summary } = mergeTripOrBackupJSON(data, text);
    setData(mergedData);
    return summary;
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

  return (
    <div className="app-shell">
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
            onUpdateTripKit={handleUpdateTripKit}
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
            homeLocation={data.settings.homeLocation}
            onSaveHomeLocation={(place) => handleUpdateSettings({ homeLocation: place })}
            onUpdateTripDestination={handleUpdateTripDestination}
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
            trips={data.trips}
            allExpenses={data.expenses}
            allJourneyEntries={data.journeyEntries}
            journeyAnalytics={journeyAnalytics}
            categories={data.categories}
            payers={data.payers}
            paymentModes={data.paymentModes}
            settings={data.settings}
            onExportCSV={(filteredList) => {
              if (activeTrip) {
                exportTripToCSV(
                  activeTrip,
                  filteredList,
                  data.categories,
                  data.payers,
                  data.paymentModes
                );
              }
            }}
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
            onShareTripJSON={(t) => {
              void exportSingleTripJSON(t, data);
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
            onSaveVehicles={handleSaveVehicles}
            onResetDefaultMasters={handleResetDefaultMasters}
            onExportJSON={() => exportBackupJSON(data)}
            onImportJSON={handleImportJSON}
            onMergeJSON={handleMergeJSON}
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
          payers={data.payers}
          paymentModes={data.paymentModes}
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
          vehicles={data.vehicles}
          onClose={() => {
            setTripModalOpen(false);
            setEditingTrip(null);
          }}
          onSave={handleSaveTrip}
          onDelete={handleDeleteTrip}
        />
      )}
    </div>
  );
}
