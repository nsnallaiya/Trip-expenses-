import { useEffect, useRef, useState } from 'react';
import {
  Camera,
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
  formatDuration,
  haversineKm,
  round1,
} from '../journeyEngine';
import type { JourneyAnalytics, JourneyEntry, JourneyGpsPoint, Trip } from '../types';

interface JourneyTabProps {
  trip: Trip | null;
  analytics: JourneyAnalytics | null;
  entries: JourneyEntry[];
  onAddEntry: () => void;
  onEditEntry: (entry: JourneyEntry) => void;
  onQuickSaveEntry: (payload: Omit<JourneyEntry, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onRecalculateRoadDistances: () => Promise<void>;
  onExportJourneyCSV: () => void;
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
        {/* Subtle coordinate grid */}
        <line x1={pad} y1={height / 2} x2={width - pad} y2={height / 2} stroke="#E5E5EA" strokeDasharray="3 4" />
        <line x1={width / 2} y1={pad} x2={width / 2} y2={height - pad} stroke="#E5E5EA" strokeDasharray="3 4" />

        {/* Path */}
        <path
          d={pathD}
          fill="none"
          stroke="url(#nsnRouteGrad)"
          strokeWidth={3.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Points */}
        {mapped.map((pt, idx) => {
          const isStart = idx === 0;
          const isEnd = idx === mapped.length - 1;
          const fill = isStart ? '#34C759' : isEnd ? '#FF3B30' : '#007AFF';
          return (
            <g key={pt.id}>
              <circle cx={pt.x} cy={pt.y} r={isStart || isEnd ? 6.5 : 4.5} fill={fill} stroke="#fff" strokeWidth={2} />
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

function MileageTrendChart({ entries }: { entries: JourneyEntry[] }) {
  const valid = entries.filter((e) => e.mileageKmpl && e.mileageKmpl > 0);
  if (valid.length === 0) return null;

  const maxKmpl = Math.max(...valid.map((e) => e.mileageKmpl || 0), 1);

  return (
    <div className="mileage-bars">
      {valid.map((e) => {
        const kmpl = e.mileageKmpl || 0;
        const pct = Math.min(100, (kmpl / maxKmpl) * 100);
        const color = kmpl >= 13 ? '#34C759' : kmpl >= 10 ? '#007AFF' : '#FF9500';
        return (
          <div key={e.id} className="breakdown-item">
            <div className="breakdown-top">
              <span className="breakdown-name truncate">{e.label}</span>
              <span className="breakdown-amt">
                {kmpl.toFixed(1)} km/L
                {e.avgSpeedKmh ? <small> · {e.avgSpeedKmh} km/h</small> : null}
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
  entries,
  onAddEntry,
  onEditEntry,
  onQuickSaveEntry,
  onRecalculateRoadDistances,
  onExportJourneyCSV,
}: JourneyTabProps) {
  const [quickBusy, setQuickBusy] = useState<boolean>(false);
  const [recalcBusy, setRecalcBusy] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>('');

  // Live Foreground GPS Tracker state
  const [liveActive, setLiveActive] = useState<boolean>(false);
  const [livePaused, setLivePaused] = useState<boolean>(false);
  const [liveKm, setLiveKm] = useState<number>(0);
  const [liveSec, setLiveSec] = useState<number>(0);
  const [liveSpeedKmh, setLiveSpeedKmh] = useState<number>(0);
  const [liveLastCoords, setLiveLastCoords] = useState<{ lat: number; lon: number; acc: number } | null>(null);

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
          <p>Create or select a trip first to track journey distance, mileage, and GPS coordinates.</p>
        </div>
      </div>
    );
  }

  const tripEntries = entries
    .filter((e) => e.tripId === trip.id)
    .sort((a, b) => `${b.date} ${b.time} ${b.createdAt}`.localeCompare(`${a.date} ${a.time} ${a.createdAt}`));

  const chronoEntries = [...tripEntries].reverse();
  const lastGpsEntry =
    [...chronoEntries].reverse().find((e) => typeof e.lat === 'number' && typeof e.lon === 'number') ||
    null;

  const flash = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(''), 3500);
  };

  const handleQuickCheckpoint = async () => {
    setQuickBusy(true);
    try {
      const pt = await captureCurrentGpsCheckpoint();
      let gpsDistanceKm: number | undefined;
      let gpsDistanceMode: 'road' | 'direct' | undefined;

      if (lastGpsEntry && typeof lastGpsEntry.lat === 'number' && typeof lastGpsEntry.lon === 'number') {
        const leg = await calculateGpsLegDistance(
          lastGpsEntry.lat,
          lastGpsEntry.lon,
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
        label: pt.place || `GPS Stop #${analytics.gpsPoints.length + 1}`,
        source: 'gps_checkpoint',
        isCumulative: false,
        distanceKm: gpsDistanceKm && gpsDistanceKm > 0 ? gpsDistanceKm : undefined,
        gpsDistanceKm,
        gpsDistanceMode,
        lat: pt.lat,
        lon: pt.lon,
        accuracyM: pt.accuracyM,
        place: pt.place,
      });

      flash(
        gpsDistanceKm
          ? `Checkpoint saved · +${gpsDistanceKm} km (${gpsDistanceMode})`
          : 'Starting GPS checkpoint saved'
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

        // Filter out noisy low-accuracy fixes (>60m) and stationary jitter (<20m)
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
      onQuickSaveEntry({
        tripId: trip.id,
        date: getNowDateStr(),
        time: getNowTimeStr(),
        label: `Live GPS Drive (${finalKm} km)`,
        source: 'gps_live',
        isCumulative: false,
        distanceKm: finalKm > 0 ? finalKm : undefined,
        gpsDistanceKm: finalKm > 0 ? finalKm : undefined,
        gpsDistanceMode: 'direct',
        durationMin,
        avgSpeedKmh: avgSpd,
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

  const sourceBadge = (s: JourneyEntry['source']) => {
    if (s === 'ocr_photo') return '📷 OCR';
    if (s === 'gps_live') return '🛰️ Live GPS';
    if (s === 'gps_checkpoint') return '📍 GPS Stop';
    if (s === 'paste_text') return '📋 Text';
    return '✍️ Manual';
  };

  return (
    <div className="page-content">
      {statusMsg && <div className="ios-toast">{statusMsg}</div>}

      {/* Journey Hero Telemetry Card */}
      <div className="hero-wallet-card">
        <div className="hero-top-row">
          <span className="hero-trip-pill">
            <Gauge size={14} /> Journey & Mileage
          </span>
          <span className="journey-source-chip">{analytics.distanceSourceLabel}</span>
        </div>

        <div className="journey-hero-grid">
          <div>
            <span className="hero-amount-label">Total Distance</span>
            <div className="hero-amount-value">
              {analytics.totalDistanceKm > 0 ? `${analytics.totalDistanceKm} km` : '0 km'}
            </div>
          </div>
          <div className="journey-mileage-callout">
            <span className="hero-amount-label">Avg Mileage</span>
            <div className="journey-mileage-val">
              {analytics.weightedMileageKmpl ? `${analytics.weightedMileageKmpl} km/L` : '—'}
            </div>
            {analytics.weightedL100 && (
              <span className="journey-l100-sub">{analytics.weightedL100} L/100km</span>
            )}
          </div>
        </div>

        <div className="hero-stats-strip">
          <div className="hero-stat-cell">
            <Gauge size={14} />
            <div>
              <div className="hero-stat-val">
                {analytics.weightedAvgSpeedKmh ? `${analytics.weightedAvgSpeedKmh} km/h` : '—'}
              </div>
              <div className="hero-stat-lbl">Avg Speed</div>
            </div>
          </div>
          <div className="hero-stat-cell">
            <Clock size={14} />
            <div>
              <div className="hero-stat-val">{formatDuration(analytics.totalDurationMin)}</div>
              <div className="hero-stat-lbl">Drive Time</div>
            </div>
          </div>
          <div className="hero-stat-cell">
            <Fuel size={14} />
            <div>
              <div className="hero-stat-val">
                {analytics.estimatedFuelLitres ? `${analytics.estimatedFuelLitres} L` : '—'}
              </div>
              <div className="hero-stat-lbl">Est. Fuel</div>
            </div>
          </div>
        </div>

        {(analytics.fuelCostPerKm !== null || analytics.tripCostPerKm !== null) && (
          <div className="journey-cost-strip">
            {analytics.fuelCostPerKm !== null && (
              <span>
                Fuel Cost: <strong>{formatINR(analytics.fuelCostPerKm, true)}/km</strong>
              </span>
            )}
            {analytics.tripCostPerKm !== null && (
              <span>
                Total Trip: <strong>{formatINR(analytics.tripCostPerKm, true)}/km</strong>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Primary Action Buttons */}
      <div className="journey-action-row">
        <button type="button" className="ios-primary-btn" onClick={onAddEntry}>
          <Camera size={17} /> Scan Cluster / Add
        </button>
        <button
          type="button"
          className="ios-secondary-btn"
          disabled={quickBusy}
          onClick={() => void handleQuickCheckpoint()}
        >
          <Navigation size={16} /> {quickBusy ? 'Locating...' : 'Log GPS Stop'}
        </button>
      </div>

      {/* Live Foreground GPS Tracker */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>LIVE GPS DRIVE TRACKER (NO API KEY)</span>
        </div>
        <div className="ios-card padded">
          {!liveActive ? (
            <div className="live-idle-row">
              <div>
                <div className="live-idle-title">Track a drive live with iPhone GPS</div>
                <div className="live-idle-sub">
                  Keep screen open while live-tracking, or use GPS Stops / Cluster Scan for locked highway drives.
                </div>
              </div>
              <button type="button" className="ios-primary-btn compact-btn" onClick={handleStartLive}>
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
                  <strong className="live-big-val">
                    {liveSpeedKmh || liveAvgSpd} km/h
                  </strong>
                </div>
              </div>

              {liveLastCoords && (
                <div className="live-coords-line">
                  <Compass size={13} /> {liveLastCoords.lat}, {liveLastCoords.lon} (±{liveLastCoords.acc}m)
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
                  <span className={`route-dot ${idx === 0 ? 'start' : idx === analytics.gpsPoints.length - 1 ? 'end' : ''}`} />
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

      {/* Leg-by-Leg Mileage & Speed Chart */}
      {chronoEntries.some((e) => e.mileageKmpl && e.mileageKmpl > 0) && (
        <div className="ios-section">
          <div className="ios-section-header">
            <span>MILEAGE & SPEED BY LEG</span>
          </div>
          <div className="ios-card padded">
            <MileageTrendChart entries={chronoEntries} />
          </div>
        </div>
      )}

      {/* Journey Timeline */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>JOURNEY LOGS ({tripEntries.length})</span>
          {tripEntries.length > 0 && (
            <button type="button" className="ios-link-btn" onClick={onExportJourneyCSV}>
              <Download size={13} /> CSV
            </button>
          )}
        </div>

        {tripEntries.length === 0 ? (
          <div className="ios-card padded empty-state-mini">
            <p>
              No journey logs yet. Tap <strong>Scan Cluster / Add</strong> to read your car's
              dashboard photo, or tap <strong>Log GPS Stop</strong> at your starting point.
            </p>
          </div>
        ) : (
          <div className="ios-grouped-card">
            {tripEntries.map((item) => (
              <button
                key={item.id}
                type="button"
                className="journey-row-btn"
                onClick={() => onEditEntry(item)}
              >
                <div className="journey-row-top">
                  <div className="journey-row-title-wrap">
                    <span className="journey-row-title">{item.label}</span>
                    <span className="journey-badge">{sourceBadge(item.source)}</span>
                  </div>
                  <strong className="journey-row-km">
                    {item.distanceKm !== undefined
                      ? `${item.distanceKm} km`
                      : item.odometerKm !== undefined
                      ? `${item.odometerKm} odo`
                      : 'GPS Pin'}
                  </strong>
                </div>

                <div className="journey-pills-line">
                  {item.mileageKmpl !== undefined && (
                    <span className="j-metric-pill green">
                      ⛽ {item.mileageKmpl} km/L
                      {item.consumptionL100 ? ` (${item.consumptionL100} L/100)` : ''}
                    </span>
                  )}
                  {item.avgSpeedKmh !== undefined && (
                    <span className="j-metric-pill blue">⚡ {item.avgSpeedKmh} km/h</span>
                  )}
                  {item.durationMin !== undefined && (
                    <span className="j-metric-pill">⏱ {formatDuration(item.durationMin)}</span>
                  )}
                  {item.fuelUsedLitres !== undefined && (
                    <span className="j-metric-pill">💧 {item.fuelUsedLitres} L</span>
                  )}
                  {item.ambientTempC !== undefined && (
                    <span className="j-metric-pill">🌡️ {item.ambientTempC}°C</span>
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
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
