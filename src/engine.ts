import {
  createEmptyAppData,
  DEFAULT_CATEGORIES,
  DEFAULT_PAYERS,
  DEFAULT_PAYMENT_MODES,
  DEFAULT_SETTINGS,
} from './defaults';
import type {
  AppData,
  CategoryBreakdown,
  CategoryItem,
  DayBreakdown,
  Expense,
  PayerBreakdown,
  PayerItem,
  PaymentModeBreakdown,
  PaymentModeItem,
  SettlementTransfer,
  Trip,
  TripAnalytics,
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

  let activeTripId = raw.activeTripId ?? null;
  if (activeTripId && !trips.some((t) => t.id === activeTripId)) {
    activeTripId = trips.length > 0 ? trips[0].id : null;
  } else if (!activeTripId && trips.length > 0) {
    activeTripId = trips[0].id;
  }

  return {
    version: 1,
    activeTripId,
    trips,
    expenses,
    journeyEntries,
    categories,
    payers,
    paymentModes,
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

  // Distinct days with expenses, or calendar duration if start/end present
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

  // Category Breakdown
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

  // Payer Breakdown (always include active payers + any historical payer used in trip)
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

  // Greedy settlement calculation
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

  // Payment Mode Breakdown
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

  // Day-by-Day Breakdown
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

  // Recent Places (unique, most recent first)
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

  // UTF-8 BOM ensures Excel & Apple Numbers display Indian Rupee & Unicode cleanly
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
