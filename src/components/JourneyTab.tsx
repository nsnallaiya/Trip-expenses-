import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Calculator,
  Clock,
  Compass,
  Download,
  ExternalLink,
  Flag,
  Fuel,
  Gauge,
  Home,
  MapPin,
  Mountain,
  Navigation,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Square,
  Sunset,
  X,
} from 'lucide-react';
import { TRIP_PHASE_META } from '../defaults';
import {
  formatDisplayTime,
  formatINR,
  formatShortDate,
  getNowDateStr,
  getNowTimeStr,
} from '../engine';
import {
  buildGoogleMapsMultiStopUrl,
  buildGoogleMapsNavUrl,
  buildGoogleMapsNearbyUrl,
  buildGoogleMapsPinUrl,
  buildGoogleMapsStreetViewUrl,
  buildGoogleMapsTrafficUrl,
  calculateGpsLegDistance,
  captureCurrentGpsCheckpoint,
  computeLocalSunset,
  decodeWmoWeather,
  DRIVING_CONDITION_META,
  fetchElevationM,
  formatDuration,
  formatElevation,
  formatEtaClock,
  haversineKm,
  round1,
  round2,
  searchPlacesIndia,
  type PlaceSearchResult,
  type RouteEtaMetrics,
} from '../journeyEngine';
import type {
  ComputedJourneyLeg,
  JourneyAnalytics,
  JourneyEntry,
  JourneyGpsPoint,
  SavedPlace,
  Trip,
} from '../types';

interface JourneyTabProps {
  trip: Trip | null;
  analytics: JourneyAnalytics | null;
  homeLocation?: SavedPlace;
  onSaveHomeLocation: (place: SavedPlace | undefined) => void;
  onUpdateTripDestination: (tripId: string, dest: SavedPlace | undefined) => void;
  onAddEntry: () => void;
  onEditEntry: (entry: JourneyEntry) => void;
  onQuickSaveEntry: (payload: Omit<JourneyEntry, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onRecalculateRoadDistances: () => Promise<void>;
  onExportJourneyCSV: () => void;
  onExportJourneyGPX: () => void;
}

interface ActivePosition {
  lat: number;
  lon: number;
  elevationM?: number;
  weatherTempC?: number;
  weatherCode?: number;
  weatherDesc?: string;
  place?: string;
  sourceLabel: string;
}

function RouteSvgMap({ points }: { points: JourneyGpsPoint[] }) {
  if (points.length < 2) return null;

  const width = 320;
  const height = 148;
  const pad = 26;

  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);

  const spanLat = Math.max(0.002, maxLat - minLat);
  const spanLon = Math.max(0.002, maxLon - minLon);

  const mapped = points.map((p) => ({
    ...p,
    x: pad + ((p.lon - minLon) / spanLon) * (width - pad * 2),
    y: height - pad - ((p.lat - minLat) / spanLat) * (height - pad * 2),
  }));

  const pathD = mapped
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  return (
    <div className="route-svg-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="route-svg"
        role="img"
        aria-label="GPS journey coordinate path"
      >
        <defs>
          <linearGradient id="nsnRouteGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#34C759" />
            <stop offset="100%" stopColor="#007AFF" />
          </linearGradient>
        </defs>
        <line
          x1={pad}
          y1={height / 2}
          x2={width - pad}
          y2={height / 2}
          stroke="#E5E5EA"
          strokeDasharray="3 4"
        />
        <line
          x1={width / 2}
          y1={pad}
          x2={width / 2}
          y2={height - pad}
          stroke="#E5E5EA"
          strokeDasharray="3 4"
        />
        <path
          d={pathD}
          fill="none"
          stroke="url(#nsnRouteGrad)"
          strokeWidth={3.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {mapped.map((pt, idx) => {
          const isStart = idx === 0;
          const isEnd = idx === mapped.length - 1;
          const fill = isStart ? '#34C759' : isEnd ? '#FF3B30' : '#007AFF';
          return (
            <g key={pt.id}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isStart || isEnd ? 6.5 : 4.5}
                fill={fill}
                stroke="#fff"
                strokeWidth={2}
              />
              {(isStart || isEnd) && (
                <text
                  x={pt.x}
                  y={pt.y < 36 ? pt.y + 17 : pt.y - 10}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="700"
                  fill="#1C1C1E"
                >
                  {isStart ? 'START' : 'LATEST'}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function ElevationProfileChart({ legs }: { legs: ComputedJourneyLeg[] }) {
  const pts = legs.filter((l) => l.elevationM !== null);
  if (pts.length < 2) return null;

  const width = 320;
  const height = 128;
  const padL = 34;
  const padR = 14;
  const padT = 18;
  const padB = 22;

  const elevs = pts.map((p) => p.elevationM || 0);
  const minE = Math.min(...elevs);
  const maxE = Math.max(...elevs);
  const spanE = Math.max(20, maxE - minE);
  const maxKm = Math.max(...pts.map((p) => p.cumulativeDistanceKm), 1);

  const coords = pts.map((p, idx) => {
    const xRatio =
      maxKm > 0 ? p.cumulativeDistanceKm / maxKm : idx / Math.max(1, pts.length - 1);
    const x = padL + xRatio * (width - padL - padR);
    const y = height - padB - (((p.elevationM || 0) - minE) / spanE) * (height - padT - padB);
    return { x, y, elev: p.elevationM || 0, km: p.cumulativeDistanceKm, id: p.entry.id };
  });

  const lineD = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaD = `${lineD} L ${coords[coords.length - 1].x.toFixed(1)} ${
    height - padB
  } L ${coords[0].x.toFixed(1)} ${height - padB} Z`;

  return (
    <div className="route-svg-wrap" style={{ marginBottom: 0 }}>
      <svg viewBox={`0 0 ${width} ${height}`} className="route-svg" role="img" aria-label="Elevation profile curve">
        <defs>
          <linearGradient id="nsnElevGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#AF52DE" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#AF52DE" stopOpacity="0.03" />
          </linearGradient>
        </defs>
        <line x1={padL} y1={padT} x2={width - padR} y2={padT} stroke="#ECECF1" strokeDasharray="3 3" />
        <line x1={padL} y1={height - padB} x2={width - padR} y2={height - padB} stroke="#E5E5EA" />

        <text x={padL - 4} y={padT + 3} textAnchor="end" fontSize="9" fill="#6E6E73">
          {maxE}m
        </text>
        <text x={padL - 4} y={height - padB + 3} textAnchor="end" fontSize="9" fill="#6E6E73">
          {minE}m
        </text>

        <path d={areaD} fill="url(#nsnElevGrad)" />
        <path d={lineD} fill="none" stroke="#AF52DE" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />

        {coords.map((c) => (
          <circle key={c.id} cx={c.x} cy={c.y} r={3.5} fill="#AF52DE" stroke="#fff" strokeWidth={1.5} />
        ))}

        <text x={padL} y={height - 6} fontSize="9" fill="#8E8E93">
          0 km
        </text>
        <text x={width - padR} y={height - 6} textAnchor="end" fontSize="9" fill="#8E8E93">
          {maxKm} km
        </text>
      </svg>
    </div>
  );
}

export function JourneyTab({
  trip,
  analytics,
  homeLocation,
  onSaveHomeLocation,
  onUpdateTripDestination,
  onAddEntry,
  onEditEntry,
  onQuickSaveEntry,
  onRecalculateRoadDistances,
  onExportJourneyCSV,
  onExportJourneyGPX,
}: JourneyTabProps) {
  const [quickBusy, setQuickBusy] = useState<boolean>(false);
  const [recalcBusy, setRecalcBusy] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [estRemainingKm, setEstRemainingKm] = useState<string>('150');
  const [analysisView, setAnalysisView] = useState<'terrain' | 'speed' | 'phase'>('terrain');

  // Fresh live GPS fix
  const [freshPos, setFreshPos] = useState<ActivePosition | null>(null);
  const [refreshingPos, setRefreshingPos] = useState<boolean>(false);

  // Home Road Distance & Destination Road ETA
  const [homeRoute, setHomeRoute] = useState<RouteEtaMetrics | null>(null);
  const [destRoute, setDestRoute] = useState<RouteEtaMetrics | null>(null);
  const [routeCalcBusy, setRouteCalcBusy] = useState<boolean>(false);

  // Dynamic Destination Search Editor
  const [editingDest, setEditingDest] = useState<boolean>(false);
  const [destQuery, setDestQuery] = useState<string>('');
  const [destSearching, setDestSearching] = useState<boolean>(false);
  const [destResults, setDestResults] = useState<PlaceSearchResult[]>([]);
  const [destSearchErr, setDestSearchErr] = useState<string>('');

  // Quick Home Setup Editor
  const [editingHome, setEditingHome] = useState<boolean>(false);
  const [homeQuery, setHomeQuery] = useState<string>('');
  const [homeSearching, setHomeSearching] = useState<boolean>(false);
  const [homeResults, setHomeResults] = useState<PlaceSearchResult[]>([]);

  // Live Foreground GPS Tracker state
  const [liveActive, setLiveActive] = useState<boolean>(false);
  const [livePaused, setLivePaused] = useState<boolean>(false);
  const [liveKm, setLiveKm] = useState<number>(0);
  const [liveSec, setLiveSec] = useState<number>(0);
  const [liveSpeedKmh, setLiveSpeedKmh] = useState<number>(0);
  const [liveLastCoords, setLiveLastCoords] = useState<{
    lat: number;
    lon: number;
    acc: number;
  } | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const prevFixRef = useRef<{ lat: number; lon: number } | null>(null);
  const livePausedRef = useRef<boolean>(false);

  useEffect(() => {
    livePausedRef.current = livePaused;
  }, [livePaused]);

  const clearLiveWatchers = () => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearLiveWatchers();
  }, []);

  const lastGpsLeg = useMemo(() => {
    if (!analytics) return null;
    return (
      [...analytics.legs]
        .reverse()
        .find((l) => typeof l.entry.lat === 'number' && typeof l.entry.lon === 'number') || null
    );
  }, [analytics]);

  const activePos: ActivePosition | null = useMemo(() => {
    if (freshPos) return freshPos;
    if (
      lastGpsLeg &&
      typeof lastGpsLeg.entry.lat === 'number' &&
      typeof lastGpsLeg.entry.lon === 'number'
    ) {
      return {
        lat: lastGpsLeg.entry.lat,
        lon: lastGpsLeg.entry.lon,
        elevationM: lastGpsLeg.elevationM ?? undefined,
        weatherTempC: lastGpsLeg.entry.weatherTempC,
        weatherCode: lastGpsLeg.entry.weatherCode,
        weatherDesc: lastGpsLeg.entry.weatherDesc,
        place: lastGpsLeg.entry.place || lastGpsLeg.entry.label,
        sourceLabel: `Last Stop (#${lastGpsLeg.index + 1})`,
      };
    }
    return null;
  }, [freshPos, lastGpsLeg]);

  const currentDest = trip?.currentDestination;

  useEffect(() => {
    let cancelled = false;

    const computeRoutes = async () => {
      if (!activePos) {
        setHomeRoute(null);
        setDestRoute(null);
        return;
      }

      setRouteCalcBusy(true);
      try {
        const homePromise = homeLocation
          ? calculateGpsLegDistance(activePos.lat, activePos.lon, homeLocation.lat, homeLocation.lon)
          : Promise.resolve(null);

        const destPromise = currentDest
          ? calculateGpsLegDistance(activePos.lat, activePos.lon, currentDest.lat, currentDest.lon)
          : Promise.resolve(null);

        const [hRes, dRes] = await Promise.all([homePromise, destPromise]);
        if (!cancelled) {
          setHomeRoute(hRes);
          setDestRoute(dRes);
        }
      } finally {
        if (!cancelled) setRouteCalcBusy(false);
      }
    };

    void computeRoutes();
    return () => {
      cancelled = true;
    };
  }, [
    activePos?.lat,
    activePos?.lon,
    homeLocation?.lat,
    homeLocation?.lon,
    currentDest?.lat,
    currentDest?.lon,
  ]);

  if (!trip || !analytics) {
    return (
      <div className="page-content">
        <div className="ios-card padded empty-state-mini">
          <p>
            Create or select a trip first to record odometer readings, GPS checkpoints, elevation,
            Home distance, and Destination ETA.
          </p>
        </div>
      </div>
    );
  }

  const legsNewestFirst = [...analytics.legs].reverse();
  const multiStopGoogleUrl = buildGoogleMapsMultiStopUrl(analytics.gpsPoints);

  const flash = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(''), 3500);
  };

  const handleRefreshCurrentPosition = async () => {
    setRefreshingPos(true);
    try {
      const pt = await captureCurrentGpsCheckpoint();
      setFreshPos({
        lat: pt.lat,
        lon: pt.lon,
        elevationM: pt.elevationM,
        weatherTempC: pt.weatherTempC,
        weatherCode: pt.weatherCode,
        weatherDesc: pt.weatherDesc,
        place: pt.place || `${pt.lat.toFixed(4)}, ${pt.lon.toFixed(4)}`,
        sourceLabel: `Live GPS (±${pt.accuracyM}m)`,
      });
      flash(
        `GPS refreshed${pt.elevationM !== undefined ? ` · ${pt.elevationM}m` : ''}${
          pt.weatherTempC !== undefined ? ` · ${pt.weatherTempC}°C` : ''
        }`
      );
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to refresh GPS');
    } finally {
      setRefreshingPos(false);
    }
  };

  const handleSetHomeFromGps = async () => {
    setHomeSearching(true);
    try {
      const pt = await captureCurrentGpsCheckpoint();
      onSaveHomeLocation({
        name: pt.place || 'Home',
        lat: pt.lat,
        lon: pt.lon,
        elevationM: pt.elevationM,
        updatedAt: new Date().toISOString(),
      });
      setEditingHome(false);
      setHomeResults([]);
      flash(`Home saved: ${pt.place || `${pt.lat.toFixed(4)}, ${pt.lon.toFixed(4)}`}`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to get GPS for Home');
    } finally {
      setHomeSearching(false);
    }
  };

  const handleSearchHome = async () => {
    if (!homeQuery.trim()) return;
    setHomeSearching(true);
    try {
      const items = await searchPlacesIndia(homeQuery);
      setHomeResults(items);
      if (items.length === 0) flash('No matching Indian places found. Try city/area or lat, lon.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setHomeSearching(false);
    }
  };

  const handleSelectHomeResult = async (res: PlaceSearchResult) => {
    const elev = await fetchElevationM(res.lat, res.lon);
    onSaveHomeLocation({
      name: res.name,
      lat: res.lat,
      lon: res.lon,
      elevationM: elev,
      updatedAt: new Date().toISOString(),
    });
    setEditingHome(false);
    setHomeResults([]);
    setHomeQuery('');
    flash(`Home saved: ${res.name}`);
  };

  const handleSearchDest = async () => {
    if (!destQuery.trim()) return;
    setDestSearching(true);
    setDestSearchErr('');
    try {
      const items = await searchPlacesIndia(destQuery);
      setDestResults(items);
      if (items.length === 0) {
        setDestSearchErr('No matches found. Try town/city name, or paste lat, lon / Google Maps URL.');
      }
    } catch (err) {
      setDestSearchErr(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setDestSearching(false);
    }
  };

  const handleSelectDestResult = async (res: PlaceSearchResult) => {
    const elev = await fetchElevationM(res.lat, res.lon);
    onUpdateTripDestination(trip.id, {
      name: res.name,
      lat: res.lat,
      lon: res.lon,
      elevationM: elev,
      updatedAt: new Date().toISOString(),
    });
    setEditingDest(false);
    setDestResults([]);
    setDestQuery('');
    flash(`Destination updated: ${res.name}`);
  };

  const handleQuickGpsPin = async () => {
    setQuickBusy(true);
    try {
      const pt = await captureCurrentGpsCheckpoint();
      let gpsDistanceKm: number | undefined;
      let gpsDistanceMode: 'road' | 'direct' | undefined;

      if (
        lastGpsLeg &&
        typeof lastGpsLeg.entry.lat === 'number' &&
        typeof lastGpsLeg.entry.lon === 'number'
      ) {
        const leg = await calculateGpsLegDistance(
          lastGpsLeg.entry.lat,
          lastGpsLeg.entry.lon,
          pt.lat,
          pt.lon
        );
        gpsDistanceKm = leg.distanceKm;
        gpsDistanceMode = leg.mode;
      }

      setFreshPos({
        lat: pt.lat,
        lon: pt.lon,
        elevationM: pt.elevationM,
        weatherTempC: pt.weatherTempC,
        weatherCode: pt.weatherCode,
        weatherDesc: pt.weatherDesc,
        place: pt.place || `${pt.lat.toFixed(4)}, ${pt.lon.toFixed(4)}`,
        sourceLabel: `Live GPS (±${pt.accuracyM}m)`,
      });

      onQuickSaveEntry({
        tripId: trip.id,
        date: getNowDateStr(),
        time: getNowTimeStr(),
        label: pt.place || `GPS Stop #${analytics.entryCount + 1}`,
        source: 'gps_checkpoint',
        fuelPricePerLitre: analytics.latestFuelPrice ?? undefined,
        gpsDistanceKm,
        gpsDistanceMode,
        lat: pt.lat,
        lon: pt.lon,
        accuracyM: pt.accuracyM,
        elevationM: pt.elevationM,
        elevationSource: pt.elevationSource,
        weatherTempC: pt.weatherTempC,
        weatherCode: pt.weatherCode,
        weatherDesc: pt.weatherDesc,
        weatherWindKmh: pt.weatherWindKmh,
        place: pt.place,
      });

      const envTxt = [
        pt.elevationM !== undefined ? `${pt.elevationM}m` : '',
        pt.weatherTempC !== undefined ? `${pt.weatherTempC}°C` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      flash(
        gpsDistanceKm
          ? `GPS Stop saved · +${gpsDistanceKm} km (${gpsDistanceMode})${envTxt ? ` · ${envTxt}` : ''}`
          : `Starting GPS Stop saved${envTxt ? ` · ${envTxt}` : ''}`
      );
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to capture GPS checkpoint');
    } finally {
      setQuickBusy(false);
    }
  };

  const handleStartLive = () => {
    if (!('geolocation' in navigator)) {
      flash('GPS not supported in this browser.');
      return;
    }
    clearLiveWatchers();
    setLiveActive(true);
    setLivePaused(false);
    livePausedRef.current = false;
    setLiveKm(0);
    setLiveSec(0);
    setLiveSpeedKmh(0);
    prevFixRef.current = null;

    timerRef.current = window.setInterval(() => {
      if (!livePausedRef.current) {
        setLiveSec((s) => s + 1);
      }
    }, 1000);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (livePausedRef.current) return;
        const acc = Math.round(pos.coords.accuracy || 0);
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lon = Number(pos.coords.longitude.toFixed(6));
        setLiveLastCoords({ lat, lon, acc });

        if (typeof pos.coords.speed === 'number' && pos.coords.speed >= 0) {
          setLiveSpeedKmh(round1(pos.coords.speed * 3.6));
        }

        if (acc > 60) return;
        if (prevFixRef.current) {
          const delta = haversineKm(prevFixRef.current.lat, prevFixRef.current.lon, lat, lon);
          if (delta >= 0.02 && delta < 5) {
            setLiveKm((k) => Math.round((k + delta) * 100) / 100);
            prevFixRef.current = { lat, lon };
          }
        } else {
          prevFixRef.current = { lat, lon };
        }
      },
      (err) => {
        flash(err.message || 'GPS tracking error');
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    );
  };

  const handleStopAndSaveLive = () => {
    clearLiveWatchers();
    const durationMin = Math.max(1, Math.round(liveSec / 60));
    const finalKm = round1(liveKm);
    const avgSpd = finalKm > 0 && liveSec > 10 ? round1(finalKm / (liveSec / 3600)) : undefined;

    if (finalKm > 0 || liveLastCoords) {
      const nextOdo =
        analytics.latestOdometerKm !== null && finalKm > 0
          ? round1(analytics.latestOdometerKm + finalKm)
          : undefined;
      onQuickSaveEntry({
        tripId: trip.id,
        date: getNowDateStr(),
        time: getNowTimeStr(),
        label: `Live GPS Drive (${finalKm} km)`,
        source: 'gps_live',
        odometerKm: nextOdo,
        distanceKm: finalKm > 0 ? finalKm : undefined,
        gpsDistanceKm: finalKm > 0 ? finalKm : undefined,
        gpsDistanceMode: 'direct',
        durationMin,
        avgSpeedKmh: avgSpd,
        fuelPricePerLitre: analytics.latestFuelPrice ?? undefined,
        lat: liveLastCoords?.lat,
        lon: liveLastCoords?.lon,
        accuracyM: liveLastCoords?.acc,
      });
      flash(`Saved live drive: ${finalKm} km`);
    }

    setLiveActive(false);
    setLivePaused(false);
  };

  const handleRecalc = async () => {
    setRecalcBusy(true);
    try {
      await onRecalculateRoadDistances();
      flash('Updated road distances, elevations & weather');
    } catch {
      flash('Offline — using GPS direct distances');
    } finally {
      setRecalcBusy(false);
    }
  };

  const liveAvgSpd = liveSec > 10 && liveKm > 0 ? round1(liveKm / (liveSec / 3600)) : 0;
  const formatLiveTimer = (s: number) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return `${h > 0 ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  // Destination progress, Sunset & Fuel estimates
  const destPaceMin =
    destRoute && destRoute.distanceKm > 0 && analytics.overallAvgSpeedKmh && analytics.overallAvgSpeedKmh >= 15
      ? Math.round((destRoute.distanceKm / analytics.overallAvgSpeedKmh) * 60)
      : null;

  const destFuelLitres =
    destRoute && destRoute.distanceKm > 0 && analytics.currentL100 !== null
      ? round2((destRoute.distanceKm * analytics.currentL100) / 100)
      : null;

  const destFuelCostInr =
    destFuelLitres !== null && analytics.latestFuelPrice !== null
      ? round2(destFuelLitres * analytics.latestFuelPrice)
      : null;

  const destElevDiff =
    activePos?.elevationM !== undefined && currentDest?.elevationM !== undefined
      ? Math.round(currentDest.elevationM - activePos.elevationM)
      : null;

  const totalProjectedJourneyKm =
    destRoute && analytics.totalDistanceKm >= 0
      ? round1(analytics.totalDistanceKm + destRoute.distanceKm)
      : 0;
  const tripProgressPct =
    totalProjectedJourneyKm > 0
      ? Math.min(100, Math.round((analytics.totalDistanceKm / totalProjectedJourneyKm) * 100))
      : 0;

  // Offline Astronomical Sunset Calculation for current destination
  const sunsetInfo = currentDest ? computeLocalSunset(currentDest.lat, currentDest.lon) : null;
  const arrivesAfterDark =
    sunsetInfo && destRoute && destRoute.distanceKm > 1
      ? sunsetInfo.isAfterSunset(destPaceMin ?? destRoute.durationMin)
      : false;

  const tankRefuelWarning =
    analytics.tankStatus &&
    destRoute &&
    analytics.tankStatus.safeDteKm !== null &&
    destRoute.distanceKm > analytics.tankStatus.safeDteKm;

  const displayedElev = activePos?.elevationM ?? analytics.latestElevationM;

  // Remaining trip estimator math
  const remKmVal = parseFloat(estRemainingKm);
  const estRemLitres =
    Number.isFinite(remKmVal) && remKmVal > 0 && analytics.currentL100 !== null
      ? round2((remKmVal * analytics.currentL100) / 100)
      : null;
  const estRemCost =
    estRemLitres !== null && analytics.latestFuelPrice !== null
      ? round2(estRemLitres * analytics.latestFuelPrice)
      : null;

  const hl = analytics.highlights;
  const hasHighlights = Boolean(
    hl.bestMileageLeg || hl.fastestLeg || hl.highestElevStop || hl.longestNonStop
  );

  return (
    <div className="page-content">
      {statusMsg && <div className="ios-toast">{statusMsg}</div>}

      {/* Journey Hero Telemetry & Cost/km Card */}
      <div className="hero-wallet-card">
        <div className="hero-top-row">
          <span className="hero-trip-pill">
            <Gauge size={14} /> Odometer &amp; Telemetry
          </span>
          <span className="journey-source-chip">{analytics.distanceSourceLabel}</span>
        </div>

        <div className="journey-hero-grid">
          <div>
            <span className="hero-amount-label">Total Distance</span>
            <div className="hero-amount-value">
              {analytics.totalDistanceKm > 0 ? `${analytics.totalDistanceKm} km` : '0 km'}
            </div>
            {analytics.startOdometerKm !== null && analytics.latestOdometerKm !== null && (
              <div className="journey-odo-range">
                Odo {analytics.startOdometerKm.toLocaleString('en-IN')} →{' '}
                {analytics.latestOdometerKm.toLocaleString('en-IN')} km
              </div>
            )}
          </div>
          <div className="journey-mileage-callout">
            <span className="hero-amount-label">Fuel Cost / km</span>
            <div className="journey-mileage-val">
              {analytics.runningFuelCostPerKm !== null
                ? `${formatINR(analytics.runningFuelCostPerKm, true)}`
                : '—'}
            </div>
            <span className="journey-l100-sub">
              {analytics.currentKmpl !== null
                ? `${analytics.currentKmpl} km/L (${analytics.currentL100} L/100)`
                : 'Add L/100km & ₹/L'}
            </span>
          </div>
        </div>

        <div className="hero-stats-strip">
          <div className="hero-stat-cell">
            <Gauge size={14} />
            <div>
              <div className="hero-stat-val">
                {analytics.overallAvgSpeedKmh !== null ? `${analytics.overallAvgSpeedKmh} km/h` : '—'}
              </div>
              <div className="hero-stat-lbl">Moving Avg</div>
            </div>
          </div>
          <div className="hero-stat-cell">
            <Clock size={14} />
            <div>
              <div className="hero-stat-val">{formatDuration(analytics.totalDrivingMin)}</div>
              <div className="hero-stat-lbl">
                {analytics.totalBreakMin > 0
                  ? `Drive (+${formatDuration(analytics.totalBreakMin)})`
                  : 'Drive Time'}
              </div>
            </div>
          </div>
          <div className="hero-stat-cell">
            <Mountain size={14} />
            <div>
              <div className="hero-stat-val">{formatElevation(displayedElev)}</div>
              <div className="hero-stat-lbl">
                {analytics.totalElevationGainM > 0
                  ? `Elev (+${analytics.totalElevationGainM}m)`
                  : 'Elevation'}
              </div>
            </div>
          </div>
        </div>

        <div className="journey-cost-strip">
          <span>
            Petrol:{' '}
            <strong>
              {analytics.latestFuelPrice !== null
                ? `${formatINR(analytics.latestFuelPrice, true)}/L`
                : 'Not set'}
            </strong>
          </span>
          {analytics.continuousDriveMin > 0 ? (
            <span className={analytics.restRecommended ? 'rest-alert-pill' : ''}>
              {analytics.restRecommended ? '⚠️ ' : '🟢 '}
              Non-stop: <strong>{formatDuration(analytics.continuousDriveMin)}</strong>
              {analytics.restRecommended ? ' (break due)' : ''}
            </span>
          ) : homeRoute ? (
            <span>
              Home: <strong>{homeRoute.distanceKm} km</strong>
            </span>
          ) : (
            <span>
              Stops: <strong>{analytics.entryCount}</strong>
            </span>
          )}
        </div>
      </div>

      {/* Primary Action Buttons */}
      <div className="journey-action-row">
        <button type="button" className="ios-primary-btn" onClick={onAddEntry}>
          <Plus size={17} /> Log Odometer &amp; Fuel
        </button>
        <button
          type="button"
          className="ios-secondary-btn"
          disabled={quickBusy}
          onClick={() => void handleQuickGpsPin()}
        >
          <Navigation size={16} /> {quickBusy ? 'Locating...' : 'Quick GPS Pin'}
        </button>
      </div>

      {/* LIVE GPS · VISUAL PROGRESS · SUNSET ALERT · HOME & DESTINATION ETA CARD */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>LIVE GPS · PROGRESS · HOME &amp; DESTINATION ETA</span>
          <button
            type="button"
            className="ios-link-btn"
            disabled={refreshingPos}
            onClick={() => void handleRefreshCurrentPosition()}
          >
            <RefreshCw size={12} /> {refreshingPos ? 'Locating...' : 'Refresh GPS'}
          </button>
        </div>

        <div className="ios-card padded nav-telemetry-card">
          {/* Active Point, Elevation & Weather Strip */}
          <div className="active-pos-bar">
            <div className="active-pos-left">
              <div className="active-pos-title">
                <MapPin size={14} className="snap-icon" />
                <span>
                  {activePos
                    ? activePos.place || `${activePos.lat.toFixed(4)}, ${activePos.lon.toFixed(4)}`
                    : 'Tap Refresh GPS or Log a Stop'}
                </span>
              </div>
              {activePos && (
                <div className="active-pos-sub">
                  {activePos.sourceLabel} · {activePos.lat.toFixed(4)}, {activePos.lon.toFixed(4)}
                  {activePos.elevationM !== undefined && ` · 🏔️ ${formatElevation(activePos.elevationM)}`}
                  {activePos.weatherTempC !== undefined &&
                    ` · ${decodeWmoWeather(activePos.weatherCode).emoji} ${activePos.weatherTempC}°C`}
                </div>
              )}
            </div>
          </div>

          {/* Saved Home Distance Row */}
          <div className="home-dist-box">
            <div className="home-dist-top">
              <div className="home-dist-label">
                <Home size={14} className="snap-icon" />
                <span>
                  {homeLocation ? `Home: ${homeLocation.name}` : 'Home location not saved'}
                </span>
              </div>
              <button
                type="button"
                className="ios-link-btn"
                onClick={() => {
                  setEditingHome((v) => !v);
                  setHomeResults([]);
                }}
              >
                {homeLocation ? 'Change' : 'Set Home'}
              </button>
            </div>

            {homeLocation && activePos && (
              <div className="home-dist-metrics">
                {homeRoute ? (
                  <>
                    <strong>
                      {homeRoute.distanceKm} km from Home <small>({homeRoute.mode})</small>
                    </strong>
                    <span>
                      ~{formatDuration(homeRoute.durationMin)} · ETA{' '}
                      {formatEtaClock(homeRoute.durationMin)}
                    </span>
                  </>
                ) : (
                  <span>Calculating road distance from Home...</span>
                )}
                <a
                  href={buildGoogleMapsNavUrl(
                    homeLocation.lat,
                    homeLocation.lon,
                    activePos.lat,
                    activePos.lon
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="ios-mini-btn primary"
                >
                  <ExternalLink size={11} /> Home Nav
                </a>
              </div>
            )}

            {editingHome && (
              <div className="inline-place-editor">
                <button
                  type="button"
                  className="ios-secondary-btn full-width"
                  style={{ padding: '9px 12px', fontSize: 13.5 }}
                  disabled={homeSearching}
                  onClick={() => void handleSetHomeFromGps()}
                >
                  <Navigation size={14} /> Use My Current GPS as Home
                </button>
                <div className="inline-search-row">
                  <input
                    type="text"
                    placeholder="Or search Home (e.g. Peelamedu, Coimbatore)"
                    value={homeQuery}
                    onChange={(e) => setHomeQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleSearchHome();
                      }
                    }}
                    className="inline-search-input"
                  />
                  <button
                    type="button"
                    className="ios-mini-btn primary"
                    disabled={homeSearching}
                    onClick={() => void handleSearchHome()}
                  >
                    <Search size={13} />
                  </button>
                </div>
                {homeResults.length > 0 && (
                  <div className="place-results-list">
                    {homeResults.map((r, i) => (
                      <button
                        key={i}
                        type="button"
                        className="place-result-item"
                        onClick={() => void handleSelectHomeResult(r)}
                      >
                        <strong>{r.name}</strong>
                        <span>{r.detail}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Dynamic Current Destination, Visual Progress Bar & Sunset ETA Box */}
          <div className="dest-eta-box">
            <div className="home-dist-top">
              <div className="home-dist-label">
                <Flag size={14} style={{ color: '#FF3B30' }} />
                <span>
                  {currentDest ? `Destination: ${currentDest.name}` : 'No active destination'}
                </span>
              </div>
              <div className="dest-header-btns">
                {currentDest && (
                  <button
                    type="button"
                    className="icon-tiny-btn"
                    onClick={() => onUpdateTripDestination(trip.id, undefined)}
                    aria-label="Clear destination"
                  >
                    <X size={13} />
                  </button>
                )}
                <button
                  type="button"
                  className="ios-link-btn"
                  onClick={() => {
                    setEditingDest((v) => !v);
                    setDestResults([]);
                    setDestSearchErr('');
                  }}
                >
                  {currentDest ? 'Change' : 'Set Destination'}
                </button>
              </div>
            </div>

            {editingDest && (
              <div className="inline-place-editor">
                <div className="inline-search-row">
                  <input
                    type="text"
                    placeholder="Town, resort, temple, or paste Google Maps link..."
                    value={destQuery}
                    onChange={(e) => setDestQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleSearchDest();
                      }
                    }}
                    className="inline-search-input"
                  />
                  <button
                    type="button"
                    className="ios-mini-btn primary"
                    disabled={destSearching}
                    onClick={() => void handleSearchDest()}
                  >
                    {destSearching ? '...' : <Search size={13} />}
                  </button>
                </div>

                {homeLocation && (
                  <button
                    type="button"
                    className="ios-mini-btn"
                    onClick={() => {
                      onUpdateTripDestination(trip.id, {
                        ...homeLocation,
                        updatedAt: new Date().toISOString(),
                      });
                      setEditingDest(false);
                      flash(`Destination set to Home (${homeLocation.name})`);
                    }}
                  >
                    <Home size={12} /> Set Home as Destination (Return Leg)
                  </button>
                )}

                {destSearchErr && <div className="dest-err-msg">{destSearchErr}</div>}

                {destResults.length > 0 && (
                  <div className="place-results-list">
                    {destResults.map((r, i) => (
                      <button
                        key={i}
                        type="button"
                        className="place-result-item"
                        onClick={() => void handleSelectDestResult(r)}
                      >
                        <strong>{r.name}</strong>
                        <span>{r.detail}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {currentDest && activePos && (
              <div className="dest-metrics-wrap">
                {routeCalcBusy && !destRoute ? (
                  <div className="dest-loading">Calculating road distance &amp; ETA...</div>
                ) : destRoute ? (
                  <>
                    {/* Visual Trip Progress Bar (% Complete + Stop Dots) */}
                    {totalProjectedJourneyKm > 0 && (
                      <div className="trip-progress-wrap">
                        <div className="trip-progress-labels">
                          <span>{analytics.totalDistanceKm} km done</span>
                          <strong>{tripProgressPct}% complete</strong>
                          <span>{destRoute.distanceKm} km left</span>
                        </div>
                        <div className="trip-progress-track">
                          <div
                            className="trip-progress-fill"
                            style={{ width: `${tripProgressPct}%` }}
                          />
                          {analytics.legs.slice(0, 8).map((l) => {
                            const leftPct = Math.min(
                              100,
                              Math.round((l.cumulativeDistanceKm / totalProjectedJourneyKm) * 100)
                            );
                            return (
                              <span
                                key={l.entry.id}
                                className="trip-progress-dot"
                                style={{ left: `${leftPct}%` }}
                                title={l.entry.label}
                              />
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="dest-kpi-row">
                      <div className="dest-kpi">
                        <span className="live-calc-lbl">
                          Remaining ({destRoute.mode === 'road' ? 'Road' : 'Direct'})
                        </span>
                        <strong>{destRoute.distanceKm} km</strong>
                      </div>
                      <div className="dest-kpi">
                        <span className="live-calc-lbl">Road ETA</span>
                        <strong className="accent-blue">
                          {formatEtaClock(destRoute.durationMin)}
                        </strong>
                        <small>{formatDuration(destRoute.durationMin)}</small>
                      </div>
                      <div className="dest-kpi">
                        <span className="live-calc-lbl">
                          {destPaceMin ? 'At Your Pace' : 'Elev Change'}
                        </span>
                        <strong>
                          {destPaceMin
                            ? formatEtaClock(destPaceMin)
                            : destElevDiff !== null
                            ? `${destElevDiff >= 0 ? '+' : ''}${destElevDiff} m`
                            : '—'}
                        </strong>
                        <small>
                          {destPaceMin
                            ? `${formatDuration(destPaceMin)} @ ${analytics.overallAvgSpeedKmh} km/h`
                            : currentDest.elevationM !== undefined
                            ? `Dest ${formatElevation(currentDest.elevationM)}`
                            : ''}
                        </small>
                      </div>
                    </div>

                    {/* Offline Sunset & Daylight Arrival Status */}
                    {sunsetInfo && (
                      <div
                        className={`sunset-strip ${arrivesAfterDark ? 'after-dark' : ''}`}
                      >
                        <Sunset size={14} />
                        <span>
                          Local Sunset: <strong>{sunsetInfo.sunsetLabel}</strong>
                          {arrivesAfterDark
                            ? ' · ⚠️ ETA arrives after dark (plan ghat/highway carefully)'
                            : destRoute.distanceKm > 1
                            ? ' · Daylight arrival'
                            : ''}
                        </span>
                      </div>
                    )}

                    {(destFuelLitres !== null || destElevDiff !== null) && (
                      <div className="dest-sub-strip">
                        {destFuelLitres !== null && (
                          <span>
                            ⛽ Est. to Dest: <strong>~{destFuelLitres} L</strong>
                            {destFuelCostInr !== null ? ` (${formatINR(destFuelCostInr)})` : ''}
                          </span>
                        )}
                        {destPaceMin !== null && destElevDiff !== null && (
                          <span>
                            🏔️{' '}
                            {destElevDiff >= 0
                              ? `+${destElevDiff} m climb`
                              : `${destElevDiff} m drop`}
                          </span>
                        )}
                      </div>
                    )}
                  </>
                ) : null}
              </div>
            )}

            {/* Zero-API Google Maps Quick Action Strip */}
            {(activePos || currentDest) && (
              <div className="gmaps-strip">
                {currentDest && (
                  <a
                    href={buildGoogleMapsNavUrl(
                      currentDest.lat,
                      currentDest.lon,
                      activePos?.lat,
                      activePos?.lon
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="gmaps-chip primary"
                  >
                    🧭 Navigate (Live Traffic)
                  </a>
                )}
                {activePos && (
                  <>
                    <a
                      href={buildGoogleMapsTrafficUrl(activePos.lat, activePos.lon)}
                      target="_blank"
                      rel="noreferrer"
                      className="gmaps-chip"
                    >
                      🚦 Live Traffic
                    </a>
                    <a
                      href={buildGoogleMapsNearbyUrl('petrol pump', activePos.lat, activePos.lon)}
                      target="_blank"
                      rel="noreferrer"
                      className="gmaps-chip"
                    >
                      ⛽ Petrol Nearby
                    </a>
                    <a
                      href={buildGoogleMapsNearbyUrl(
                        'vegetarian restaurant',
                        activePos.lat,
                        activePos.lon
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="gmaps-chip"
                    >
                      🍽️ Veg Food Nearby
                    </a>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* COST/KM BENCHMARK STRIP (Fuel / km · Fuel + Toll Highway Transit / km · All-In / km) */}
      {(analytics.runningFuelCostPerKm !== null ||
        analytics.highwayTransitCostPerKm !== null ||
        analytics.tripCostPerKm !== null) && (
        <div className="kpi-grid three-col" style={{ marginTop: 14 }}>
          <div className="kpi-card compact">
            <span className="kpi-label">Fuel / km</span>
            <strong className="kpi-value" style={{ color: '#167934', fontSize: 17 }}>
              {analytics.runningFuelCostPerKm !== null
                ? formatINR(analytics.runningFuelCostPerKm, true)
                : '—'}
            </strong>
            <span className="kpi-sub">
              {analytics.currentL100 !== null ? `${analytics.currentL100} L/100` : 'Cluster'}
            </span>
          </div>

          <div className="kpi-card compact">
            <span className="kpi-label">Fuel+Toll / km</span>
            <strong className="kpi-value" style={{ color: '#007AFF', fontSize: 17 }}>
              {analytics.highwayTransitCostPerKm !== null
                ? formatINR(analytics.highwayTransitCostPerKm, true)
                : '—'}
            </strong>
            <span className="kpi-sub">
              {analytics.tollExpenseTotal > 0
                ? `Tolls ${formatINR(analytics.tollExpenseTotal)}`
                : 'Highway cost'}
            </span>
          </div>

          <div className="kpi-card compact">
            <span className="kpi-label">All-In / km</span>
            <strong className="kpi-value" style={{ fontSize: 17 }}>
              {analytics.tripCostPerKm !== null ? formatINR(analytics.tripCostPerKm, true) : '—'}
            </strong>
            <span className="kpi-sub">All expenses</span>
          </div>
        </div>
      )}

      {/* DRIVE EFFICIENCY (Moving vs Door-to-Door Speed) & VIRTUAL FUEL TANK DTE */}
      {(analytics.driveEfficiencyPct !== null || analytics.tankStatus !== null) && (
        <div className="ios-section">
          <div className="ios-section-header">
            <span>DRIVE EFFICIENCY &amp; VIRTUAL FUEL TANK</span>
          </div>
          <div className="ios-card padded efficiency-tank-stack">
            {analytics.driveEfficiencyPct !== null && (
              <div className="eff-block">
                <div className="mini-cat-top">
                  <span className="mini-cat-title">
                    ⚡ Moving <strong>{analytics.overallAvgSpeedKmh ?? '—'} km/h</strong> vs
                    Door-to-Door <strong>{analytics.doorToDoorAvgSpeedKmh ?? '—'} km/h</strong>
                  </span>
                  <span className="mini-cat-amt">{analytics.driveEfficiencyPct}% driving</span>
                </div>
                <div className="mini-bar-track">
                  <div
                    className="mini-bar-fill"
                    style={{
                      width: `${analytics.driveEfficiencyPct}%`,
                      backgroundColor: '#007AFF',
                    }}
                  />
                </div>
                <div className="eff-sub">
                  Driving {formatDuration(analytics.totalDrivingMin)} · Breaks{' '}
                  {formatDuration(analytics.totalBreakMin)} (Total{' '}
                  {formatDuration(analytics.totalElapsedMin)})
                </div>
              </div>
            )}

            {analytics.tankStatus && (
              <div className="tank-block">
                <div className="mini-cat-top">
                  <span className="mini-cat-title">
                    ⛽ Tank ({analytics.tankStatus.tankCapacityL} L) ·{' '}
                    <strong>~{analytics.tankStatus.estRemainingL} L left</strong>
                  </span>
                  <span className="mini-cat-amt" style={{ color: analytics.tankStatus.pctRemaining <= 20 ? '#FF3B30' : '#167934' }}>
                    {analytics.tankStatus.dteKm !== null
                      ? `~${analytics.tankStatus.dteKm} km DTE`
                      : `${analytics.tankStatus.pctRemaining}%`}
                  </span>
                </div>
                <div className="mini-bar-track">
                  <div
                    className="mini-bar-fill"
                    style={{
                      width: `${analytics.tankStatus.pctRemaining}%`,
                      backgroundColor:
                        analytics.tankStatus.pctRemaining <= 20
                          ? '#FF3B30'
                          : analytics.tankStatus.pctRemaining <= 40
                          ? '#FF9500'
                          : '#34C759',
                    }}
                  />
                </div>
                <div className="eff-sub">
                  Since full tank ({analytics.tankStatus.lastFullTankLabel}):{' '}
                  {analytics.tankStatus.kmSinceFullTank} km (~
                  {analytics.tankStatus.estFuelUsedSinceFullL} L used) · Safe range{' '}
                  {analytics.tankStatus.safeDteKm ?? '—'} km
                </div>
                {tankRefuelWarning && (
                  <div className="leg-warn-line" style={{ marginTop: 6 }}>
                    <AlertTriangle size={12} /> Destination ({destRoute?.distanceKm} km) exceeds
                    safe tank reserve ({analytics.tankStatus.safeDteKm} km) — plan a fuel stop.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* END-OF-TRIP DRIVE SCORECARD & HIGHLIGHTS */}
      {hasHighlights && (
        <div className="ios-section">
          <div className="ios-section-header">
            <span>DRIVE SCORECARD &amp; HIGHLIGHTS</span>
            <Award size={14} style={{ color: '#D97706' }} />
          </div>
          <div className="kpi-grid" style={{ marginTop: 0 }}>
            {hl.bestMileageLeg && (
              <div className="kpi-card">
                <span className="kpi-label">Best Mileage</span>
                <strong className="kpi-value" style={{ color: '#167934', fontSize: 18 }}>
                  {hl.bestMileageLeg.kmpl} km/L
                </strong>
                <span className="kpi-sub truncate">{hl.bestMileageLeg.label}</span>
              </div>
            )}
            {hl.fastestLeg && (
              <div className="kpi-card">
                <span className="kpi-label">Fastest Leg</span>
                <strong className="kpi-value" style={{ color: '#007AFF', fontSize: 18 }}>
                  {hl.fastestLeg.speedKmh} km/h
                </strong>
                <span className="kpi-sub truncate">
                  {hl.fastestLeg.label} ({hl.fastestLeg.distanceKm} km)
                </span>
              </div>
            )}
            {hl.highestElevStop && (
              <div className="kpi-card">
                <span className="kpi-label">Peak Elevation</span>
                <strong className="kpi-value" style={{ color: '#7B2CB3', fontSize: 18 }}>
                  {formatElevation(hl.highestElevStop.elevationM)}
                </strong>
                <span className="kpi-sub truncate">
                  {hl.biggestClimbLeg
                    ? `Max climb +${hl.biggestClimbLeg.climbM}m`
                    : hl.highestElevStop.label}
                </span>
              </div>
            )}
            {hl.longestNonStop && (
              <div className="kpi-card">
                <span className="kpi-label">Longest Non-Stop</span>
                <strong className="kpi-value" style={{ fontSize: 18 }}>
                  {hl.longestNonStop.distanceKm} km
                </strong>
                <span className="kpi-sub truncate">
                  {formatDuration(hl.longestNonStop.durationMin)} · {hl.longestNonStop.label}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TERRAIN, SPEED SWEET-SPOT & PHASE ANALYSIS + CLUSTER CALIBRATION */}
      {(analytics.byTerrain.length > 0 ||
        analytics.bySpeedBand.length > 0 ||
        analytics.byPhase.length > 0 ||
        analytics.calibration !== null) && (
        <div className="ios-section">
          <div className="ios-section-header">
            <span>PERFORMANCE ANALYTICS</span>
            <div className="ios-segmented">
              <button
                type="button"
                className={analysisView === 'terrain' ? 'active' : ''}
                onClick={() => setAnalysisView('terrain')}
              >
                Terrain
              </button>
              <button
                type="button"
                className={analysisView === 'speed' ? 'active' : ''}
                onClick={() => setAnalysisView('speed')}
              >
                Speed
              </button>
              <button
                type="button"
                className={analysisView === 'phase' ? 'active' : ''}
                onClick={() => setAnalysisView('phase')}
              >
                Phase
              </button>
            </div>
          </div>

          <div className="ios-card padded">
            {analysisView === 'terrain' &&
              (analytics.byTerrain.length === 0 ? (
                <p className="empty-inline">Log 2+ stops to compare Highway vs City vs Ghat.</p>
              ) : (
                analytics.byTerrain.map((tb) => (
                  <div key={tb.condition} className="breakdown-item">
                    <div className="breakdown-top">
                      <span className="breakdown-name">
                        {tb.emoji} {tb.label} <small>({tb.distanceKm} km)</small>
                      </span>
                      <span className="breakdown-amt">
                        {tb.avgKmpl !== null ? `${tb.avgKmpl} km/L` : '—'}
                        {tb.avgCostPerKm !== null && (
                          <small> · {formatINR(tb.avgCostPerKm, true)}/km</small>
                        )}
                      </span>
                    </div>
                    <div className="mini-bar-track">
                      <div
                        className="mini-bar-fill"
                        style={{
                          width: `${Math.min(
                            100,
                            (tb.distanceKm / Math.max(1, analytics.totalDistanceKm)) * 100
                          )}%`,
                          backgroundColor:
                            tb.condition === 'highway'
                              ? '#34C759'
                              : tb.condition === 'ghat'
                              ? '#AF52DE'
                              : '#FF9500',
                        }}
                      />
                    </div>
                  </div>
                ))
              ))}

            {analysisView === 'speed' &&
              (analytics.bySpeedBand.length === 0 ? (
                <p className="empty-inline">
                  Log consecutive stops with timestamps to see your speed sweet-spot.
                </p>
              ) : (
                analytics.bySpeedBand.map((sb) => (
                  <div key={sb.id} className="breakdown-item">
                    <div className="breakdown-top">
                      <span className="breakdown-name">
                        ⚡ {sb.label} <small>({sb.distanceKm} km)</small>
                      </span>
                      <span className="breakdown-amt">
                        {sb.avgKmpl !== null ? `${sb.avgKmpl} km/L` : '—'}
                        {sb.avgCostPerKm !== null && (
                          <small> · {formatINR(sb.avgCostPerKm, true)}/km</small>
                        )}
                      </span>
                    </div>
                    <div className="mini-bar-track">
                      <div
                        className="mini-bar-fill"
                        style={{
                          width: `${Math.min(
                            100,
                            (sb.distanceKm / Math.max(1, analytics.totalDistanceKm)) * 100
                          )}%`,
                          backgroundColor: '#007AFF',
                        }}
                      />
                    </div>
                  </div>
                ))
              ))}

            {analysisView === 'phase' &&
              (analytics.byPhase.length === 0 ? (
                <p className="empty-inline">
                  Tag checkpoints as Outbound / Local / Return to separate highway vs local driving.
                </p>
              ) : (
                analytics.byPhase.map((pb) => (
                  <div key={pb.phase} className="breakdown-item">
                    <div className="breakdown-top">
                      <span className="breakdown-name">
                        {pb.emoji} {pb.label} <small>({pb.distanceKm} km)</small>
                      </span>
                      <span className="breakdown-amt">
                        {pb.avgKmpl !== null ? `${pb.avgKmpl} km/L` : '—'}
                        {pb.avgSpeedKmh !== null && <small> · {pb.avgSpeedKmh} km/h</small>}
                      </span>
                    </div>
                    <div className="mini-bar-track">
                      <div
                        className="mini-bar-fill"
                        style={{
                          width: `${Math.min(
                            100,
                            (pb.distanceKm / Math.max(1, analytics.totalDistanceKm)) * 100
                          )}%`,
                          backgroundColor:
                            pb.phase === 'outbound'
                              ? '#007AFF'
                              : pb.phase === 'local'
                              ? '#FF9500'
                              : '#34C759',
                        }}
                      />
                    </div>
                  </div>
                ))
              ))}

            {/* Cluster vs Actual Pump Calibration Box */}
            {analytics.calibration && (
              <div className="settlement-box" style={{ marginTop: 12 }}>
                <div className="settlement-title">
                  Cluster vs. Actual Pump Calibration ({analytics.calibration.calibratedKm} km /{' '}
                  {analytics.calibration.totalPumpLitres} L pumped)
                </div>
                <p className="settlement-line">
                  Actual Pump: <strong>{analytics.calibration.pumpKmpl} km/L</strong>
                  {analytics.calibration.clusterKmpl !== null && (
                    <>
                      {' '}
                      · Cluster: <strong>{analytics.calibration.clusterKmpl} km/L</strong>
                    </>
                  )}
                  {analytics.calibration.errorPct !== null && (
                    <>
                      {' '}
                      (Cluster{' '}
                      <strong>
                        {analytics.calibration.errorPct > 0
                          ? `+${analytics.calibration.errorPct}% optimistic`
                          : `${analytics.calibration.errorPct}% conservative`}
                      </strong>
                      )
                    </>
                  )}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ELEVATION PROFILE CURVE */}
      {analytics.legs.filter((l) => l.elevationM !== null).length >= 2 && (
        <div className="ios-section">
          <div className="ios-section-header">
            <span>
              ELEVATION PROFILE ({analytics.minElevationM ?? 0}M – {analytics.maxElevationM ?? 0}M ·
              +{analytics.totalElevationGainM}M GAIN)
            </span>
          </div>
          <div className="ios-card padded">
            <ElevationProfileChart legs={analytics.legs} />
          </div>
        </div>
      )}

      {/* Incremental Checkpoints & Between-Places Timeline */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>CHECKPOINTS &amp; LEG PROGRESS ({analytics.entryCount})</span>
          <div className="header-export-links">
            {analytics.entryCount > 0 && (
              <button type="button" className="ios-link-btn" onClick={onExportJourneyCSV}>
                <Download size={13} /> CSV
              </button>
            )}
            {analytics.gpsPoints.length > 0 && (
              <button type="button" className="ios-link-btn" onClick={onExportJourneyGPX}>
                <Compass size={13} /> GPX
              </button>
            )}
          </div>
        </div>

        {legsNewestFirst.length === 0 ? (
          <div className="ios-card padded empty-state-mini">
            <p>
              Start by tapping <strong>Log Odometer &amp; Fuel</strong> at your origin to record
              your starting odometer, GPS position, elevation, weather, time, and petrol price.
            </p>
          </div>
        ) : (
          <div className="ios-grouped-card">
            {legsNewestFirst.map((leg) => {
              const item = leg.entry;
              const condMeta = item.drivingCondition
                ? DRIVING_CONDITION_META[item.drivingCondition]
                : null;
              const phaseMeta = item.phase ? TRIP_PHASE_META[item.phase] : null;
              const wxEmoji =
                item.weatherCode !== undefined ? decodeWmoWeather(item.weatherCode).emoji : '🌤️';

              return (
                <button
                  key={item.id}
                  type="button"
                  className="journey-row-btn"
                  onClick={() => onEditEntry(item)}
                >
                  <div className="journey-row-top">
                    <div className="journey-row-title-wrap">
                      <span className="stop-num-badge">#{leg.index + 1}</span>
                      <span className="journey-row-title">{item.label}</span>
                      {item.isFullTank && <span className="journey-badge">⛽ Full</span>}
                    </div>
                    <strong className="journey-row-km">
                      {item.odometerKm !== undefined
                        ? `${item.odometerKm.toLocaleString('en-IN')} km`
                        : leg.legDistanceKm > 0
                        ? `+${leg.legDistanceKm} km`
                        : 'GPS Pin'}
                    </strong>
                  </div>

                  {leg.index > 0 && (
                    <div className="leg-delta-bar">
                      <span>
                        From <strong>{leg.prevLabel}</strong>:{' '}
                        <strong>+{leg.legDistanceKm} km</strong>
                        {leg.legElapsedMin > 0 && ` · ${formatDuration(leg.legDrivingMin)}`}
                        {leg.legAvgSpeedKmh !== null && ` · ${leg.legAvgSpeedKmh} km/h`}
                        {leg.gradientPct !== null && Math.abs(leg.gradientPct) >= 0.5
                          ? ` · ${leg.gradientPct > 0 ? '+' : ''}${leg.gradientPct}% grade`
                          : ''}
                      </span>
                      {leg.odoGpsDiffKm !== undefined && Math.abs(leg.odoGpsDiffKm) >= 1 && (
                        <span className="leg-gps-var">
                          GPS {leg.legGpsKm} km ({leg.odoGpsDiffKm > 0 ? '+' : ''}
                          {leg.odoGpsDiffKm})
                        </span>
                      )}
                    </div>
                  )}

                  {leg.hasOdoWarning && (
                    <div className="leg-warn-line">
                      <AlertTriangle size={12} /> Odometer lower than previous stop — tap to fix
                    </div>
                  )}

                  <div className="journey-pills-line">
                    {leg.effectiveKmpl !== null && (
                      <span className="j-metric-pill green">
                        ⛽ {leg.effectiveKmpl} km/L ({leg.effectiveL100} L/100)
                      </span>
                    )}
                    {leg.runningFuelCostPerKm !== null && (
                      <span className="j-metric-pill gold">
                        ₹ {formatINR(leg.runningFuelCostPerKm, true)}/km
                      </span>
                    )}
                    {leg.elevationM !== null && (
                      <span className="j-metric-pill purple">
                        🏔️ {formatElevation(leg.elevationM)}
                        {leg.elevationDeltaM !== null && leg.elevationDeltaM !== 0
                          ? ` (${leg.elevationDeltaM > 0 ? '+' : ''}${leg.elevationDeltaM}m)`
                          : ''}
                      </span>
                    )}
                    {item.weatherTempC !== undefined && (
                      <span className="j-metric-pill">
                        {wxEmoji} {item.weatherTempC}°C
                        {item.weatherWindKmh ? ` · ${item.weatherWindKmh} km/h` : ''}
                      </span>
                    )}
                    {phaseMeta && (
                      <span className="j-metric-pill">
                        {phaseMeta.emoji} {phaseMeta.label}
                      </span>
                    )}
                    {condMeta && (
                      <span className="j-metric-pill">
                        {condMeta.emoji} {condMeta.label}
                      </span>
                    )}
                    {leg.legBreakMin > 0 && (
                      <span className="j-metric-pill">☕ {leg.legBreakMin}m halt</span>
                    )}
                  </div>

                  <div className="journey-row-footer">
                    <span>
                      {formatShortDate(item.date)} · {formatDisplayTime(item.time)}
                    </span>
                    {item.place && (
                      <span className="expense-place" style={{ marginTop: 0 }}>
                        <MapPin size={11} /> {item.place}
                      </span>
                    )}
                    {typeof item.lat === 'number' && typeof item.lon === 'number' && (
                      <span className="journey-coord-mini">
                        {item.lat.toFixed(4)}, {item.lon.toFixed(4)}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick Distance Cost Estimator */}
      {analytics.currentKmpl !== null && analytics.latestFuelPrice !== null && (
        <div className="ios-section">
          <div className="ios-section-header">
            <span>QUICK DISTANCE COST ESTIMATOR</span>
          </div>
          <div className="ios-card padded">
            <div className="estimator-row">
              <div className="estimator-input-wrap">
                <Calculator size={16} className="snap-icon" />
                <span>Next</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={estRemainingKm}
                  onChange={(e) => setEstRemainingKm(e.target.value)}
                  className="estimator-input"
                  aria-label="Remaining kilometres"
                />
                <span>km</span>
              </div>
              <div className="estimator-result">
                <strong>{estRemCost !== null ? formatINR(estRemCost) : '—'}</strong>
                <span>
                  {estRemLitres !== null
                    ? `~${estRemLitres} L @ ${analytics.currentKmpl} km/L`
                    : 'Enter km'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* GPS Route & Google Maps Links */}
      {analytics.gpsPoints.length >= 2 && (
        <div className="ios-section">
          <div className="ios-section-header">
            <span>GPS ROUTE ({analytics.gpsTotalKm} KM)</span>
            <button
              type="button"
              className="ios-link-btn"
              disabled={recalcBusy}
              onClick={() => void handleRecalc()}
            >
              <RefreshCw size={12} /> {recalcBusy ? 'Updating...' : 'Road km'}
            </button>
          </div>
          <div className="ios-card padded">
            <RouteSvgMap points={analytics.gpsPoints} />

            {multiStopGoogleUrl && (
              <a
                href={multiStopGoogleUrl}
                target="_blank"
                rel="noreferrer"
                className="ios-secondary-btn full-width"
                style={{
                  padding: '9px 12px',
                  fontSize: 13.5,
                  marginBottom: 10,
                  textDecoration: 'none',
                }}
              >
                <ExternalLink size={14} /> Open Full Route in Google Maps
              </a>
            )}

            <div className="route-stops-list">
              {analytics.gpsPoints.map((pt, idx) => (
                <div key={pt.id} className="route-stop-row">
                  <span
                    className={`route-dot ${
                      idx === 0 ? 'start' : idx === analytics.gpsPoints.length - 1 ? 'end' : ''
                    }`}
                  />
                  <div className="route-stop-info">
                    <div className="route-stop-title">{pt.place || pt.label}</div>
                    <div className="route-stop-sub">
                      {pt.lat.toFixed(4)}, {pt.lon.toFixed(4)}
                      {pt.elevationM !== undefined ? ` · ${pt.elevationM}m` : ''}
                      {pt.legKm ? ` · +${pt.legKm} km (${pt.legMode || 'direct'})` : ' · Origin'}
                    </div>
                  </div>
                  <div className="route-map-btns">
                    <a
                      href={buildGoogleMapsPinUrl(pt.lat, pt.lon)}
                      target="_blank"
                      rel="noreferrer"
                      className="ios-mini-btn primary"
                      style={{ textDecoration: 'none' }}
                    >
                      GMaps
                    </a>
                    <a
                      href={buildGoogleMapsStreetViewUrl(pt.lat, pt.lon)}
                      target="_blank"
                      rel="noreferrer"
                      className="ios-mini-btn"
                      style={{ textDecoration: 'none' }}
                    >
                      360°
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Live Foreground GPS Tracker */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>LIVE GPS DRIVE TRACKER (OPTIONAL · NO API KEY)</span>
        </div>
        <div className="ios-card padded">
          {!liveActive ? (
            <div className="live-idle-row">
              <div>
                <div className="live-idle-title">Continuous foreground GPS drive</div>
                <div className="live-idle-sub">
                  Keep screen open while live-tracking, or use incremental Odometer Checkpoints when
                  screen is locked.
                </div>
              </div>
              <button
                type="button"
                className="ios-primary-btn compact-btn"
                onClick={handleStartLive}
              >
                <Play size={15} /> Start
              </button>
            </div>
          ) : (
            <div className="live-active-box">
              <div className="live-metrics-row">
                <div>
                  <span className="kpi-label">Distance</span>
                  <strong className="live-big-val">{liveKm.toFixed(2)} km</strong>
                </div>
                <div>
                  <span className="kpi-label">Time</span>
                  <strong className="live-big-val">{formatLiveTimer(liveSec)}</strong>
                </div>
                <div>
                  <span className="kpi-label">Speed / Avg</span>
                  <strong className="live-big-val">{liveSpeedKmh || liveAvgSpd} km/h</strong>
                </div>
              </div>

              {liveLastCoords && (
                <div className="live-coords-line">
                  <Compass size={13} /> {liveLastCoords.lat}, {liveLastCoords.lon} (±
                  {liveLastCoords.acc}m)
                </div>
              )}

              <div className="export-action-row" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="ios-secondary-btn"
                  onClick={() => setLivePaused((p) => !p)}
                >
                  {livePaused ? <Play size={15} /> : <Pause size={15} />}
                  {livePaused ? 'Resume' : 'Pause'}
                </button>
                <button
                  type="button"
                  className="ios-danger-solid-btn"
                  onClick={handleStopAndSaveLive}
                >
                  <Square size={14} /> Stop &amp; Save
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
