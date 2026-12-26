import {
  createEmptyAppData,
  DEFAULT_CATEGORIES,
  DEFAULT_PAYERS,
  DEFAULT_PAYMENT_MODES,
  DEFAULT_SETTINGS,
  DEFAULT_VEHICLES,
} from './defaults';
import type {
  AppData,
  BudgetBurnRate,
  CategoryBreakdown,
  CategoryItem,
  CategoryPayerMatrix,
  CrossTripRow,
  DayBreakdown,
  Expense,
  JourneyAnalytics,
  JourneyEntry,
  PayerBreakdown,
  PayerItem,
  PaymentModeBreakdown,
  PaymentModeItem,
  PlaceBreakdown,
  ReportFilter,
  SavedPlace,
  SettlementTransfer,
  Trip,
  TripAnalytics,
  VehicleItem,
  VehicleLifetimeStats,
} from './types';

export const STORAGE_KEY = 'nsn_trip_ledger_data_v1';
const LEGACY_STORAGE_KEY = 'tripleger_india_data_v1';

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function getNowDateStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getNowTimeStr(): string {
  const d = new Date();
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${min}`;
}

export function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '??';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function formatINR(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasFraction = Math.abs(safe % 1) > 0.001;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: showDecimals || hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  return `${safe < 0 ? '-' : ''}₹${formatted}`;
}

export function formatShortINR(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

export function formatDisplayDate(dateStr: string): string {
  if (!dateStr) return 'No Date';
  const today = getNowDateStr();
  const yest = new Date();
  yest.setDate(yest.getDate() - 1);
  const yestStr = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(
    yest.getDate()
  ).padStart(2, '0')}`;

  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;

  const formatted = parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    weekday: 'short',
  });

  if (dateStr === today) return `Today · ${formatted}`;
  if (dateStr === yestStr) return `Yesterday · ${formatted}`;
  return formatted;
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return '';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function formatDisplayTime(timeStr: string): string {
  if (!timeStr || !timeStr.includes(':')) return '';
  const [hRaw, mRaw] = timeStr.split(':');
  const h = Number(hRaw);
  const m = Number(mRaw);
  if (Number.isNaN(h) || Number.isNaN(m)) return timeStr;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function loadAppData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return createEmptyAppData();
    const parsed = JSON.parse(raw) as Partial<AppData>;
    return normalizeAppData(parsed);
  } catch {
    return createEmptyAppData();
  }
}

export function normalizeAppData(raw: Partial<AppData>): AppData {
  const trips = Array.isArray(raw.trips) ? raw.trips : [];
  const expenses = Array.isArray(raw.expenses) ? raw.expenses : [];
  const journeyEntries = Array.isArray(raw.journeyEntries) ? raw.journeyEntries : [];
  const categories =
    Array.isArray(raw.categories) && raw.categories.length > 0
      ? raw.categories
      : DEFAULT_CATEGORIES.map((c) => ({ ...c }));
  const payers =
    Array.isArray(raw.payers) && raw.payers.length > 0
      ? raw.payers
      : DEFAULT_PAYERS.map((p) => ({ ...p }));
  const paymentModes =
    Array.isArray(raw.paymentModes) && raw.paymentModes.length > 0
      ? raw.paymentModes
      : DEFAULT_PAYMENT_MODES.map((m) => ({ ...m }));
  const vehicles =
    Array.isArray(raw.vehicles) && raw.vehicles.length > 0
      ? raw.vehicles
      : DEFAULT_VEHICLES.map((v) => ({ ...v }));

  let activeTripId = raw.activeTripId ?? null;
  if (activeTripId && !trips.some((t) => t.id === activeTripId)) {
    activeTripId = trips.length > 0 ? trips[0].id : null;
  } else if (!activeTripId && trips.length > 0) {
    activeTripId = trips[0].id;
  }

  return {
    version: 2,
    activeTripId,
    trips,
    expenses,
    journeyEntries,
    categories,
    payers,
    paymentModes,
    vehicles,
    settings: {
      ...DEFAULT_SETTINGS,
      ...(raw.settings || {}),
    },
  };
}

export function saveAppData(data: AppData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function filterExpensesForReport(
  trip: Trip,
  allExpenses: Expense[],
  filter: ReportFilter
): Expense[] {
  return allExpenses.filter((e) => {
    if (e.tripId !== trip.id) return false;
    if (filter.dateFrom && e.date && e.date < filter.dateFrom) return false;
    if (filter.dateTo && e.date && e.date > filter.dateTo) return false;
    if (filter.payerId !== 'all' && e.payerId !== filter.payerId) return false;
    if (filter.categoryId !== 'all' && e.categoryId !== filter.categoryId) return false;
    return true;
  });
}

export function computeTripAnalytics(
  trip: Trip,
  allExpenses: Expense[],
  categories: CategoryItem[],
  payers: PayerItem[],
  paymentModes: PaymentModeItem[]
): TripAnalytics {
  const tripExpenses = allExpenses.filter((e) => e.tripId === trip.id);
  const totalSpent = tripExpenses.reduce((sum, e) => sum + e.amount, 0);
  const expenseCount = tripExpenses.length;

  const daySet = new Set(tripExpenses.map((e) => e.date).filter(Boolean));
  let daysCount = daySet.size;
  if (daysCount === 0 && trip.startDate) {
    daysCount = 1;
  }
  const dailyAverage = daysCount > 0 ? totalSpent / daysCount : 0;

  const budgetRemaining = trip.budget > 0 ? trip.budget - totalSpent : 0;
  const budgetUsedPct = trip.budget > 0 ? (totalSpent / trip.budget) * 100 : 0;

  let highestExpense: Expense | null = null;
  for (const e of tripExpenses) {
    if (!highestExpense || e.amount > highestExpense.amount) {
      highestExpense = e;
    }
  }

  let totalKm: number | null = null;
  let costPerKm: number | null = null;
  if (
    typeof trip.startOdometer === 'number' &&
    typeof trip.endOdometer === 'number' &&
    trip.endOdometer > trip.startOdometer
  ) {
    totalKm = trip.endOdometer - trip.startOdometer;
    costPerKm = totalKm > 0 ? totalSpent / totalKm : null;
  }

  const catMap = new Map<string, CategoryItem>(categories.map((c) => [c.id, c]));
  const catTotals = new Map<string, { total: number; count: number }>();
  for (const e of tripExpenses) {
    const prev = catTotals.get(e.categoryId) || { total: 0, count: 0 };
    catTotals.set(e.categoryId, { total: prev.total + e.amount, count: prev.count + 1 });
  }
  const byCategory: CategoryBreakdown[] = Array.from(catTotals.entries())
    .map(([id, agg]) => {
      const meta = catMap.get(id);
      return {
        id,
        name: meta ? meta.name : 'Deleted Category',
        icon: meta ? meta.icon : '📦',
        color: meta ? meta.color : '#8E8E93',
        total: agg.total,
        count: agg.count,
        pct: totalSpent > 0 ? (agg.total / totalSpent) * 100 : 0,
      };
    })
    .sort((a, b) => b.total - a.total);

  const payerMap = new Map<string, PayerItem>(payers.map((p) => [p.id, p]));
  const payerTotals = new Map<string, { total: number; count: number }>();
  for (const p of payers) {
    payerTotals.set(p.id, { total: 0, count: 0 });
  }
  for (const e of tripExpenses) {
    const prev = payerTotals.get(e.payerId) || { total: 0, count: 0 };
    payerTotals.set(e.payerId, { total: prev.total + e.amount, count: prev.count + 1 });
  }
  const activePayerCount = Math.max(1, payerTotals.size);
  const fairShare = totalSpent / activePayerCount;

  const byPayer: PayerBreakdown[] = Array.from(payerTotals.entries())
    .map(([id, agg]) => {
      const meta = payerMap.get(id);
      return {
        id,
        name: meta ? meta.name : 'Removed Person',
        color: meta ? meta.color : '#8E8E93',
        initials: meta ? meta.initials : '??',
        total: agg.total,
        count: agg.count,
        pct: totalSpent > 0 ? (agg.total / totalSpent) * 100 : 0,
        fairShare,
        netBalance: agg.total - fairShare,
      };
    })
    .sort((a, b) => b.total - a.total);

  const settlements: SettlementTransfer[] = [];
  if (totalSpent > 0 && byPayer.length >= 2) {
    const debtors = byPayer
      .filter((p) => p.netBalance < -0.5)
      .map((p) => ({ id: p.id, name: p.name, amount: -p.netBalance }))
      .sort((a, b) => b.amount - a.amount);
    const creditors = byPayer
      .filter((p) => p.netBalance > 0.5)
      .map((p) => ({ id: p.id, name: p.name, amount: p.netBalance }))
      .sort((a, b) => b.amount - a.amount);

    let di = 0;
    let ci = 0;
    while (di < debtors.length && ci < creditors.length) {
      const pay = Math.min(debtors[di].amount, creditors[ci].amount);
      if (pay >= 1) {
        settlements.push({
          fromId: debtors[di].id,
          fromName: debtors[di].name,
          toId: creditors[ci].id,
          toName: creditors[ci].name,
          amount: Math.round(pay),
        });
      }
      debtors[di].amount -= pay;
      creditors[ci].amount -= pay;
      if (debtors[di].amount < 0.5) di += 1;
      if (creditors[ci].amount < 0.5) ci += 1;
    }
  }

  const pmMap = new Map<string, PaymentModeItem>(paymentModes.map((m) => [m.id, m]));
  const pmTotals = new Map<string, { total: number; count: number }>();
  for (const e of tripExpenses) {
    const prev = pmTotals.get(e.paymentModeId) || { total: 0, count: 0 };
    pmTotals.set(e.paymentModeId, { total: prev.total + e.amount, count: prev.count + 1 });
  }
  const byPaymentMode: PaymentModeBreakdown[] = Array.from(pmTotals.entries())
    .map(([id, agg]) => {
      const meta = pmMap.get(id);
      return {
        id,
        name: meta ? meta.name : 'Other Mode',
        icon: meta ? meta.icon : '💳',
        total: agg.total,
        count: agg.count,
        pct: totalSpent > 0 ? (agg.total / totalSpent) * 100 : 0,
      };
    })
    .sort((a, b) => b.total - a.total);

  const dayTotals = new Map<string, { total: number; count: number }>();
  for (const e of tripExpenses) {
    const key = e.date || 'Unscheduled';
    const prev = dayTotals.get(key) || { total: 0, count: 0 };
    dayTotals.set(key, { total: prev.total + e.amount, count: prev.count + 1 });
  }
  const byDay: DayBreakdown[] = Array.from(dayTotals.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, agg]) => ({
      date,
      shortLabel: formatShortDate(date),
      fullLabel: formatDisplayDate(date),
      total: agg.total,
      count: agg.count,
    }));

  const seenPlaces = new Set<string>();
  const recentPlaces: string[] = [];
  const sortedByUpdated = [...tripExpenses].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  );
  for (const e of sortedByUpdated) {
    const trimmed = (e.place || '').trim();
    if (trimmed && !seenPlaces.has(trimmed.toLowerCase())) {
      seenPlaces.add(trimmed.toLowerCase());
      recentPlaces.push(trimmed);
      if (recentPlaces.length >= 6) break;
    }
  }

  return {
    totalSpent,
    expenseCount,
    daysCount,
    dailyAverage,
    budgetRemaining,
    budgetUsedPct,
    highestExpense,
    totalKm,
    costPerKm,
    byCategory,
    byPayer,
    settlements,
    byPaymentMode,
    byDay,
    recentPlaces,
  };
}

export function computePlaceBreakdown(expenses: Expense[]): PlaceBreakdown[] {
  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const map = new Map<string, { display: string; total: number; count: number }>();
  for (const e of expenses) {
    const raw = (e.place || '').trim() || 'Unspecified Place';
    const key = raw.toLowerCase();
    const prev = map.get(key) || { display: raw, total: 0, count: 0 };
    map.set(key, { display: prev.display, total: prev.total + e.amount, count: prev.count + 1 });
  }
  return Array.from(map.values())
    .map((v) => ({
      place: v.display,
      total: v.total,
      count: v.count,
      pct: total > 0 ? (v.total / total) * 100 : 0,
    }))
    .sort((a, b) => b.total - a.total);
}

export function computeCategoryPayerMatrix(
  expenses: Expense[],
  categories: CategoryItem[],
  payers: PayerItem[]
): CategoryPayerMatrix {
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const payerMap = new Map(payers.map((p) => [p.id, p]));

  const usedCatIds = new Set<string>();
  const usedPayerIds = new Set<string>(payers.map((p) => p.id));
  const cells: Record<string, Record<string, number>> = {};
  const rowTotals: Record<string, number> = {};
  const colTotals: Record<string, number> = {};
  let grandTotal = 0;

  for (const e of expenses) {
    usedCatIds.add(e.categoryId);
    usedPayerIds.add(e.payerId);
    if (!cells[e.categoryId]) cells[e.categoryId] = {};
    cells[e.categoryId][e.payerId] = (cells[e.categoryId][e.payerId] || 0) + e.amount;
    rowTotals[e.categoryId] = (rowTotals[e.categoryId] || 0) + e.amount;
    colTotals[e.payerId] = (colTotals[e.payerId] || 0) + e.amount;
    grandTotal += e.amount;
  }

  const catList = Array.from(usedCatIds)
    .map((id) => ({
      id,
      name: catMap.get(id)?.name || 'Other',
      icon: catMap.get(id)?.icon || '📦',
    }))
    .sort((a, b) => (rowTotals[b.id] || 0) - (rowTotals[a.id] || 0));

  const payerList = Array.from(usedPayerIds).map((id) => ({
    id,
    name: payerMap.get(id)?.name || 'Other',
  }));

  return {
    categories: catList,
    payers: payerList,
    cells,
    rowTotals,
    colTotals,
    grandTotal,
  };
}

export function computeBudgetBurnRate(
  trip: Trip,
  totalSpent: number,
  activeDaysCount: number
): BudgetBurnRate | null {
  if (!trip.budget || trip.budget <= 0) return null;

  const parseDay = (d?: string): number | null => {
    if (!d) return null;
    const ms = new Date(`${d}T00:00:00`).getTime();
    return Number.isNaN(ms) ? null : ms;
  };

  const startMs = parseDay(trip.startDate);
  const endMs = parseDay(trip.endDate);
  const todayMs = parseDay(getNowDateStr());

  let plannedDays = Math.max(1, activeDaysCount);
  if (startMs !== null && endMs !== null && endMs >= startMs) {
    plannedDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
  }

  let elapsedDays = Math.max(1, activeDaysCount);
  if (trip.status === 'completed') {
    elapsedDays = plannedDays;
  } else if (startMs !== null && todayMs !== null && todayMs >= startMs) {
    const calElapsed = Math.round((todayMs - startMs) / 86400000) + 1;
    elapsedDays = Math.min(plannedDays, Math.max(activeDaysCount, calElapsed));
  }

  const plannedDaily = trip.budget / plannedDays;
  const actualDaily = totalSpent / Math.max(1, elapsedDays);
  const projectedTotal =
    trip.status === 'completed' ? totalSpent : actualDaily * plannedDays;
  const projectedVariance = trip.budget - projectedTotal;

  return {
    budget: trip.budget,
    spent: totalSpent,
    plannedDays,
    elapsedDays,
    plannedDaily,
    actualDaily,
    projectedTotal,
    projectedVariance,
  };
}

export function computeCrossTripComparison(
  trips: Trip[],
  allExpenses: Expense[],
  allJourneyEntries: JourneyEntry[]
): CrossTripRow[] {
  return trips.map((t) => {
    const exps = allExpenses.filter((e) => e.tripId === t.id);
    const totalSpent = exps.reduce((s, e) => s + e.amount, 0);
    const days = Math.max(1, new Set(exps.map((e) => e.date).filter(Boolean)).size);
    const dailyAvg = totalSpent / days;

    const jList = allJourneyEntries
      .filter((j) => j.tripId === t.id)
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

    const odos = jList
      .map((j) => j.odometerKm)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    let totalKm = 0;
    if (odos.length >= 2) {
      totalKm = Math.round((Math.max(...odos) - Math.min(...odos)) * 10) / 10;
    } else if (
      typeof t.startOdometer === 'number' &&
      typeof t.endOdometer === 'number' &&
      t.endOdometer > t.startOdometer
    ) {
      totalKm = Math.round((t.endOdometer - t.startOdometer) * 10) / 10;
    } else {
      totalKm =
        Math.round(
          jList.reduce((s, j) => s + (j.distanceKm || j.gpsDistanceKm || 0), 0) * 10
        ) / 10;
    }

    let avgKmpl: number | null = null;
    let latestPrice: number | null = null;
    for (const j of jList) {
      if (typeof j.consumptionL100 === 'number' && j.consumptionL100 > 0) {
        avgKmpl = Math.round((100 / j.consumptionL100) * 100) / 100;
      } else if (typeof j.mileageKmpl === 'number' && j.mileageKmpl > 0) {
        avgKmpl = Math.round(j.mileageKmpl * 100) / 100;
      }
      if (typeof j.fuelPricePerLitre === 'number' && j.fuelPricePerLitre > 0) {
        latestPrice = j.fuelPricePerLitre;
      }
    }

    const fuelCostPerKm =
      avgKmpl && latestPrice ? Math.round((latestPrice / avgKmpl) * 100) / 100 : null;
    const allInCostPerKm =
      totalKm > 0 && totalSpent > 0 ? Math.round((totalSpent / totalKm) * 100) / 100 : null;

    return {
      tripId: t.id,
      name: t.name,
      type: t.type,
      status: t.status,
      startDate: t.startDate,
      totalSpent,
      dailyAvg,
      totalKm,
      avgKmpl,
      fuelCostPerKm,
      allInCostPerKm,
    };
  });
}

export function computeVehicleLifetimeStats(
  vehicles: VehicleItem[],
  trips: Trip[],
  allJourneyEntries: JourneyEntry[]
): Map<string, VehicleLifetimeStats> {
  const map = new Map<string, VehicleLifetimeStats>();

  for (const v of vehicles) {
    const matchedTrips = trips.filter(
      (t) =>
        t.vehicleId === v.id ||
        (!t.vehicleId && t.vehicle && t.vehicle.toLowerCase() === v.name.toLowerCase())
    );
    let totalKm = 0;
    let totalLitres = 0;
    let totalFuelCost = 0;

    for (const t of matchedTrips) {
      const jList = allJourneyEntries
        .filter((j) => j.tripId === t.id)
        .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
      const odos = jList
        .map((j) => j.odometerKm)
        .filter((n): n is number => typeof n === 'number' && n > 0);
      let tripKm = 0;
      if (odos.length >= 2) {
        tripKm = Math.max(...odos) - Math.min(...odos);
      } else if (
        typeof t.startOdometer === 'number' &&
        typeof t.endOdometer === 'number' &&
        t.endOdometer > t.startOdometer
      ) {
        tripKm = t.endOdometer - t.startOdometer;
      }
      totalKm += tripKm;

      let latestL100: number | null = null;
      let latestPrice: number | null = v.defaultFuelPrice ?? null;
      for (const j of jList) {
        if (typeof j.consumptionL100 === 'number' && j.consumptionL100 > 0) {
          latestL100 = j.consumptionL100;
        } else if (typeof j.mileageKmpl === 'number' && j.mileageKmpl > 0) {
          latestL100 = 100 / j.mileageKmpl;
        }
        if (typeof j.fuelPricePerLitre === 'number' && j.fuelPricePerLitre > 0) {
          latestPrice = j.fuelPricePerLitre;
        }
      }
      if (tripKm > 0 && latestL100) {
        const l = (tripKm * latestL100) / 100;
        totalLitres += l;
        if (latestPrice) totalFuelCost += l * latestPrice;
      }
    }

    map.set(v.id, {
      vehicleId: v.id,
      tripCount: matchedTrips.length,
      totalKm: Math.round(totalKm * 10) / 10,
      avgKmpl:
        totalKm > 0 && totalLitres > 0
          ? Math.round((totalKm / totalLitres) * 100) / 100
          : null,
      avgFuelCostPerKm:
        totalKm > 0 && totalFuelCost > 0
          ? Math.round((totalFuelCost / totalKm) * 100) / 100
          : null,
    });
  }

  return map;
}

export function buildWhatsAppTripSummary(
  trip: Trip,
  analytics: TripAnalytics,
  journeyAnalytics: JourneyAnalytics | null,
  filterLabel?: string
): string {
  const lines: string[] = [];
  lines.push(`*NSN Trip Ledger — ${trip.name}*`);
  lines.push(
    `Dates: ${formatShortDate(trip.startDate)}${
      trip.endDate ? ` to ${formatShortDate(trip.endDate)}` : ' (Ongoing)'
    }${trip.vehicle ? ` · ${trip.vehicle}` : ''}`
  );
  if (filterLabel) lines.push(`Filter: ${filterLabel}`);
  lines.push('');
  lines.push(`*Total Spent:* ${formatINR(analytics.totalSpent)} (${analytics.expenseCount} items)`);
  if (trip.budget > 0) {
    lines.push(
      `*Budget:* ${formatINR(trip.budget)} (${
        analytics.budgetRemaining >= 0
          ? `${formatINR(analytics.budgetRemaining)} left`
          : `${formatINR(Math.abs(analytics.budgetRemaining))} over`
      })`
    );
  }
  lines.push(`*Daily Avg:* ${formatINR(analytics.dailyAverage)}`);

  if (journeyAnalytics && journeyAnalytics.totalDistanceKm > 0) {
    lines.push('');
    lines.push('*Drive & Mileage:*');
    lines.push(`• Distance: ${journeyAnalytics.totalDistanceKm} km`);
    if (journeyAnalytics.currentKmpl !== null) {
      lines.push(
        `• Mileage: ${journeyAnalytics.currentKmpl} km/L (${journeyAnalytics.currentL100} L/100km)`
      );
    }
    if (journeyAnalytics.runningFuelCostPerKm !== null) {
      lines.push(`• Fuel Cost/km: ${formatINR(journeyAnalytics.runningFuelCostPerKm, true)}/km`);
    }
    if (journeyAnalytics.overallAvgSpeedKmh !== null) {
      lines.push(`• Moving Avg Speed: ${journeyAnalytics.overallAvgSpeedKmh} km/h`);
    }
  }

  if (analytics.byPayer.length > 0) {
    lines.push('');
    lines.push('*Who Spent:*');
    for (const p of analytics.byPayer) {
      if (p.total > 0) {
        lines.push(`• ${p.name}: ${formatINR(p.total)} (${p.pct.toFixed(0)}%)`);
      }
    }
  }

  if (analytics.byCategory.length > 0) {
    lines.push('');
    lines.push('*Top Categories:*');
    for (const c of analytics.byCategory.slice(0, 6)) {
      lines.push(`• ${c.icon} ${c.name}: ${formatINR(c.total)} (${c.pct.toFixed(0)}%)`);
    }
  }

  return lines.join('\n');
}

export async function detectCurrentPlace(): Promise<{
  place: string;
  source: 'nominatim' | 'coords';
}> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    throw new Error('Location services are not supported in this browser.');
  }

  const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      timeout: 8000,
      maximumAge: 60000,
    });
  });

  const lat = pos.coords.latitude;
  const lon = pos.coords.longitude;
  const fallbackCoords = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lon)}&zoom=14&addressdetails=1`;
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    window.clearTimeout(timer);

    if (!resp.ok) {
      return { place: fallbackCoords, source: 'coords' };
    }
    const data = (await resp.json()) as {
      address?: Record<string, string>;
      display_name?: string;
    };
    const addr = data.address || {};
    const locality =
      addr.suburb ||
      addr.neighbourhood ||
      addr.village ||
      addr.town ||
      addr.city ||
      addr.county;
    const region = addr.city || addr.state_district || addr.state;
    const parts: string[] = [];
    for (const candidate of [locality, region]) {
      if (candidate && !parts.includes(candidate)) {
        parts.push(candidate);
      }
    }
    if (parts.length > 0) {
      return { place: parts.join(', '), source: 'nominatim' };
    }
    if (data.display_name) {
      const shortDisplay = data.display_name.split(',').slice(0, 2).join(', ').trim();
      if (shortDisplay) return { place: shortDisplay, source: 'nominatim' };
    }
  } catch {
    // Offline or timeout: fall back cleanly to GPS coordinates
  }

  return { place: fallbackCoords, source: 'coords' };
}

function escapeCsvCell(value: string | number | undefined): string {
  const s = value === undefined || value === null ? '' : String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportTripToCSV(
  trip: Trip,
  allExpenses: Expense[],
  categories: CategoryItem[],
  payers: PayerItem[],
  paymentModes: PaymentModeItem[]
): void {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const payerMap = new Map(payers.map((p) => [p.id, p.name]));
  const pmMap = new Map(paymentModes.map((m) => [m.id, m.name]));

  const tripExpenses = allExpenses
    .filter((e) => e.tripId === trip.id)
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

  const headers = [
    'Date',
    'Time',
    'Title',
    'Category',
    'Who Spent',
    'Payment Mode',
    'Amount (INR)',
    'Place',
    'Notes',
  ];

  const rows = tripExpenses.map((e) => [
    e.date,
    e.time,
    e.title,
    catMap.get(e.categoryId) || 'Deleted Category',
    payerMap.get(e.payerId) || 'Removed Person',
    pmMap.get(e.paymentModeId) || 'Other',
    e.amount.toFixed(2),
    e.place || '',
    e.notes || '',
  ]);

  const total = tripExpenses.reduce((s, e) => s + e.amount, 0);
  rows.push(['', '', 'TOTAL', '', '', '', total.toFixed(2), '', '']);

  const csvBody = [headers, ...rows]
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\r\n');

  const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
  const safeName = trip.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'Trip';
  triggerBlobDownload(blob, `${safeName}_Expenses.csv`);
}

export function exportBackupJSON(data: AppData): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const stamp = getNowDateStr();
  triggerBlobDownload(blob, `NSN_Trip_Ledger_Backup_${stamp}.json`);
}

/**
 * Exports a single trip package (trip + its expenses + its journey logs + masters)
 * for Two-Phone Sync (Me <-> Wife) via AirDrop or WhatsApp.
 */
export async function exportSingleTripJSON(trip: Trip, data: AppData): Promise<void> {
  const payload: Partial<AppData> & { exportKind: 'single_trip' } = {
    exportKind: 'single_trip',
    version: 2,
    activeTripId: trip.id,
    trips: [trip],
    expenses: data.expenses.filter((e) => e.tripId === trip.id),
    journeyEntries: data.journeyEntries.filter((j) => j.tripId === trip.id),
    categories: data.categories,
    payers: data.payers,
    paymentModes: data.paymentModes,
    vehicles: data.vehicles,
  };
  const jsonStr = JSON.stringify(payload, null, 2);
  const safeName = trip.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'Trip';
  const filename = `NSN_Trip_${safeName}_${getNowDateStr()}.json`;
  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });

  // Prefer native iOS Share Sheet so user can AirDrop or WhatsApp straight to spouse's iPhone
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: 'application/json' });
      const canShare =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
      if (canShare) {
        await navigator.share({
          title: `NSN Trip Sync · ${trip.name}`,
          text: `Trip sync file for ${trip.name}. Import via Masters -> Merge Trip / Backup (JSON).`,
          files: [file],
        });
        return;
      }
    } catch {
      // User cancelled share or unsupported — fall back to file download
    }
  }

  triggerBlobDownload(blob, filename);
}

export function parseBackupJSON(text: string): AppData {
  const parsed = JSON.parse(text) as Partial<AppData>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup file format.');
  }
  if (!Array.isArray(parsed.trips) || !Array.isArray(parsed.expenses)) {
    throw new Error('Backup file is missing trips or expenses arrays.');
  }
  return normalizeAppData(parsed);
}

/**
 * Two-Phone Non-Destructive Merge:
 * Merges incoming trips, expenses, journey logs, and masters into currentData
 * without overwriting or deleting existing records. Deduplicates by ID and signature.
 */
export function mergeTripOrBackupJSON(
  current: AppData,
  text: string
): { mergedData: AppData; summary: string } {
  const incoming = parseBackupJSON(text);

  const mergeById = <T extends { id: string }>(base: T[], add: T[]): { list: T[]; added: number } => {
    const seen = new Set(base.map((i) => i.id));
    const next = [...base];
    let added = 0;
    for (const item of add) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        next.push(item);
        added += 1;
      }
    }
    return { list: next, added };
  };

  // Trips: also match by exact name + startDate so two phones creating the same trip merge cleanly
  const tripIdRemap = new Map<string, string>();
  const mergedTrips = [...current.trips];
  let tripsAdded = 0;
  for (const incTrip of incoming.trips) {
    const byId = current.trips.find((t) => t.id === incTrip.id);
    if (byId) {
      tripIdRemap.set(incTrip.id, byId.id);
      continue;
    }
    const byNameDate = current.trips.find(
      (t) =>
        t.name.trim().toLowerCase() === incTrip.name.trim().toLowerCase() &&
        t.startDate === incTrip.startDate
    );
    if (byNameDate) {
      tripIdRemap.set(incTrip.id, byNameDate.id);
      continue;
    }
    mergedTrips.push(incTrip);
    tripIdRemap.set(incTrip.id, incTrip.id);
    tripsAdded += 1;
  }

  // Expenses: dedupe by ID or (tripId + date + time + amount + title)
  const expIdSet = new Set(current.expenses.map((e) => e.id));
  const expSigSet = new Set(
    current.expenses.map(
      (e) => `${e.tripId}|${e.date}|${e.time}|${e.amount.toFixed(2)}|${e.title.trim().toLowerCase()}`
    )
  );
  const mergedExpenses = [...current.expenses];
  let expensesAdded = 0;
  for (const incExp of incoming.expenses) {
    const mappedTripId = tripIdRemap.get(incExp.tripId) || incExp.tripId;
    const remapped: Expense = { ...incExp, tripId: mappedTripId };
    const sig = `${remapped.tripId}|${remapped.date}|${remapped.time}|${remapped.amount.toFixed(
      2
    )}|${remapped.title.trim().toLowerCase()}`;
    if (!expIdSet.has(remapped.id) && !expSigSet.has(sig)) {
      expIdSet.add(remapped.id);
      expSigSet.add(sig);
      mergedExpenses.push(remapped);
      expensesAdded += 1;
    }
  }

  // Journey Entries: dedupe by ID or (tripId + date + time + odometerKm)
  const jIdSet = new Set(current.journeyEntries.map((j) => j.id));
  const jSigSet = new Set(
    current.journeyEntries.map(
      (j) => `${j.tripId}|${j.date}|${j.time}|${j.odometerKm ?? ''}|${j.label.trim().toLowerCase()}`
    )
  );
  const mergedJourney = [...current.journeyEntries];
  let journeyAdded = 0;
  for (const incJ of incoming.journeyEntries) {
    const mappedTripId = tripIdRemap.get(incJ.tripId) || incJ.tripId;
    const remapped: JourneyEntry = { ...incJ, tripId: mappedTripId };
    const sig = `${remapped.tripId}|${remapped.date}|${remapped.time}|${
      remapped.odometerKm ?? ''
    }|${remapped.label.trim().toLowerCase()}`;
    if (!jIdSet.has(remapped.id) && !jSigSet.has(sig)) {
      jIdSet.add(remapped.id);
      jSigSet.add(sig);
      mergedJourney.push(remapped);
      journeyAdded += 1;
    }
  }

  const cats = mergeById(current.categories, incoming.categories);
  const payers = mergeById(current.payers, incoming.payers);
  const modes = mergeById(current.paymentModes, incoming.paymentModes);
  const vehs = mergeById(current.vehicles, incoming.vehicles);

  const mergedData: AppData = {
    ...current,
    activeTripId: current.activeTripId || mergedTrips[0]?.id || null,
    trips: mergedTrips,
    expenses: mergedExpenses,
    journeyEntries: mergedJourney,
    categories: cats.list,
    payers: payers.list,
    paymentModes: modes.list,
    vehicles: vehs.list,
  };

  const summary = `Merged: +${tripsAdded} trips, +${expensesAdded} expenses, +${journeyAdded} journey logs`;
  return { mergedData, summary };
}

/**
 * Safely clears only Service Worker caches and reloads the latest GitHub deployment.
 * NEVER touches localStorage so all trip data (and other apps on github.io) stay 100% intact.
 */
export async function refreshAppCacheSafely(): Promise<void> {
  if ('serviceWorker' in navigator) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.unregister()));
  }
  if ('caches' in window) {
    const keys = await window.caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.includes('nsn-trip-ledger') || k.includes('tripleger'))
        .map((k) => window.caches.delete(k))
    );
  }
  window.location.reload();
}

export function makeDefaultHomePlace(place: SavedPlace): SavedPlace {
  return { ...place, updatedAt: new Date().toISOString() };
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
