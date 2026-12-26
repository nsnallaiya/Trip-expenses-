import { getNowDateStr } from './engine';
import type {
  ComputedJourneyLeg,
  DrivingCondition,
  Expense,
  JourneyAnalytics,
  JourneyEntry,
  JourneyGpsPoint,
  Trip,
} from './types';

export const DRIVING_CONDITION_META: Record<
  DrivingCondition,
  { label: string; emoji: string }
> = {
  highway: { label: 'Highway', emoji: '🛣️' },
  city: { label: 'City', emoji: '🏙️' },
  ghat: { label: 'Hill / Ghat', emoji: '⛰️' },
  mixed: { label: 'Mixed', emoji: '🔀' },
};

export function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function l100ToKmpl(l100: number): number {
  if (!Number.isFinite(l100) || l100 <= 0) return 0;
  return round2(100 / l100);
}

export function kmplToL100(kmpl: number): number {
  if (!Number.isFinite(kmpl) || kmpl <= 0) return 0;
  return round2(100 / kmpl);
}

/**
 * Calculates fuel running cost per km (INR/km) from L/100km and petrol price per litre.
 * Example: 9 L/100km at ₹102.50/L -> (9 / 100) * 102.50 = ₹9.23/km.
 */
export function calcFuelCostPerKm(
  consumptionL100: number | undefined | null,
  fuelPricePerLitre: number | undefined | null
): number | null {
  if (
    consumptionL100 === undefined ||
    consumptionL100 === null ||
    fuelPricePerLitre === undefined ||
    fuelPricePerLitre === null
  ) {
    return null;
  }
  if (!Number.isFinite(consumptionL100) || consumptionL100 <= 0) return null;
  if (!Number.isFinite(fuelPricePerLitre) || fuelPricePerLitre <= 0) return null;
  return round2((consumptionL100 / 100) * fuelPricePerLitre);
}

export function formatDuration(totalMin?: number | null): string {
  if (totalMin === undefined || totalMin === null || !Number.isFinite(totalMin) || totalMin <= 0) {
    return '—';
  }
  const rounded = Math.round(totalMin);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function parseDateTimeMs(dateStr: string, timeStr: string): number | null {
  if (!dateStr) return null;
  const safeTime = timeStr && timeStr.includes(':') ? timeStr : '00:00';
  const dt = new Date(`${dateStr}T${safeTime}:00`);
  const ms = dt.getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function diffMinutes(
  dateA: string,
  timeA: string,
  dateB: string,
  timeB: string
): number {
  const msA = parseDateTimeMs(dateA, timeA);
  const msB = parseDateTimeMs(dateB, timeB);
  if (msA === null || msB === null) return 0;
  const delta = Math.round((msB - msA) / 60000);
  return delta > 0 ? delta : 0;
}

/**
 * Pure offline Haversine great-circle distance in kilometres (zero API key).
 */
export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371.0088;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return round2(R * c);
}

/**
 * Computes road distance between two GPS coordinates using free OpenStreetMap OSRM
 * (no API key required). Falls back gracefully to offline Haversine distance.
 */
export async function calculateGpsLegDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): Promise<{ distanceKm: number; durationMin?: number; mode: 'road' | 'direct' }> {
  const directKm = haversineKm(lat1, lon1, lat2, lon2);
  if (directKm < 0.05) {
    return { distanceKm: 0, mode: 'direct' };
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    const url = `https://router.project-osrm.org/route/v1/driving/${lon1},${lat1};${lon2},${lat2}?overview=false`;
    const resp = await fetch(url, { signal: controller.signal });
    window.clearTimeout(timer);

    if (resp.ok) {
      const json = (await resp.json()) as {
        code?: string;
        routes?: Array<{ distance?: number; duration?: number }>;
      };
      const route = json.routes?.[0];
      if (json.code === 'Ok' && route && typeof route.distance === 'number') {
        return {
          distanceKm: round1(route.distance / 1000),
          durationMin:
            typeof route.duration === 'number' ? Math.round(route.duration / 60) : undefined,
          mode: 'road',
        };
      }
    }
  } catch {
    // Offline or timeout — return pure Haversine distance
  }

  return { distanceKm: round1(directKm), mode: 'direct' };
}

/**
 * Captures current device GPS coordinates + optional reverse-geocoded place name (no API key).
 */
export async function captureCurrentGpsCheckpoint(): Promise<{
  lat: number;
  lon: number;
  accuracyM: number;
  place?: string;
}> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    throw new Error('GPS location is not supported in this browser.');
  }

  const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 15000,
    });
  });

  const lat = Number(pos.coords.latitude.toFixed(6));
  const lon = Number(pos.coords.longitude.toFixed(6));
  const accuracyM = Math.round(pos.coords.accuracy || 0);
  let place: string | undefined;

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4500);
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lon)}&zoom=14&addressdetails=1`;
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    window.clearTimeout(timer);

    if (resp.ok) {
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
        if (candidate && !parts.includes(candidate)) parts.push(candidate);
      }
      if (parts.length > 0) {
        place = parts.join(', ');
      } else if (data.display_name) {
        place = data.display_name.split(',').slice(0, 2).join(', ').trim() || undefined;
      }
    }
  } catch {
    // Offline — keep coordinates without place name
  }

  return { lat, lon, accuracyM, place };
}

/**
 * Computes incremental leg-by-leg & cumulative journey analytics:
 * - Odometer distance between checkpoints & total distance
 * - Elapsed time, break time, driving time, and average speed between places
 * - Cumulative fuel consumption (L/100km) -> km/L conversion
 * - Petrol price (₹/L) carry-forward & live Running Cost/km
 * - Segment implied fuel & mileage between stops
 * - GPS road/direct distance & Odometer vs GPS variance
 * - Cross-check with actual Expenses tab fuel & total trip cost/km
 */
export function computeJourneyAnalytics(
  trip: Trip,
  allJourneyEntries: JourneyEntry[],
  allExpenses: Expense[]
): JourneyAnalytics {
  const entries = allJourneyEntries
    .filter((j) => j.tripId === trip.id)
    .sort((a, b) =>
      `${a.date} ${a.time} ${a.createdAt}`.localeCompare(`${b.date} ${b.time} ${b.createdAt}`)
    );

  const tripExpenses = allExpenses.filter((e) => e.tripId === trip.id);
  const totalTripSpent = tripExpenses.reduce((s, e) => s + e.amount, 0);
  const fuelExpenseTotal = tripExpenses
    .filter((e) => e.categoryId === 'cat_fuel')
    .reduce((s, e) => s + e.amount, 0);

  const legs: ComputedJourneyLeg[] = [];
  const gpsPoints: JourneyGpsPoint[] = [];

  let startOdo: number | null =
    typeof trip.startOdometer === 'number' && trip.startOdometer > 0 ? trip.startOdometer : null;
  let lastOdo: number | null = null;
  let lastEntry: JourneyEntry | null = null;
  let firstEntry: JourneyEntry | null = null;

  let runningCumDist = 0;
  let runningCumElapsedMin = 0;
  let runningCumBreakMin = 0;
  let runningCumDrivingMin = 0;
  let gpsTotalKm = 0;

  let carriedFuelPrice: number | null = null;
  let latestL100: number | null = null;
  let latestKmpl: number | null = null;
  let prevCumFuelLitres = 0;
  let totalRefuelLitres = 0;

  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i];
    if (i === 0) {
      firstEntry = e;
    }

    if (typeof e.odometerKm === 'number' && e.odometerKm > 0) {
      if (startOdo === null) {
        startOdo = e.odometerKm;
      }
    }

    if (typeof e.fuelPricePerLitre === 'number' && e.fuelPricePerLitre > 0) {
      carriedFuelPrice = round2(e.fuelPricePerLitre);
    }

    if (typeof e.refuelLitres === 'number' && e.refuelLitres > 0) {
      totalRefuelLitres += e.refuelLitres;
    }

    // GPS leg distance & points
    let legGpsKm: number | undefined;
    let legGpsMode = e.gpsDistanceMode;
    if (typeof e.lat === 'number' && typeof e.lon === 'number') {
      if (gpsPoints.length > 0) {
        const prevPt = gpsPoints[gpsPoints.length - 1];
        legGpsKm =
          typeof e.gpsDistanceKm === 'number' && e.gpsDistanceKm >= 0
            ? round1(e.gpsDistanceKm)
            : round1(haversineKm(prevPt.lat, prevPt.lon, e.lat, e.lon));
        if (!legGpsMode) legGpsMode = 'direct';
        gpsTotalKm += legGpsKm;
      }
      gpsPoints.push({
        id: e.id,
        label: e.label,
        place: e.place,
        lat: e.lat,
        lon: e.lon,
        date: e.date,
        time: e.time,
        legKm: legGpsKm,
        legMode: legGpsMode,
      });
    }

    // Leg Distance (Odometer first -> manual distance -> GPS distance)
    let legDistanceKm = 0;
    let legDistanceSource: ComputedJourneyLeg['legDistanceSource'] = i === 0 ? 'start' : 'manual';
    let hasOdoWarning = false;

    if (typeof e.odometerKm === 'number' && e.odometerKm > 0) {
      if (lastOdo !== null) {
        const delta = round1(e.odometerKm - lastOdo);
        if (delta < 0) {
          hasOdoWarning = true;
          legDistanceKm = 0;
        } else {
          legDistanceKm = delta;
          legDistanceSource = 'odometer';
        }
      } else if (i === 0 && typeof trip.startOdometer === 'number' && e.odometerKm > trip.startOdometer) {
        legDistanceKm = round1(e.odometerKm - trip.startOdometer);
        legDistanceSource = 'odometer';
      } else {
        legDistanceSource = 'start';
      }
      lastOdo = e.odometerKm;
    } else if (typeof e.distanceKm === 'number' && e.distanceKm > 0) {
      legDistanceKm = round1(e.distanceKm);
      legDistanceSource = 'manual';
    } else if (typeof legGpsKm === 'number' && legGpsKm > 0) {
      legDistanceKm = legGpsKm;
      legDistanceSource = 'gps';
    }

    // Cumulative Distance
    if (
      typeof e.odometerKm === 'number' &&
      e.odometerKm > 0 &&
      startOdo !== null &&
      e.odometerKm >= startOdo
    ) {
      runningCumDist = round1(e.odometerKm - startOdo);
    } else {
      runningCumDist = round1(runningCumDist + legDistanceKm);
    }

    const odoGpsDiffKm =
      legDistanceSource === 'odometer' && legDistanceKm > 0 && typeof legGpsKm === 'number' && legGpsKm > 0
        ? round1(legDistanceKm - legGpsKm)
        : undefined;

    // Leg Elapsed, Break & Driving Time
    let legElapsedMin = 0;
    if (lastEntry) {
      legElapsedMin = diffMinutes(lastEntry.date, lastEntry.time, e.date, e.time);
    }
    if (legElapsedMin === 0 && typeof e.durationMin === 'number' && e.durationMin > 0) {
      legElapsedMin = Math.round(e.durationMin);
    }

    const legBreakMin =
      typeof e.breakMin === 'number' && e.breakMin > 0 ? Math.round(e.breakMin) : 0;
    const legDrivingMin =
      legElapsedMin > 0
        ? Math.max(1, legElapsedMin - Math.min(legBreakMin, Math.max(0, legElapsedMin - 1)))
        : 0;

    runningCumElapsedMin += legElapsedMin;
    runningCumBreakMin += legBreakMin;
    runningCumDrivingMin += legDrivingMin;

    // Also cross-check overall elapsed from firstEntry timestamp when continuous
    if (firstEntry && i > 0) {
      const spanMin = diffMinutes(firstEntry.date, firstEntry.time, e.date, e.time);
      if (spanMin > runningCumElapsedMin) {
        runningCumElapsedMin = spanMin;
      }
    }

    // Speeds
    const legAvgSpeedKmh =
      legDistanceKm > 0 && legDrivingMin > 0
        ? round1(legDistanceKm / (legDrivingMin / 60))
        : typeof e.avgSpeedKmh === 'number' && e.avgSpeedKmh > 0
        ? round1(e.avgSpeedKmh)
        : null;

    const cumulativeAvgSpeedKmh =
      runningCumDist > 0 && runningCumDrivingMin > 0
        ? round1(runningCumDist / (runningCumDrivingMin / 60))
        : null;

    // Consumption (L/100km up to now) & km/L conversion
    let effectiveL100: number | null = null;
    let effectiveKmpl: number | null = null;
    if (typeof e.consumptionL100 === 'number' && e.consumptionL100 > 0) {
      effectiveL100 = round2(e.consumptionL100);
      effectiveKmpl = l100ToKmpl(effectiveL100);
    } else if (typeof e.mileageKmpl === 'number' && e.mileageKmpl > 0) {
      effectiveKmpl = round2(e.mileageKmpl);
      effectiveL100 = kmplToL100(effectiveKmpl);
    }

    if (effectiveL100 !== null && effectiveKmpl !== null) {
      latestL100 = effectiveL100;
      latestKmpl = effectiveKmpl;
    }

    const runningFuelCostPerKm = calcFuelCostPerKm(effectiveL100, carriedFuelPrice);

    // Cumulative Fuel Burned up to this checkpoint
    const cumulativeFuelLitres =
      effectiveL100 !== null && runningCumDist > 0
        ? round2((runningCumDist * effectiveL100) / 100)
        : null;

    const cumulativeFuelCostInr =
      cumulativeFuelLitres !== null && carriedFuelPrice !== null
        ? round2(cumulativeFuelLitres * carriedFuelPrice)
        : null;

    // Segment / Leg implied fuel & cost between previous stop and this stop
    let legImpliedFuelLitres: number | null = null;
    let legImpliedKmpl: number | null = null;
    let legFuelCostInr: number | null = null;
    let legFuelCostPerKm: number | null = null;

    if (legDistanceKm > 0 && effectiveL100 !== null) {
      if (cumulativeFuelLitres !== null) {
        const deltaFuel = round2(cumulativeFuelLitres - prevCumFuelLitres);
        if (deltaFuel > 0.05) {
          legImpliedFuelLitres = deltaFuel;
          legImpliedKmpl = round2(legDistanceKm / deltaFuel);
          if (carriedFuelPrice !== null) {
            legFuelCostInr = round2(deltaFuel * carriedFuelPrice);
            legFuelCostPerKm = round2(legFuelCostInr / legDistanceKm);
          }
        } else {
          // Fallback to current cumulative rate if averaging lag causes tiny/zero delta
          const estFuel = round2((legDistanceKm * effectiveL100) / 100);
          legImpliedFuelLitres = estFuel;
          legImpliedKmpl = effectiveKmpl;
          if (carriedFuelPrice !== null) {
            legFuelCostInr = round2(estFuel * carriedFuelPrice);
            legFuelCostPerKm = runningFuelCostPerKm;
          }
        }
        prevCumFuelLitres = cumulativeFuelLitres;
      }
    }

    legs.push({
      entry: e,
      index: i,
      prevLabel: lastEntry?.label,
      legDistanceKm,
      legDistanceSource,
      legGpsKm,
      odoGpsDiffKm,
      hasOdoWarning,
      cumulativeDistanceKm: runningCumDist,
      legElapsedMin,
      legBreakMin,
      legDrivingMin,
      cumulativeElapsedMin: runningCumElapsedMin,
      cumulativeDrivingMin: runningCumDrivingMin,
      legAvgSpeedKmh,
      cumulativeAvgSpeedKmh,
      effectiveL100,
      effectiveKmpl,
      effectiveFuelPrice: carriedFuelPrice,
      runningFuelCostPerKm,
      cumulativeFuelLitres,
      cumulativeFuelCostInr,
      legImpliedFuelLitres,
      legImpliedKmpl,
      legFuelCostInr,
      legFuelCostPerKm,
    });

    lastEntry = e;
  }

  gpsTotalKm = round1(gpsTotalKm);

  // Determine headline total distance
  let totalDistanceKm = runningCumDist;
  let distanceSourceLabel = 'No readings yet';
  if (startOdo !== null && lastOdo !== null && lastOdo > startOdo) {
    totalDistanceKm = round1(lastOdo - startOdo);
    distanceSourceLabel = 'Odometer readings';
  } else if (runningCumDist > 0) {
    distanceSourceLabel = 'Logged legs';
  } else if (gpsTotalKm > 0) {
    totalDistanceKm = gpsTotalKm;
    distanceSourceLabel = 'GPS coordinates';
  } else if (
    typeof trip.startOdometer === 'number' &&
    typeof trip.endOdometer === 'number' &&
    trip.endOdometer > trip.startOdometer
  ) {
    totalDistanceKm = round1(trip.endOdometer - trip.startOdometer);
    distanceSourceLabel = 'Trip odometer';
  }

  const overallAvgSpeedKmh =
    totalDistanceKm > 0 && runningCumDrivingMin > 0
      ? round1(totalDistanceKm / (runningCumDrivingMin / 60))
      : null;

  const runningFuelCostPerKm = calcFuelCostPerKm(latestL100, carriedFuelPrice);

  const estimatedFuelLitres =
    totalDistanceKm > 0 && latestL100 !== null
      ? round2((totalDistanceKm * latestL100) / 100)
      : null;

  const estimatedFuelCostInr =
    estimatedFuelLitres !== null && carriedFuelPrice !== null
      ? round2(estimatedFuelLitres * carriedFuelPrice)
      : null;

  const actualFuelCostPerKm =
    totalDistanceKm > 0 && fuelExpenseTotal > 0
      ? round2(fuelExpenseTotal / totalDistanceKm)
      : null;

  const tripCostPerKm =
    totalDistanceKm > 0 && totalTripSpent > 0
      ? round2(totalTripSpent / totalDistanceKm)
      : null;

  const pumpMileageKmpl =
    totalDistanceKm > 0 && totalRefuelLitres > 0
      ? round2(totalDistanceKm / totalRefuelLitres)
      : null;

  return {
    entryCount: entries.length,
    startOdometerKm: startOdo,
    latestOdometerKm: lastOdo,
    totalDistanceKm,
    distanceSourceLabel,
    gpsTotalKm,
    totalElapsedMin: runningCumElapsedMin,
    totalBreakMin: runningCumBreakMin,
    totalDrivingMin: runningCumDrivingMin,
    overallAvgSpeedKmh,
    currentL100: latestL100,
    currentKmpl: latestKmpl,
    latestFuelPrice: carriedFuelPrice,
    runningFuelCostPerKm,
    estimatedFuelLitres,
    estimatedFuelCostInr,
    fuelExpenseTotal,
    actualFuelCostPerKm,
    tripCostPerKm,
    totalRefuelLitres: round2(totalRefuelLitres),
    pumpMileageKmpl,
    legs,
    gpsPoints,
  };
}

function escapeCsv(val: string | number | undefined | null): string {
  const s = val === undefined || val === null ? '' : String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportJourneyToCSV(trip: Trip, analytics: JourneyAnalytics): void {
  const headers = [
    'Stop #',
    'Date',
    'Time',
    'Place / Checkpoint',
    'Odometer (km)',
    'Leg Distance (km)',
    'Cumulative Distance (km)',
    'GPS Leg (km)',
    'Elapsed Time (min)',
    'Break Time (min)',
    'Driving Time (min)',
    'Leg Avg Speed (km/h)',
    'Fuel Consumption Up To Now (L/100km)',
    'Converted Mileage (km/L)',
    'Petrol Price (INR/L)',
    'Fuel Cost per km (INR/km)',
    'Est. Fuel Used So Far (L)',
    'Est. Fuel Cost So Far (INR)',
    'Condition',
    'Refuel Litres',
    'Latitude',
    'Longitude',
    'Notes',
  ];

  const rows = analytics.legs.map((leg) => [
    leg.index + 1,
    leg.entry.date,
    leg.entry.time,
    leg.entry.place || leg.entry.label,
    leg.entry.odometerKm ?? '',
    leg.legDistanceKm || '',
    leg.cumulativeDistanceKm,
    leg.legGpsKm ?? '',
    leg.legElapsedMin || '',
    leg.legBreakMin || '',
    leg.legDrivingMin || '',
    leg.legAvgSpeedKmh ?? '',
    leg.effectiveL100 ?? '',
    leg.effectiveKmpl ?? '',
    leg.effectiveFuelPrice ?? '',
    leg.runningFuelCostPerKm ?? '',
    leg.cumulativeFuelLitres ?? '',
    leg.cumulativeFuelCostInr ?? '',
    leg.entry.drivingCondition || '',
    leg.entry.refuelLitres ?? '',
    leg.entry.lat ?? '',
    leg.entry.lon ?? '',
    leg.entry.notes || '',
  ]);

  const csvBody = [headers, ...rows]
    .map((r) => r.map(escapeCsv).join(','))
    .join('\r\n');

  const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
  const safeName = trip.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 36) || 'Trip';
  triggerDownload(blob, `${safeName}_Journey_${getNowDateStr()}.csv`);
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Exports recorded GPS checkpoints as a standard GPX 1.1 file (openable in Apple Maps, Google Earth, QGIS).
 */
export function exportJourneyToGPX(trip: Trip, analytics: JourneyAnalytics): void {
  if (analytics.gpsPoints.length === 0) return;

  const wpts = analytics.gpsPoints
    .map(
      (pt) =>
        `  <wpt lat="${pt.lat}" lon="${pt.lon}">\n    <name>${escapeXml(
          pt.place || pt.label
        )}</name>\n    <time>${pt.date}T${pt.time || '00:00'}:00</time>\n  </wpt>`
    )
    .join('\n');

  const trkpts = analytics.gpsPoints
    .map(
      (pt) =>
        `      <trkpt lat="${pt.lat}" lon="${pt.lon}"><time>${pt.date}T${
          pt.time || '00:00'
        }:00</time></trkpt>`
    )
    .join('\n');

  const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="NSN Trip Ledger" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeXml(trip.name)}</name>
  </metadata>
${wpts}
  <trk>
    <name>${escapeXml(trip.name)}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>
`;

  const blob = new Blob([gpx], { type: 'application/gpx+xml;charset=utf-8;' });
  const safeName = trip.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 36) || 'Trip';
  triggerDownload(blob, `${safeName}_Route_${getNowDateStr()}.gpx`);
}
