import { TRIP_PHASE_META } from './defaults';
import { getNowDateStr } from './engine';
import type {
  ClusterCalibration,
  ComputedJourneyLeg,
  DriveHighlights,
  DrivingCondition,
  Expense,
  JourneyAnalytics,
  JourneyEntry,
  JourneyGpsPoint,
  PhaseBucket,
  SavedPlace,
  SpeedBandBucket,
  TankStatus,
  TerrainBucket,
  Trip,
  TripPhase,
  VehicleItem,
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

export interface PlaceSearchResult {
  name: string;
  detail: string;
  lat: number;
  lon: number;
}

export interface RouteEtaMetrics {
  distanceKm: number;
  durationMin: number;
  mode: 'road' | 'direct';
}

export interface SunsetInfo {
  sunsetDate: Date;
  sunsetLabel: string;
  isAfterSunset: (etaDurationMin: number) => boolean;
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

export function formatEtaClock(durationMin?: number | null): string {
  if (durationMin === undefined || durationMin === null || !Number.isFinite(durationMin) || durationMin <= 0) {
    return '—';
  }
  const now = new Date();
  const arrival = new Date(now.getTime() + Math.round(durationMin) * 60000);
  const timeStr = arrival.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  const sameDay =
    arrival.getDate() === now.getDate() &&
    arrival.getMonth() === now.getMonth() &&
    arrival.getFullYear() === now.getFullYear();
  return sameDay ? timeStr : `Next day ${timeStr}`;
}

export function formatElevation(elevM?: number | null): string {
  if (elevM === undefined || elevM === null || !Number.isFinite(elevM)) return '—';
  return `${Math.round(elevM).toLocaleString('en-IN')} m`;
}

export function decodeWmoWeather(code?: number): { label: string; emoji: string } {
  if (code === undefined || !Number.isFinite(code)) return { label: 'Weather', emoji: '🌤️' };
  if (code === 0) return { label: 'Clear Sky', emoji: '☀️' };
  if (code === 1) return { label: 'Mainly Clear', emoji: '🌤️' };
  if (code === 2) return { label: 'Partly Cloudy', emoji: '⛅' };
  if (code === 3) return { label: 'Overcast', emoji: '☁️' };
  if (code === 45 || code === 48) return { label: 'Fog / Mist', emoji: '🌫️' };
  if (code >= 51 && code <= 57) return { label: 'Drizzle', emoji: '🌦️' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: 'Rain', emoji: '🌧️' };
  if (code >= 71 && code <= 77) return { label: 'Snow', emoji: '❄️' };
  if (code >= 95) return { label: 'Thunderstorm', emoji: '⛈️' };
  return { label: 'Fair', emoji: '🌤️' };
}

/**
 * Pure offline astronomical sunset calculator (NOAA solar equation — zero API keys).
 * Returns today's local sunset time at the given destination latitude & longitude.
 */
export function computeLocalSunset(lat: number, lon: number, nowDate = new Date()): SunsetInfo | null {
  const startOfYear = new Date(nowDate.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((nowDate.getTime() - startOfYear.getTime()) / 86400000);

  const deg2rad = Math.PI / 180;
  const rad2deg = 180 / Math.PI;

  // Fractional year in radians (approx noon UTC)
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (12 - 12) / 24);

  // Equation of time (minutes)
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination angle (radians)
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  // Solar zenith angle for official sunset (90.833 deg accounting for atmospheric refraction)
  const latRad = lat * deg2rad;
  const cosHa =
    Math.cos(90.833 * deg2rad) / (Math.cos(latRad) * Math.cos(decl)) -
    Math.tan(latRad) * Math.tan(decl);

  if (cosHa < -1 || cosHa > 1) return null;

  const haDeg = Math.acos(cosHa) * rad2deg;
  // Sunset UTC minutes from midnight
  const sunsetUtcMin = 720 - 4 * (lon - haDeg) - eqTime;

  const sunsetDate = new Date(
    Date.UTC(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate(), 0, 0, 0) +
      Math.round(sunsetUtcMin) * 60000
  );

  const sunsetLabel = sunsetDate.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

  return {
    sunsetDate,
    sunsetLabel,
    isAfterSunset: (etaDurationMin: number) => {
      if (!Number.isFinite(etaDurationMin) || etaDurationMin <= 0) return false;
      const arrival = new Date(nowDate.getTime() + Math.round(etaDurationMin) * 60000);
      return arrival.getTime() > sunsetDate.getTime();
    },
  };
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
 * Fetches terrain elevation (m) + current weather (Temp °C, WMO condition, Wind km/h)
 * in a single free Open-Meteo Forecast API call (zero API key, CORS enabled).
 */
export async function fetchElevationAndWeather(
  lat: number,
  lon: number
): Promise<{
  elevationM?: number;
  weatherTempC?: number;
  weatherCode?: number;
  weatherDesc?: string;
  weatherWindKmh?: number;
}> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4800);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
      lat
    )}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,weather_code,wind_speed_10m`;
    const resp = await fetch(url, { signal: controller.signal });
    window.clearTimeout(timer);

    if (resp.ok) {
      const json = (await resp.json()) as {
        elevation?: number;
        current?: {
          temperature_2m?: number;
          weather_code?: number;
          wind_speed_10m?: number;
        };
      };
      const elevationM =
        typeof json.elevation === 'number' && Number.isFinite(json.elevation)
          ? Math.round(json.elevation)
          : undefined;
      const cur = json.current;
      const weatherTempC =
        cur && typeof cur.temperature_2m === 'number' ? round1(cur.temperature_2m) : undefined;
      const weatherCode =
        cur && typeof cur.weather_code === 'number' ? Math.round(cur.weather_code) : undefined;
      const weatherDesc =
        weatherCode !== undefined ? decodeWmoWeather(weatherCode).label : undefined;
      const weatherWindKmh =
        cur && typeof cur.wind_speed_10m === 'number' ? Math.round(cur.wind_speed_10m) : undefined;

      return { elevationM, weatherTempC, weatherCode, weatherDesc, weatherWindKmh };
    }
  } catch {
    // Offline or timeout
  }
  return {};
}

export async function fetchElevationM(lat: number, lon: number): Promise<number | undefined> {
  const res = await fetchElevationAndWeather(lat, lon);
  return res.elevationM;
}

export async function calculateGpsLegDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): Promise<RouteEtaMetrics> {
  const directKm = haversineKm(lat1, lon1, lat2, lon2);
  if (directKm < 0.05) {
    return { distanceKm: 0, durationMin: 0, mode: 'direct' };
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5500);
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
        const km = round1(route.distance / 1000);
        const durMin =
          typeof route.duration === 'number' && route.duration > 0
            ? Math.max(1, Math.round(route.duration / 60))
            : Math.max(1, Math.round((km / 50) * 60));
        return { distanceKm: km, durationMin: durMin, mode: 'road' };
      }
    }
  } catch {
    // Offline or timeout
  }

  const fallbackKm = round1(directKm);
  return {
    distanceKm: fallbackKm,
    durationMin: Math.max(1, Math.round((fallbackKm / 48) * 60)),
    mode: 'direct',
  };
}

export function parseCoordsFromInput(raw: string): { lat: number; lon: number } | null {
  const s = raw.trim();
  if (!s) return null;

  const urlMatch = s.match(/(?:@|[?&](?:q|ll|destination|center)=)(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/);
  if (urlMatch) {
    const lat = parseFloat(urlMatch[1]);
    const lon = parseFloat(urlMatch[2]);
    if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      return { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) };
    }
  }

  const plainMatch = s.match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (plainMatch) {
    const lat = parseFloat(plainMatch[1]);
    const lon = parseFloat(plainMatch[2]);
    if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      return { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) };
    }
  }

  return null;
}

export async function searchPlacesIndia(query: string): Promise<PlaceSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const directCoords = parseCoordsFromInput(trimmed);
  if (directCoords) {
    return [
      {
        name: `Coordinates (${directCoords.lat.toFixed(4)}, ${directCoords.lon.toFixed(4)})`,
        detail: 'Parsed from coordinates / Google Maps link',
        lat: directCoords.lat,
        lon: directCoords.lon,
      },
    ];
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
    trimmed
  )}&countrycodes=in&limit=5&addressdetails=1`;

  const resp = await fetch(url, {
    signal: controller.signal,
    headers: { Accept: 'application/json' },
  });
  window.clearTimeout(timer);

  if (!resp.ok) {
    throw new Error('Place search unavailable right now. Try entering lat, lon.');
  }

  const items = (await resp.json()) as Array<{
    lat: string;
    lon: string;
    name?: string;
    display_name?: string;
  }>;

  return items
    .map((item) => {
      const lat = Number(parseFloat(item.lat).toFixed(6));
      const lon = Number(parseFloat(item.lon).toFixed(6));
      const full = item.display_name || item.name || trimmed;
      const shortParts = full
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const shortName =
        shortParts.length >= 2 ? `${shortParts[0]}, ${shortParts[1]}` : shortParts[0] || trimmed;
      return {
        name: shortName,
        detail: shortParts.slice(0, 4).join(', '),
        lat,
        lon,
      };
    })
    .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon));
}

/**
 * Captures current GPS coordinates + reverse-geocoded place name + Elevation (m) + Live Weather
 * with zero API keys.
 */
export async function captureCurrentGpsCheckpoint(): Promise<{
  lat: number;
  lon: number;
  accuracyM: number;
  elevationM?: number;
  elevationSource?: 'gps' | 'dem';
  weatherTempC?: number;
  weatherCode?: number;
  weatherDesc?: string;
  weatherWindKmh?: number;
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
  const gpsAltitude =
    typeof pos.coords.altitude === 'number' && Number.isFinite(pos.coords.altitude)
      ? Math.round(pos.coords.altitude)
      : undefined;

  const placePromise = (async (): Promise<string | undefined> => {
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
        if (parts.length > 0) return parts.join(', ');
        if (data.display_name) {
          return data.display_name.split(',').slice(0, 2).join(', ').trim() || undefined;
        }
      }
    } catch {
      // Offline
    }
    return undefined;
  })();

  const [place, env] = await Promise.all([placePromise, fetchElevationAndWeather(lat, lon)]);

  let elevationM: number | undefined;
  let elevationSource: 'gps' | 'dem' | undefined;
  if (env.elevationM !== undefined) {
    elevationM = env.elevationM;
    elevationSource = 'dem';
  } else if (gpsAltitude !== undefined) {
    elevationM = gpsAltitude;
    elevationSource = 'gps';
  }

  return {
    lat,
    lon,
    accuracyM,
    elevationM,
    elevationSource,
    weatherTempC: env.weatherTempC,
    weatherCode: env.weatherCode,
    weatherDesc: env.weatherDesc,
    weatherWindKmh: env.weatherWindKmh,
    place,
  };
}

// ------------------------------------------------------------------
// Zero-API-Key Universal Google Maps URL Builders (official api=1)
// ------------------------------------------------------------------

export function buildGoogleMapsPinUrl(lat: number, lon: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lon}`)}`;
}

export function buildGoogleMapsSearchTextUrl(text: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}`;
}

export function buildGoogleMapsNavUrl(
  destLat: number,
  destLon: number,
  originLat?: number,
  originLon?: number
): string {
  const params = new URLSearchParams({
    api: '1',
    destination: `${destLat},${destLon}`,
    travelmode: 'driving',
    dir_action: 'navigate',
  });
  if (typeof originLat === 'number' && typeof originLon === 'number') {
    params.set('origin', `${originLat},${originLon}`);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function buildGoogleMapsTrafficUrl(lat: number, lon: number): string {
  return `https://www.google.com/maps/@?api=1&map_action=map&center=${encodeURIComponent(
    `${lat},${lon}`
  )}&zoom=14&layer=traffic`;
}

export function buildGoogleMapsNearbyUrl(keyword: string, lat: number, lon: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${keyword} near ${lat},${lon}`
  )}`;
}

export function buildGoogleMapsStreetViewUrl(lat: number, lon: number): string {
  return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${encodeURIComponent(
    `${lat},${lon}`
  )}`;
}

export function buildGoogleMapsMultiStopUrl(points: JourneyGpsPoint[]): string | null {
  if (points.length < 2) return null;
  const origin = points[0];
  const dest = points[points.length - 1];
  const params = new URLSearchParams({
    api: '1',
    origin: `${origin.lat},${origin.lon}`,
    destination: `${dest.lat},${dest.lon}`,
    travelmode: 'driving',
  });
  const middle = points.slice(1, -1).slice(0, 3);
  if (middle.length > 0) {
    params.set('waypoints', middle.map((p) => `${p.lat},${p.lon}`).join('|'));
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/**
 * Full v2.0 Journey Analytics Engine:
 * - Odometer distance, elapsed/break/driving time, moving vs door-to-door speed, drive efficiency %
 * - Continuous driving & rest reminder
 * - Elevation, climb gain, road gradient (% slope)
 * - Virtual Fuel Tank & Distance-to-Empty (DTE)
 * - Fuel + Toll Highway Transit Cost/km
 * - Cluster vs Pump Calibration (% error)
 * - Terrain, Speed Band Sweet-Spot & Trip Phase Breakdown
 * - End-of-Trip Drive Highlights Scorecard
 */
export function computeJourneyAnalytics(
  trip: Trip,
  allJourneyEntries: JourneyEntry[],
  allExpenses: Expense[],
  homeLocation?: SavedPlace,
  vehicles?: VehicleItem[]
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
  const tollExpenseTotal = tripExpenses
    .filter((e) => e.categoryId === 'cat_toll')
    .reduce((s, e) => s + e.amount, 0);

  const linkedVehicle = (vehicles || []).find((v) => v.id === trip.vehicleId);
  const tankCapacityL =
    (typeof trip.tankCapacityL === 'number' && trip.tankCapacityL > 0
      ? trip.tankCapacityL
      : linkedVehicle?.tankCapacityL) || 50;

  const legs: ComputedJourneyLeg[] = [];
  const gpsPoints: JourneyGpsPoint[] = [];

  let startOdo: number | null =
    typeof trip.startOdometer === 'number' && trip.startOdometer > 0 ? trip.startOdometer : null;
  let lastOdo: number | null = null;
  let lastEntry: JourneyEntry | null = null;

  let runningCumDist = 0;
  let runningCumElapsedMin = 0;
  let runningCumBreakMin = 0;
  let runningCumDrivingMin = 0;
  let gpsTotalKm = 0;

  let carriedFuelPrice: number | null = linkedVehicle?.defaultFuelPrice ?? null;
  let latestL100: number | null = null;
  let latestKmpl: number | null = null;
  let prevCumFuelLitres = 0;
  let totalRefuelLitres = 0;

  let prevElevM: number | null = null;
  let latestElevationM: number | null = null;
  let maxElevationM: number | null = null;
  let minElevationM: number | null = null;
  let totalElevationGainM = 0;
  let latestHomeDirectKm: number | null = null;

  // Non-stop stretch accumulators
  let stretchMin = 0;
  let stretchKm = 0;

  // Full tank tracking for Virtual Tank & Pump Calibration
  const fullTankStops: Array<{
    index: number;
    label: string;
    cumKm: number;
    odometerKm?: number;
    refuelLitres?: number;
    clusterL100: number | null;
  }> = [];

  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i];

    if (typeof e.odometerKm === 'number' && e.odometerKm > 0 && startOdo === null) {
      startOdo = e.odometerKm;
    }

    if (typeof e.fuelPricePerLitre === 'number' && e.fuelPricePerLitre > 0) {
      carriedFuelPrice = round2(e.fuelPricePerLitre);
    }

    if (typeof e.refuelLitres === 'number' && e.refuelLitres > 0) {
      totalRefuelLitres += e.refuelLitres;
    }

    const curElevM =
      typeof e.elevationM === 'number' && Number.isFinite(e.elevationM)
        ? Math.round(e.elevationM)
        : null;
    let elevationDeltaM: number | null = null;
    if (curElevM !== null) {
      if (prevElevM !== null) {
        elevationDeltaM = curElevM - prevElevM;
        if (elevationDeltaM > 0) totalElevationGainM += elevationDeltaM;
      }
      prevElevM = curElevM;
      latestElevationM = curElevM;
      maxElevationM = maxElevationM === null ? curElevM : Math.max(maxElevationM, curElevM);
      minElevationM = minElevationM === null ? curElevM : Math.min(minElevationM, curElevM);
    }

    let directHomeKm: number | null = null;
    if (homeLocation && typeof e.lat === 'number' && typeof e.lon === 'number') {
      directHomeKm = round1(haversineKm(homeLocation.lat, homeLocation.lon, e.lat, e.lon));
      latestHomeDirectKm = directHomeKm;
    }

    // GPS leg distance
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
    }

    // Leg Distance (Odometer -> manual -> GPS)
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

    if (typeof e.lat === 'number' && typeof e.lon === 'number') {
      gpsPoints.push({
        id: e.id,
        label: e.label,
        place: e.place,
        lat: e.lat,
        lon: e.lon,
        elevationM: curElevM ?? undefined,
        cumulativeKm: runningCumDist,
        date: e.date,
        time: e.time,
        legKm: legGpsKm,
        legMode: legGpsMode,
      });
    }

    const odoGpsDiffKm =
      legDistanceSource === 'odometer' && legDistanceKm > 0 && typeof legGpsKm === 'number' && legGpsKm > 0
        ? round1(legDistanceKm - legGpsKm)
        : undefined;

    // Road Gradient (% slope)
    const gradientPct =
      elevationDeltaM !== null && legDistanceKm >= 0.5
        ? round1((elevationDeltaM / (legDistanceKm * 1000)) * 100)
        : null;

    // Elapsed, Break & Driving Time
    let legElapsedMin = 0;
    if (lastEntry) {
      // Only compute timestamp elapsed automatically if same day or consecutive (< 14 hours) to avoid overnight sleep distorting speed
      const rawDiff = diffMinutes(lastEntry.date, lastEntry.time, e.date, e.time);
      if (typeof e.durationMin === 'number' && e.durationMin > 0) {
        legElapsedMin = Math.round(e.durationMin);
      } else if (rawDiff > 0 && rawDiff <= 840) {
        legElapsedMin = rawDiff;
      }
    } else if (typeof e.durationMin === 'number' && e.durationMin > 0) {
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

    // Non-stop stretch tracking (resets after a break >= 10m or next day)
    const sameDayAsPrev = lastEntry ? lastEntry.date === e.date : true;
    if (!sameDayAsPrev) {
      stretchMin = legDrivingMin;
      stretchKm = legDistanceKm;
    } else {
      stretchMin += legDrivingMin;
      stretchKm = round1(stretchKm + legDistanceKm);
    }
    const legNonStopMin = stretchMin;
    const legNonStopKm = stretchKm;
    if (legBreakMin >= 10) {
      stretchMin = 0;
      stretchKm = 0;
    }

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

    // Fuel Consumption L/100km -> km/L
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

    const cumulativeFuelLitres =
      effectiveL100 !== null && runningCumDist > 0
        ? round2((runningCumDist * effectiveL100) / 100)
        : null;

    const cumulativeFuelCostInr =
      cumulativeFuelLitres !== null && carriedFuelPrice !== null
        ? round2(cumulativeFuelLitres * carriedFuelPrice)
        : null;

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

    if (e.isFullTank || (i === 0 && e.isRefuelStop)) {
      fullTankStops.push({
        index: i,
        label: e.place || e.label,
        cumKm: runningCumDist,
        odometerKm: e.odometerKm,
        refuelLitres: e.refuelLitres,
        clusterL100: effectiveL100,
      });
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
      elevationM: curElevM,
      elevationDeltaM,
      gradientPct,
      directHomeKm,
      nonStopMin: legNonStopMin,
      nonStopKm: legNonStopKm,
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

  const doorToDoorAvgSpeedKmh =
    totalDistanceKm > 0 && runningCumElapsedMin > 0
      ? round1(totalDistanceKm / (runningCumElapsedMin / 60))
      : null;

  const driveEfficiencyPct =
    runningCumElapsedMin > 0
      ? Math.min(100, Math.round((runningCumDrivingMin / runningCumElapsedMin) * 100))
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

  const highwayTransitCostPerKm =
    totalDistanceKm > 0 && (runningFuelCostPerKm !== null || fuelExpenseTotal > 0 || tollExpenseTotal > 0)
      ? round2(
          (runningFuelCostPerKm ?? actualFuelCostPerKm ?? 0) +
            (tollExpenseTotal > 0 ? tollExpenseTotal / totalDistanceKm : 0)
        )
      : null;

  const tripCostPerKm =
    totalDistanceKm > 0 && totalTripSpent > 0
      ? round2(totalTripSpent / totalDistanceKm)
      : null;

  const pumpMileageKmpl =
    totalDistanceKm > 0 && totalRefuelLitres > 0
      ? round2(totalDistanceKm / totalRefuelLitres)
      : null;

  // Virtual Fuel Tank & Distance-to-Empty (DTE) Gauge
  let tankStatus: TankStatus | null = null;
  if (fullTankStops.length > 0 && latestL100 !== null && latestKmpl !== null) {
    const lastFull = fullTankStops[fullTankStops.length - 1];
    const kmSinceFull = Math.max(0, round1(runningCumDist - lastFull.cumKm));
    const usedL = round2((kmSinceFull * latestL100) / 100);
    const estRemainingL = Math.max(0, round1(tankCapacityL - usedL));
    const pctRemaining = Math.max(0, Math.min(100, Math.round((estRemainingL / tankCapacityL) * 100)));
    const dteKm = Math.round(estRemainingL * latestKmpl);
    const safeReserveL = tankCapacityL * 0.15;
    const safeDteKm = Math.max(0, Math.round((estRemainingL - safeReserveL) * latestKmpl));

    tankStatus = {
      tankCapacityL,
      kmSinceFullTank: kmSinceFull,
      estFuelUsedSinceFullL: usedL,
      estRemainingL,
      pctRemaining,
      dteKm,
      safeDteKm,
      lastFullTankLabel: lastFull.label,
    };
  }

  // Cluster vs Actual Pump Calibration (% error between 2+ full tank stops)
  let calibration: ClusterCalibration | null = null;
  if (fullTankStops.length >= 2) {
    const firstFull = fullTankStops[0];
    const lastFull = fullTankStops[fullTankStops.length - 1];
    const calKm = round1(lastFull.cumKm - firstFull.cumKm);
    const pumpLitres = round2(
      fullTankStops
        .slice(1)
        .reduce((s, st) => s + (st.refuelLitres || 0), 0)
    );
    if (calKm > 10 && pumpLitres > 1) {
      const pumpKmpl = round2(calKm / pumpLitres);
      const clusterKmpl =
        lastFull.clusterL100 !== null ? l100ToKmpl(lastFull.clusterL100) : latestKmpl;
      const errorPct =
        clusterKmpl !== null ? round1(((clusterKmpl - pumpKmpl) / pumpKmpl) * 100) : null;
      calibration = {
        fullTankCount: fullTankStops.length,
        calibratedKm: calKm,
        totalPumpLitres: pumpLitres,
        pumpKmpl,
        clusterKmpl,
        errorPct,
      };
    }
  }

  // Terrain Breakdown (Highway / City / Ghat / Mixed)
  const terrainOrder: DrivingCondition[] = ['highway', 'ghat', 'city', 'mixed'];
  const byTerrain: TerrainBucket[] = [];
  for (const cond of terrainOrder) {
    const matching = legs.filter(
      (l) => l.index > 0 && (l.entry.drivingCondition || 'highway') === cond && l.legDistanceKm > 0
    );
    if (matching.length === 0) continue;
    const dist = round1(matching.reduce((s, l) => s + l.legDistanceKm, 0));
    const fuelSum = matching.reduce((s, l) => s + (l.legImpliedFuelLitres || 0), 0);
    const driveMin = matching.reduce((s, l) => s + l.legDrivingMin, 0);
    const avgKmpl = fuelSum > 0 ? round2(dist / fuelSum) : null;
    const avgCostPerKm =
      avgKmpl && carriedFuelPrice ? round2(carriedFuelPrice / avgKmpl) : null;
    const avgSpeedKmh = driveMin > 0 ? round1(dist / (driveMin / 60)) : null;
    byTerrain.push({
      condition: cond,
      label: DRIVING_CONDITION_META[cond].label,
      emoji: DRIVING_CONDITION_META[cond].emoji,
      legCount: matching.length,
      distanceKm: dist,
      avgKmpl,
      avgCostPerKm,
      avgSpeedKmh,
    });
  }

  // Speed Band Sweet-Spot Breakdown (<40, 40-65, 65-85, 85+ km/h)
  const bandDefs: Array<{ id: string; label: string; min: number; max: number }> = [
    { id: 'b1', label: '< 40 km/h', min: 0, max: 40 },
    { id: 'b2', label: '40 – 65 km/h', min: 40, max: 65 },
    { id: 'b3', label: '65 – 85 km/h', min: 65, max: 85 },
    { id: 'b4', label: '85+ km/h', min: 85, max: 999 },
  ];
  const bySpeedBand: SpeedBandBucket[] = [];
  for (const bd of bandDefs) {
    const matching = legs.filter(
      (l) =>
        l.index > 0 &&
        l.legDistanceKm > 0 &&
        l.legAvgSpeedKmh !== null &&
        l.legAvgSpeedKmh >= bd.min &&
        l.legAvgSpeedKmh < bd.max
    );
    if (matching.length === 0) continue;
    const dist = round1(matching.reduce((s, l) => s + l.legDistanceKm, 0));
    const fuelSum = matching.reduce((s, l) => s + (l.legImpliedFuelLitres || 0), 0);
    const avgKmpl = fuelSum > 0 ? round2(dist / fuelSum) : null;
    const avgCostPerKm =
      avgKmpl && carriedFuelPrice ? round2(carriedFuelPrice / avgKmpl) : null;
    bySpeedBand.push({
      id: bd.id,
      label: bd.label,
      legCount: matching.length,
      distanceKm: dist,
      avgKmpl,
      avgCostPerKm,
    });
  }

  // Trip Phase Breakdown (Outbound / Local / Return)
  const phaseOrder: TripPhase[] = ['outbound', 'local', 'return'];
  const byPhase: PhaseBucket[] = [];
  for (const ph of phaseOrder) {
    const matching = legs.filter(
      (l) => l.index > 0 && (l.entry.phase || 'outbound') === ph && l.legDistanceKm > 0
    );
    if (matching.length === 0) continue;
    const dist = round1(matching.reduce((s, l) => s + l.legDistanceKm, 0));
    const driveMin = matching.reduce((s, l) => s + l.legDrivingMin, 0);
    const fuelSum = matching.reduce((s, l) => s + (l.legImpliedFuelLitres || 0), 0);
    byPhase.push({
      phase: ph,
      label: TRIP_PHASE_META[ph].label,
      emoji: TRIP_PHASE_META[ph].emoji,
      legCount: matching.length,
      distanceKm: dist,
      drivingMin: driveMin,
      avgSpeedKmh: driveMin > 0 ? round1(dist / (driveMin / 60)) : null,
      avgKmpl: fuelSum > 0 ? round2(dist / fuelSum) : null,
    });
  }

  // End-of-Trip Drive Highlights Scorecard
  let bestMileageLeg: DriveHighlights['bestMileageLeg'] = null;
  let fastestLeg: DriveHighlights['fastestLeg'] = null;
  let highestElevStop: DriveHighlights['highestElevStop'] = null;
  let biggestClimbLeg: DriveHighlights['biggestClimbLeg'] = null;
  let longestNonStop: DriveHighlights['longestNonStop'] = null;

  for (const l of legs) {
    const kmplCandidate = l.legImpliedKmpl ?? l.effectiveKmpl;
    if (l.index > 0 && kmplCandidate !== null && (!bestMileageLeg || kmplCandidate > bestMileageLeg.kmpl)) {
      bestMileageLeg = {
        label: l.entry.label,
        kmpl: kmplCandidate,
        costPerKm: l.legFuelCostPerKm ?? l.runningFuelCostPerKm,
      };
    }
    if (
      l.index > 0 &&
      l.legAvgSpeedKmh !== null &&
      l.legDistanceKm >= 5 &&
      (!fastestLeg || l.legAvgSpeedKmh > fastestLeg.speedKmh)
    ) {
      fastestLeg = {
        label: l.entry.label,
        speedKmh: l.legAvgSpeedKmh,
        distanceKm: l.legDistanceKm,
      };
    }
    if (l.elevationM !== null && (!highestElevStop || l.elevationM > highestElevStop.elevationM)) {
      highestElevStop = {
        label: l.entry.place || l.entry.label,
        elevationM: l.elevationM,
      };
    }
    if (
      l.elevationDeltaM !== null &&
      l.elevationDeltaM > 0 &&
      (!biggestClimbLeg || l.elevationDeltaM > biggestClimbLeg.climbM)
    ) {
      biggestClimbLeg = {
        label: l.entry.label,
        climbM: l.elevationDeltaM,
        gradientPct: l.gradientPct,
      };
    }
    if (l.nonStopKm > 0 && (!longestNonStop || l.nonStopKm > longestNonStop.distanceKm)) {
      longestNonStop = {
        label: l.entry.label,
        distanceKm: l.nonStopKm,
        durationMin: l.nonStopMin,
      };
    }
  }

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
    doorToDoorAvgSpeedKmh,
    driveEfficiencyPct,
    continuousDriveMin: stretchMin,
    continuousDriveKm: stretchKm,
    restRecommended: stretchMin >= 120,
    latestElevationM,
    maxElevationM,
    minElevationM,
    totalElevationGainM,
    latestHomeDirectKm,
    currentL100: latestL100,
    currentKmpl: latestKmpl,
    latestFuelPrice: carriedFuelPrice,
    runningFuelCostPerKm,
    estimatedFuelLitres,
    estimatedFuelCostInr,
    fuelExpenseTotal,
    tollExpenseTotal,
    actualFuelCostPerKm,
    highwayTransitCostPerKm,
    tripCostPerKm,
    totalRefuelLitres: round2(totalRefuelLitres),
    pumpMileageKmpl,
    tankStatus,
    calibration,
    highlights: {
      bestMileageLeg,
      fastestLeg,
      highestElevStop,
      biggestClimbLeg,
      longestNonStop,
    },
    byTerrain,
    bySpeedBand,
    byPhase,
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
    'Phase',
    'Place / Checkpoint',
    'Odometer (km)',
    'Leg Distance (km)',
    'Cumulative Distance (km)',
    'GPS Leg (km)',
    'Elevation (m)',
    'Elevation Change (m)',
    'Gradient (%)',
    'Weather',
    'Temp (C)',
    'Wind (km/h)',
    'Direct Dist From Home (km)',
    'Elapsed Time (min)',
    'Break Time (min)',
    'Driving Time (min)',
    'Leg Avg Speed (km/h)',
    'Fuel Consumption Up To Now (L/100km)',
    'Converted Mileage (km/L)',
    'Petrol Price (INR/L)',
    'Fuel Cost per km (INR/km)',
    'Est. Fuel Used So Far (L)',
    'Condition',
    'Full Tank',
    'Refuel Litres',
    'Latitude',
    'Longitude',
    'Notes',
  ];

  const rows = analytics.legs.map((leg) => [
    leg.index + 1,
    leg.entry.date,
    leg.entry.time,
    leg.entry.phase || 'outbound',
    leg.entry.place || leg.entry.label,
    leg.entry.odometerKm ?? '',
    leg.legDistanceKm || '',
    leg.cumulativeDistanceKm,
    leg.legGpsKm ?? '',
    leg.elevationM ?? '',
    leg.elevationDeltaM ?? '',
    leg.gradientPct ?? '',
    leg.entry.weatherDesc || '',
    leg.entry.weatherTempC ?? '',
    leg.entry.weatherWindKmh ?? '',
    leg.directHomeKm ?? '',
    leg.legElapsedMin || '',
    leg.legBreakMin || '',
    leg.legDrivingMin || '',
    leg.legAvgSpeedKmh ?? '',
    leg.effectiveL100 ?? '',
    leg.effectiveKmpl ?? '',
    leg.effectiveFuelPrice ?? '',
    leg.runningFuelCostPerKm ?? '',
    leg.cumulativeFuelLitres ?? '',
    leg.entry.drivingCondition || '',
    leg.entry.isFullTank ? 'Yes' : '',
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

export function exportJourneyToGPX(trip: Trip, analytics: JourneyAnalytics): void {
  if (analytics.gpsPoints.length === 0) return;

  const wpts = analytics.gpsPoints
    .map((pt) => {
      const eleLine =
        typeof pt.elevationM === 'number' ? `\n    <ele>${pt.elevationM}</ele>` : '';
      return `  <wpt lat="${pt.lat}" lon="${pt.lon}">${eleLine}\n    <name>${escapeXml(
        pt.place || pt.label
      )}</name>\n    <time>${pt.date}T${pt.time || '00:00'}:00</time>\n  </wpt>`;
    })
    .join('\n');

  const trkpts = analytics.gpsPoints
    .map((pt) => {
      const eleTag = typeof pt.elevationM === 'number' ? `<ele>${pt.elevationM}</ele>` : '';
      return `      <trkpt lat="${pt.lat}" lon="${pt.lon}">${eleTag}<time>${pt.date}T${
        pt.time || '00:00'
      }:00</time></trkpt>`;
    })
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
