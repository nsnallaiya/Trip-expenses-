import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Clock,
  Compass,
  Download,
  ExternalLink,
  Fuel,
  Gauge,
  MapPin,
  Navigation,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Square,
} from 'lucide-react';
import {
  formatDisplayTime,
  formatINR,
  formatShortDate,
  getNowDateStr,
  getNowTimeStr,
} from '../engine';
import {
  calculateGpsLegDistance,
  captureCurrentGpsCheckpoint,
  DRIVING_CONDITION_META,
  formatDuration,
  haversineKm,
  round1,
  round2,
} from '../journeyEngine';
import type {
  ComputedJourneyLeg,
  JourneyAnalytics,
  JourneyEntry,
  JourneyGpsPoint,
  Trip,
} from '../types';

interface JourneyTabProps {
  trip: Trip | null;
  analytics: JourneyAnalytics | null;
  onAddEntry: () => void;
  onEditEntry: (entry: JourneyEntry) => void;
  onQuickSaveEntry: (payload: Omit<JourneyEntry, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onRecalculateRoadDistances: () => Promise<void>;
  onExportJourneyCSV: () => void;
  onExportJourneyGPX: () => void;
}

function RouteSvgMap({ points }: { points: JourneyGpsPoint[] }) {
  if (points.length < 2) return null;

  const width = 320;
  const height = 152;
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

function MileageAndCostChart({ legs }: { legs: ComputedJourneyLeg[] }) {
  const valid = legs.filter((l) => l.effectiveKmpl !== null);
  if (valid.length === 0) return null;

  const maxKmpl = Math.max(...valid.map((l) => l.effectiveKmpl || 0), 1);

  return (
    <div className="mileage-bars">
      {valid.map((leg) => {
        const kmpl = leg.effectiveKmpl || 0;
        const pct = Math.min(100, (kmpl / maxKmpl) * 100);
        const color = kmpl >= 13 ? '#34C759' : kmpl >= 10 ? '#007AFF' : '#FF9500';
        return (
          <div key={leg.entry.id} className="breakdown-item">
            <div className="breakdown-top">
              <span className="breakdown-name truncate">{leg.entry.label}</span>
              <span className="breakdown-amt">
                {kmpl.toFixed(2)} km/L
                {leg.runningFuelCostPerKm !== null && (
                  <small> · {formatINR(leg.runningFuelCostPerKm, true)}/km</small>
                )}
              </span>
            </div>
            <div className="mini-bar-track">
              <div className="mini-bar-fill" style={{ width: `${pct}%`, backgroundColor: color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function JourneyTab({
  trip,
  analytics,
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

  if (!trip || !analytics) {
    return (
      <div className="page-content">
        <div className="ios-card padded empty-state-mini">
          <p>
            Create or select a trip first to record incremental odometer readings, GPS checkpoints,
            mileage, and cost per km.
          </p>
        </div>
      </div>
    );
  }

  const legsNewestFirst = [...analytics.legs].reverse();
  const lastGpsLeg =
    [...analytics.legs]
      .reverse()
      .find((l) => typeof l.entry.lat === 'number' && typeof l.entry.lon === 'number') || null;

  const flash = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(''), 3500);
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
        place: pt.place,
      });

      flash(
        gpsDistanceKm
          ? `GPS Stop saved · +${gpsDistanceKm} km (${gpsDistanceMode}) — tap it to add Odometer & L/100km`
          : 'Starting GPS Stop saved — tap it to add Odometer reading'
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
      flash('Updated road distances via OpenStreetMap');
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

  return (
    <div className="page-content">
      {statusMsg && <div className="ios-toast">{statusMsg}</div>}

      {/* Journey Hero Telemetry & Cost/km Card */}
      <div className="hero-wallet-card">
        <div className="hero-top-row">
          <span className="hero-trip-pill">
            <Gauge size={14} /> Odometer & Mileage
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
              <div className="hero-stat-lbl">Avg Speed</div>
            </div>
          </div>
          <div className="hero-stat-cell">
            <Clock size={14} />
            <div>
              <div className="hero-stat-val">{formatDuration(analytics.totalDrivingMin)}</div>
              <div className="hero-stat-lbl">
                {analytics.totalBreakMin > 0
                  ? `Drive (+${formatDuration(analytics.totalBreakMin)} halt)`
                  : 'Total Time'}
              </div>
            </div>
          </div>
          <div className="hero-stat-cell">
            <Fuel size={14} />
            <div>
              <div className="hero-stat-val">
                {analytics.estimatedFuelLitres !== null ? `${analytics.estimatedFuelLitres} L` : '—'}
              </div>
              <div className="hero-stat-lbl">
                {analytics.estimatedFuelCostInr !== null
                  ? formatINR(analytics.estimatedFuelCostInr)
                  : 'Est. Fuel'}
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
          {analytics.actualFuelCostPerKm !== null ? (
            <span>
              Actual Bills: <strong>{formatINR(analytics.actualFuelCostPerKm, true)}/km</strong>
            </span>
          ) : analytics.tripCostPerKm !== null ? (
            <span>
              All-In Trip: <strong>{formatINR(analytics.tripCostPerKm, true)}/km</strong>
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
          <Plus size={17} /> Log Odometer & Fuel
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

      {/* Cost/km Benchmark Comparison Strip (Commercial Fleet Best Practice) */}
      {(analytics.runningFuelCostPerKm !== null ||
        analytics.actualFuelCostPerKm !== null ||
        analytics.tripCostPerKm !== null) && (
        <div className="kpi-grid" style={{ marginTop: 14 }}>
          <div className="kpi-card">
            <span className="kpi-label">Running Fuel / km</span>
            <strong className="kpi-value" style={{ color: '#167934' }}>
              {analytics.runningFuelCostPerKm !== null
                ? formatINR(analytics.runningFuelCostPerKm, true)
                : '—'}
            </strong>
            <span className="kpi-sub">
              {analytics.currentL100 !== null && analytics.latestFuelPrice !== null
                ? `${analytics.currentL100} L/100 × ₹${analytics.latestFuelPrice}`
                : 'From cluster L/100km'}
            </span>
          </div>

          <div className="kpi-card">
            <span className="kpi-label">All-In Trip / km</span>
            <strong className="kpi-value">
              {analytics.tripCostPerKm !== null ? formatINR(analytics.tripCostPerKm, true) : '—'}
            </strong>
            <span className="kpi-sub">
              {analytics.actualFuelCostPerKm !== null
                ? `Fuel bills: ${formatINR(analytics.actualFuelCostPerKm, true)}/km`
                : 'All trip expenses ÷ km'}
            </span>
          </div>
        </div>
      )}

      {/* Incremental Checkpoints & Between-Places Timeline */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>CHECKPOINTS & LEG PROGRESS ({analytics.entryCount})</span>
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
              Start by tapping <strong>Log Odometer & Fuel</strong> at your origin to record your
              starting odometer, GPS position, time, and petrol price. Log each stop along the way
              to see leg speed, km/L, and ₹/km automatically.
            </p>
          </div>
        ) : (
          <div className="ios-grouped-card">
            {legsNewestFirst.map((leg) => {
              const item = leg.entry;
              const condMeta = item.drivingCondition
                ? DRIVING_CONDITION_META[item.drivingCondition]
                : null;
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
                      {item.isRefuelStop && <span className="journey-badge">⛽ Refuel</span>}
                    </div>
                    <strong className="journey-row-km">
                      {item.odometerKm !== undefined
                        ? `${item.odometerKm.toLocaleString('en-IN')} km`
                        : leg.legDistanceKm > 0
                        ? `+${leg.legDistanceKm} km`
                        : 'GPS Pin'}
                    </strong>
                  </div>

                  {/* Leg Delta Banner (Between Previous Place and This Place) */}
                  {leg.index > 0 && (
                    <div className="leg-delta-bar">
                      <span>
                        From <strong>{leg.prevLabel}</strong>:{' '}
                        <strong>+{leg.legDistanceKm} km</strong>
                        {leg.legElapsedMin > 0 && ` · ${formatDuration(leg.legDrivingMin)}`}
                        {leg.legAvgSpeedKmh !== null && ` · ${leg.legAvgSpeedKmh} km/h`}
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

                  {/* Fuel & Cost/km Pills */}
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
                    {leg.cumulativeDistanceKm > 0 && (
                      <span className="j-metric-pill blue">
                        Total {leg.cumulativeDistanceKm} km
                      </span>
                    )}
                    {leg.cumulativeFuelLitres !== null && (
                      <span className="j-metric-pill">
                        💧 ~{leg.cumulativeFuelLitres} L
                        {leg.cumulativeFuelCostInr !== null
                          ? ` (${formatINR(leg.cumulativeFuelCostInr)})`
                          : ''}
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

      {/* Remaining Trip Fuel & Cost Estimator (Fuelio / Road Trip MPG Best Practice) */}
      {analytics.currentKmpl !== null && analytics.latestFuelPrice !== null && (
        <div className="ios-section">
          <div className="ios-section-header">
            <span>REMAINING TRIP COST ESTIMATOR</span>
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

      {/* GPS Route & Distance Plotter */}
      {analytics.gpsPoints.length >= 2 && (
        <div className="ios-section">
          <div className="ios-section-header">
            <span>GPS ROUTE PROGRESS ({analytics.gpsTotalKm} KM)</span>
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
                      {pt.legKm ? ` · +${pt.legKm} km (${pt.legMode || 'direct'})` : ' · Origin'}
                    </div>
                  </div>
                  <a
                    href={`https://maps.apple.com/?ll=${pt.lat},${pt.lon}&q=${encodeURIComponent(
                      pt.place || pt.label
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="ios-mini-btn primary"
                    aria-label="Open in Maps"
                  >
                    <ExternalLink size={12} /> Map
                  </a>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mileage & Cost/km Trend Chart */}
      {analytics.legs.some((l) => l.effectiveKmpl !== null) && (
        <div className="ios-section">
          <div className="ios-section-header">
            <span>MILEAGE & COST/KM BY CHECKPOINT</span>
          </div>
          <div className="ios-card padded">
            <MileageAndCostChart legs={analytics.legs} />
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
                  <Square size={14} /> Stop & Save
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
