import { getNowDateStr } from './engine';
import type {
  Expense,
  JourneyAnalytics,
  JourneyEntry,
  JourneyGpsPoint,
  Trip,
} from './types';

export type CropPreset = 'full' | 'left_speedo' | 'center';

export interface ParsedDashboardMetrics {
  isCumulative: boolean;
  distanceKm?: number;
  durationMin?: number;
  avgSpeedKmh?: number;
  consumptionL100?: number;
  mileageKmpl?: number;
  fuelUsedLitres?: number;
  ambientTempC?: number;
  odometerKm?: number;
}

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

export function formatDuration(totalMin?: number): string {
  if (totalMin === undefined || !Number.isFinite(totalMin) || totalMin <= 0) return '—';
  const rounded = Math.round(totalMin);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function formatDurationInput(totalMin?: number): string {
  if (totalMin === undefined || !Number.isFinite(totalMin) || totalMin <= 0) return '';
  const rounded = Math.round(totalMin);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

export function parseDurationInput(raw: string): number | undefined {
  const s = raw.trim();
  if (!s) return undefined;
  const colon = s.match(/^(\d{1,3})\s*[:.]\s*(\d{1,2})$/);
  if (colon) {
    const h = parseInt(colon[1], 10);
    const m = parseInt(colon[2], 10);
    if (Number.isFinite(h) && Number.isFinite(m) && m < 60) {
      return h * 60 + m;
    }
  }
  const hm = s.match(/^(\d{1,3})\s*h(?:\s*(\d{1,2})\s*m?)?$/i);
  if (hm) {
    const h = parseInt(hm[1], 10);
    const m = hm[2] ? parseInt(hm[2], 10) : 0;
    return h * 60 + m;
  }
  const onlyNum = parseFloat(s);
  if (Number.isFinite(onlyNum) && onlyNum > 0) {
    return Math.round(onlyNum);
  }
  return undefined;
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
 * Preprocesses a dashboard/cluster photo strictly in memory (never saved).
 * Crops to selected preset, converts to grayscale, stretches contrast, and optionally
 * inverts dark-background white-text LCD clusters into black-on-white for high OCR accuracy.
 */
export async function preprocessDashboardPhoto(
  file: File,
  options: { cropPreset: CropPreset; invertDarkScreen: boolean }
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode photo. Try JPG/PNG or iPhone camera.'));
      el.src = objectUrl;
    });

    const sw = img.naturalWidth || img.width;
    const sh = img.naturalHeight || img.height;

    let sx = 0;
    let sy = 0;
    let cw = sw;
    let ch = sh;

    if (options.cropPreset === 'left_speedo') {
      // Ideal for wide steering-wheel shots (e.g., Mercedes W212 speedometer LCD on left-center)
      sx = Math.round(sw * 0.18);
      sy = Math.round(sh * 0.30);
      cw = Math.round(sw * 0.34);
      ch = Math.round(sh * 0.38);
    } else if (options.cropPreset === 'center') {
      // Ideal for centered car MID displays
      sx = Math.round(sw * 0.22);
      sy = Math.round(sh * 0.22);
      cw = Math.round(sw * 0.56);
      ch = Math.round(sh * 0.56);
    }

    const maxDim = 1100;
    const scale = Math.min(1.6, maxDim / Math.max(cw, ch));
    const tw = Math.max(240, Math.round(cw * scale));
    const th = Math.max(160, Math.round(ch * scale));

    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }

    ctx.drawImage(img, sx, sy, cw, ch, 0, 0, tw, th);

    const imgData = ctx.getImageData(0, 0, tw, th);
    const d = imgData.data;

    // Pass 1: find luminance range for adaptive contrast stretching
    let minL = 255;
    let maxL = 0;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (lum < minL) minL = lum;
      if (lum > maxL) maxL = lum;
    }
    const span = Math.max(20, maxL - minL);

    // Pass 2: grayscale + contrast boost + optional dark-LCD inversion
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      let norm = ((lum - minL) / span) * 255;
      // Gently push mid-high contrast so LCD digits pop crisply
      norm = (norm - 128) * 1.45 + 128;
      norm = Math.max(0, Math.min(255, norm));

      if (options.invertDarkScreen) {
        norm = 255 - norm;
      }

      d[i] = norm;
      d[i + 1] = norm;
      d[i + 2] = norm;
      d[i + 3] = 255;
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Runs 100% browser-side OCR using Tesseract.js (WebAssembly, no API key).
 * Lazy-loaded on demand so initial app load remains instant.
 */
export async function runDashboardOcr(
  preprocessedDataUrl: string,
  onProgress?: (pct: number, status: string) => void
): Promise<{ rawText: string; parsed: ParsedDashboardMetrics }> {
  onProgress?.(5, 'Loading on-device OCR engine...');
  const tesseractMod = await import('tesseract.js');
  const worker = await tesseractMod.createWorker('eng', undefined, {
    logger: (msg) => {
      const pct = Math.round((msg.progress || 0) * 100);
      if (msg.status === 'loading tesseract core' || msg.status === 'loading language traineddata') {
        onProgress?.(
          Math.min(55, Math.max(10, Math.round(pct * 0.55))),
          'Downloading English OCR pack (cached once)...'
        );
      } else if (msg.status === 'recognizing text') {
        onProgress?.(55 + Math.round(pct * 0.45), 'Reading dashboard digits...');
      }
    },
  });

  try {
    const result = await worker.recognize(preprocessedDataUrl);
    const rawText = (result.data.text || '').trim();
    const parsed = parseDashboardText(rawText);
    onProgress?.(100, 'Done');
    return { rawText, parsed };
  } finally {
    await worker.terminate();
  }
}

/**
 * Parses trip computer text from OCR or pasted iPhone Live Text.
 * Supports Mercedes ("From start" / "From reset", l/100km), European & Indian MIDs (km/L, kmpl).
 */
export function parseDashboardText(rawText: string): ParsedDashboardMetrics {
  const text = rawText.replace(/\r/g, '\n');
  const lower = text.toLowerCase();

  const isCumulative =
    lower.includes('from reset') ||
    lower.includes('since reset') ||
    lower.includes('trip b');

  // 1. Consumption L/100km (handles common OCR confusions like 7.6 1/100km, 7.6 I/100km, 7.6 /100km)
  let consumptionL100: number | undefined;
  const mL100 = text.match(/(\d{1,2}(?:[.,]\d{1,2})?)\s*[lI1|]?\s*\/\s*100\s*k?m/i);
  if (mL100) {
    const val = parseFloat(mL100[1].replace(',', '.'));
    if (Number.isFinite(val) && val >= 1 && val <= 50) {
      consumptionL100 = round2(val);
    }
  }

  // 2. Mileage km/L or kmpl
  let mileageKmpl: number | undefined;
  const mKmpl = text.match(/(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:km\s*\/\s*[lI1]|kmpl|kpl)/i);
  if (mKmpl) {
    const val = parseFloat(mKmpl[1].replace(',', '.'));
    if (Number.isFinite(val) && val >= 1 && val <= 60) {
      mileageKmpl = round2(val);
    }
  }

  if (consumptionL100 && !mileageKmpl) {
    mileageKmpl = l100ToKmpl(consumptionL100);
  } else if (mileageKmpl && !consumptionL100) {
    consumptionL100 = kmplToL100(mileageKmpl);
  }

  // 3. Average speed km/h
  let avgSpeedKmh: number | undefined;
  const mSpd = text.match(/(\d{1,3}(?:[.,]\d)?)\s*(?:km\s*\/\s*h|kmph|km\/hr|kph)/i);
  if (mSpd) {
    const val = parseFloat(mSpd[1].replace(',', '.'));
    if (Number.isFinite(val) && val >= 1 && val <= 260) {
      avgSpeedKmh = round1(val);
    }
  }

  // 4. Driving duration (0:45 h, 1:25h, 2h 15m, 45 min)
  let durationMin: number | undefined;
  const mHmH = text.match(/(\d{1,2})\s*[:.]\s*(\d{2})\s*h\b/i);
  const mHmPlain = !mHmH ? text.match(/\b(\d{1,2})\s*:\s*(\d{2})\b/) : null;
  const mHm = mHmH || mHmPlain;
  if (mHm) {
    const h = parseInt(mHm[1], 10);
    const m = parseInt(mHm[2], 10);
    if (Number.isFinite(h) && Number.isFinite(m) && m < 60) {
      durationMin = h * 60 + m;
    }
  } else {
    const mHrMin = text.match(/(\d{1,2})\s*h(?:rs?|ours?)?\s*(\d{1,2})?\s*m?/i);
    if (mHrMin) {
      const h = parseInt(mHrMin[1], 10);
      const m = mHrMin[2] ? parseInt(mHrMin[2], 10) : 0;
      durationMin = h * 60 + m;
    } else {
      const mMin = text.match(/(\d{1,4})\s*(?:min|mins)\b/i);
      if (mMin) {
        durationMin = parseInt(mMin[1], 10);
      }
    }
  }

  // 5. Distance km (strip out l/100km, km/h, km/l tokens first)
  const stripped = text
    .replace(/\d+(?:[.,]\d+)?\s*[lI1|]?\s*\/\s*100\s*k?m/gi, ' ')
    .replace(/\d+(?:[.,]\d+)?\s*(?:km\s*\/\s*h|kmph|km\/hr|kph|km\s*\/\s*[lI1]|kmpl|kpl)/gi, ' ');

  let distanceKm: number | undefined;
  let odometerKm: number | undefined;
  const kmRegex = /(\d{1,6}(?:[.,]\d{1,2})?)\s*km\b/gi;
  let match: RegExpExecArray | null = kmRegex.exec(stripped);
  while (match !== null) {
    const val = parseFloat(match[1].replace(',', '.'));
    if (Number.isFinite(val) && val >= 0.1) {
      if (val >= 10000 && !odometerKm) {
        odometerKm = Math.round(val);
      } else if (val < 10000 && distanceKm === undefined) {
        distanceKm = round1(val);
      }
    }
    match = kmRegex.exec(stripped);
  }

  // 6. Ambient temperature (e.g., 30.5°C)
  let ambientTempC: number | undefined;
  const mTemp = text.match(/(-?\d{1,2}(?:[.,]\d)?)\s*[°º]?\s*C\b/);
  if (mTemp) {
    const val = parseFloat(mTemp[1].replace(',', '.'));
    if (Number.isFinite(val) && val >= -15 && val <= 60) {
      ambientTempC = round1(val);
    }
  }

  // Cross-fill avg speed or estimated fuel consumed
  if (distanceKm && durationMin && durationMin > 0 && !avgSpeedKmh) {
    avgSpeedKmh = round1(distanceKm / (durationMin / 60));
  }

  let fuelUsedLitres: number | undefined;
  if (distanceKm && mileageKmpl && mileageKmpl > 0) {
    fuelUsedLitres = round2(distanceKm / mileageKmpl);
  }

  return {
    isCumulative,
    distanceKm,
    durationMin,
    avgSpeedKmh,
    consumptionL100,
    mileageKmpl,
    fuelUsedLitres,
    ambientTempC,
    odometerKm,
  };
}

/**
 * Computes trip-level journey analytics: total distance, GPS road/direct distance,
 * weighted mileage (km/L & L/100km), weighted avg speed, estimated fuel, and Fuel ₹/km.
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

  // Separate individual legs ("From start") vs cumulative ("From reset")
  const legs = entries.filter((e) => !e.isCumulative);
  const cumulative = entries.filter((e) => e.isCumulative);

  const legsDistanceSum = legs.reduce((s, e) => s + (e.distanceKm || 0), 0);
  const maxCumulativeDist = cumulative.reduce(
    (max, e) => Math.max(max, e.distanceKm || 0),
    0
  );

  // Odometer span across entries or trip settings
  const odos: number[] = [];
  if (typeof trip.startOdometer === 'number') odos.push(trip.startOdometer);
  if (typeof trip.endOdometer === 'number') odos.push(trip.endOdometer);
  for (const e of entries) {
    if (typeof e.odometerKm === 'number') odos.push(e.odometerKm);
  }
  const odoSpan = odos.length >= 2 ? Math.max(...odos) - Math.min(...odos) : 0;

  // GPS points & GPS distance sum
  const gpsPoints: JourneyGpsPoint[] = [];
  let gpsTotalKm = 0;
  for (const e of entries) {
    if (typeof e.lat === 'number' && typeof e.lon === 'number') {
      let legKm = e.gpsDistanceKm;
      let legMode = e.gpsDistanceMode;
      if (legKm === undefined && gpsPoints.length > 0) {
        const prev = gpsPoints[gpsPoints.length - 1];
        legKm = round1(haversineKm(prev.lat, prev.lon, e.lat, e.lon));
        legMode = 'direct';
      }
      if (typeof legKm === 'number' && legKm > 0) {
        gpsTotalKm += legKm;
      }
      gpsPoints.push({
        id: e.id,
        label: e.label,
        place: e.place,
        lat: e.lat,
        lon: e.lon,
        date: e.date,
        time: e.time,
        legKm,
        legMode,
      });
    }
  }
  gpsTotalKm = round1(gpsTotalKm);

  // Pick the most accurate total trip distance
  let totalDistanceKm = 0;
  let distanceSourceLabel = 'No distance logged';
  if (legsDistanceSum > 0) {
    totalDistanceKm = round1(legsDistanceSum);
    distanceSourceLabel = 'From journey legs';
  } else if (maxCumulativeDist > 0) {
    totalDistanceKm = round1(maxCumulativeDist);
    distanceSourceLabel = 'From reset reading';
  } else if (gpsTotalKm > 0) {
    totalDistanceKm = gpsTotalKm;
    distanceSourceLabel = 'From GPS coordinates';
  } else if (odoSpan > 0) {
    totalDistanceKm = round1(odoSpan);
    distanceSourceLabel = 'From odometer';
  }

  // Duration & Weighted Speed / Mileage
  const metricSet = legs.length > 0 ? legs : cumulative.slice(-1);
  const totalDurationMin = metricSet.reduce((s, e) => s + (e.durationMin || 0), 0);

  let weightedSpeedNum = 0;
  let weightedSpeedDen = 0;
  let totalFuelLitres = 0;
  let fuelWeightedDist = 0;

  for (const e of metricSet) {
    const dist = e.distanceKm || e.gpsDistanceKm || 0;
    if (e.avgSpeedKmh && e.avgSpeedKmh > 0) {
      const weight = e.durationMin && e.durationMin > 0 ? e.durationMin : Math.max(1, dist);
      weightedSpeedNum += e.avgSpeedKmh * weight;
      weightedSpeedDen += weight;
    }
    const fuel =
      e.fuelUsedLitres && e.fuelUsedLitres > 0
        ? e.fuelUsedLitres
        : dist > 0 && e.mileageKmpl && e.mileageKmpl > 0
        ? dist / e.mileageKmpl
        : 0;
    if (fuel > 0 && dist > 0) {
      totalFuelLitres += fuel;
      fuelWeightedDist += dist;
    }
  }

  let weightedAvgSpeedKmh: number | null = null;
  if (totalDistanceKm > 0 && totalDurationMin > 0 && legsDistanceSum > 0) {
    weightedAvgSpeedKmh = round1(legsDistanceSum / (totalDurationMin / 60));
  } else if (weightedSpeedDen > 0) {
    weightedAvgSpeedKmh = round1(weightedSpeedNum / weightedSpeedDen);
  }

  let weightedMileageKmpl: number | null = null;
  let weightedL100: number | null = null;
  if (fuelWeightedDist > 0 && totalFuelLitres > 0) {
    weightedMileageKmpl = round2(fuelWeightedDist / totalFuelLitres);
    weightedL100 = kmplToL100(weightedMileageKmpl);
  } else {
    const mileageEntries = metricSet.filter((e) => e.mileageKmpl && e.mileageKmpl > 0);
    if (mileageEntries.length > 0) {
      const avg =
        mileageEntries.reduce((s, e) => s + (e.mileageKmpl || 0), 0) / mileageEntries.length;
      weightedMileageKmpl = round2(avg);
      weightedL100 = kmplToL100(weightedMileageKmpl);
    }
  }

  const estimatedFuelLitres =
    totalFuelLitres > 0
      ? round2(totalFuelLitres)
      : totalDistanceKm > 0 && weightedMileageKmpl
      ? round2(totalDistanceKm / weightedMileageKmpl)
      : null;

  const fuelCostPerKm =
    totalDistanceKm > 0 && fuelExpenseTotal > 0
      ? round2(fuelExpenseTotal / totalDistanceKm)
      : null;

  const tripCostPerKm =
    totalDistanceKm > 0 && totalTripSpent > 0
      ? round2(totalTripSpent / totalDistanceKm)
      : null;

  return {
    entryCount: entries.length,
    totalDistanceKm,
    distanceSourceLabel,
    gpsTotalKm,
    totalDurationMin,
    weightedAvgSpeedKmh,
    weightedMileageKmpl,
    weightedL100,
    estimatedFuelLitres,
    fuelExpenseTotal,
    fuelCostPerKm,
    tripCostPerKm,
    gpsPoints,
  };
}

function escapeCsv(val: string | number | undefined): string {
  const s = val === undefined || val === null ? '' : String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportJourneyToCSV(trip: Trip, allJourneyEntries: JourneyEntry[]): void {
  const list = allJourneyEntries
    .filter((j) => j.tripId === trip.id)
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

  const headers = [
    'Date',
    'Time',
    'Label',
    'Source',
    'Mode',
    'Distance (km)',
    'GPS Leg (km)',
    'GPS Mode',
    'Duration (min)',
    'Avg Speed (km/h)',
    'Mileage (km/L)',
    'Consumption (L/100km)',
    'Est. Fuel (L)',
    'Odometer (km)',
    'Temp (C)',
    'Latitude',
    'Longitude',
    'Place',
    'Notes',
  ];

  const rows = list.map((e) => [
    e.date,
    e.time,
    e.label,
    e.source,
    e.isCumulative ? 'Cumulative' : 'Leg',
    e.distanceKm ?? '',
    e.gpsDistanceKm ?? '',
    e.gpsDistanceMode ?? '',
    e.durationMin ?? '',
    e.avgSpeedKmh ?? '',
    e.mileageKmpl ?? '',
    e.consumptionL100 ?? '',
    e.fuelUsedLitres ?? '',
    e.odometerKm ?? '',
    e.ambientTempC ?? '',
    e.lat ?? '',
    e.lon ?? '',
    e.place || '',
    e.notes || '',
  ]);

  const csvBody = [headers, ...rows]
    .map((r) => r.map(escapeCsv).join(','))
    .join('\r\n');

  const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
  const safeName = trip.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 36) || 'Trip';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}_Journey_${getNowDateStr()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
