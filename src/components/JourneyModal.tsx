import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Calendar,
  Clock,
  CloudSun,
  Compass,
  Fuel,
  Gauge,
  MapPin,
  Mountain,
  Navigation,
  Trash2,
  X,
} from 'lucide-react';
import { TRIP_PHASE_META } from '../defaults';
import { formatINR, getNowDateStr, getNowTimeStr } from '../engine';
import {
  calcFuelCostPerKm,
  calculateGpsLegDistance,
  captureCurrentGpsCheckpoint,
  decodeWmoWeather,
  diffMinutes,
  DRIVING_CONDITION_META,
  formatDuration,
  kmplToL100,
  l100ToKmpl,
  round1,
  round2,
} from '../journeyEngine';
import type {
  DrivingCondition,
  JourneyEntry,
  PayerItem,
  PaymentModeItem,
  TripPhase,
} from '../types';

export interface RefuelExpenseSync {
  amount: number;
  payerId: string;
  paymentModeId: string;
  title: string;
  date: string;
  time: string;
  place?: string;
  notes?: string;
}

interface JourneyModalProps {
  tripId: string;
  entry: JourneyEntry | null;
  prevEntry: JourneyEntry | null;
  firstOdoKm: number | null;
  lastFuelPrice: number | null;
  payers: PayerItem[];
  paymentModes: PaymentModeItem[];
  onClose: () => void;
  onSave: (
    payload: Omit<JourneyEntry, 'id' | 'createdAt' | 'updatedAt'>,
    existingId?: string,
    refuelSync?: RefuelExpenseSync
  ) => void;
  onDelete?: (id: string) => void;
}

const CONDITIONS: DrivingCondition[] = ['highway', 'city', 'ghat', 'mixed'];
const PHASES: TripPhase[] = ['outbound', 'local', 'return'];

export function JourneyModal({
  tripId,
  entry,
  prevEntry,
  firstOdoKm,
  lastFuelPrice,
  payers,
  paymentModes,
  onClose,
  onSave,
  onDelete,
}: JourneyModalProps) {
  const isEdit = Boolean(entry);
  const isFirstStop = !isEdit && !prevEntry;

  const [odometerKm, setOdometerKm] = useState<string>(
    entry?.odometerKm !== undefined ? String(entry.odometerKm) : ''
  );
  const [label, setLabel] = useState<string>(entry?.label || '');
  const [date, setDate] = useState<string>(entry?.date || getNowDateStr());
  const [time, setTime] = useState<string>(entry?.time || getNowTimeStr());
  const [breakMin, setBreakMin] = useState<string>(
    entry?.breakMin !== undefined && entry.breakMin > 0 ? String(entry.breakMin) : ''
  );

  // Cumulative fuel consumption up to now (L/100km) <-> km/L
  const [consumptionL100, setConsumptionL100] = useState<string>(
    entry?.consumptionL100 !== undefined ? String(entry.consumptionL100) : ''
  );
  const [mileageKmpl, setMileageKmpl] = useState<string>(
    entry?.mileageKmpl !== undefined
      ? String(entry.mileageKmpl)
      : entry?.consumptionL100
      ? String(l100ToKmpl(entry.consumptionL100))
      : ''
  );

  // Auto carry-forward petrol price per litre
  const [fuelPrice, setFuelPrice] = useState<string>(
    entry?.fuelPricePerLitre !== undefined
      ? String(entry.fuelPricePerLitre)
      : lastFuelPrice !== null
      ? String(lastFuelPrice)
      : ''
  );

  const [drivingCondition, setDrivingCondition] = useState<DrivingCondition>(
    entry?.drivingCondition || 'highway'
  );
  const [phase, setPhase] = useState<TripPhase>(
    entry?.phase || prevEntry?.phase || 'outbound'
  );
  const [isRefuelStop, setIsRefuelStop] = useState<boolean>(entry?.isRefuelStop ?? false);
  const [isFullTank, setIsFullTank] = useState<boolean>(entry?.isFullTank ?? false);
  const [refuelLitres, setRefuelLitres] = useState<string>(
    entry?.refuelLitres !== undefined ? String(entry.refuelLitres) : ''
  );

  // 1-Tap Refuel Sync to Expenses
  const [syncToExpenses, setSyncToExpenses] = useState<boolean>(false);
  const [syncPayerId, setSyncPayerId] = useState<string>(payers[0]?.id || 'payer_me');
  const [syncModeId, setSyncModeId] = useState<string>(paymentModes[0]?.id || 'pm_upi');

  // GPS, Elevation & Auto Weather Stamp
  const [lat, setLat] = useState<string>(entry?.lat !== undefined ? String(entry.lat) : '');
  const [lon, setLon] = useState<string>(entry?.lon !== undefined ? String(entry.lon) : '');
  const [accuracyM, setAccuracyM] = useState<number | undefined>(entry?.accuracyM);
  const [elevationM, setElevationM] = useState<string>(
    entry?.elevationM !== undefined ? String(entry.elevationM) : ''
  );
  const [elevationSource, setElevationSource] = useState<'gps' | 'dem' | undefined>(
    entry?.elevationSource
  );
  const [weatherTempC, setWeatherTempC] = useState<string>(
    entry?.weatherTempC !== undefined ? String(entry.weatherTempC) : ''
  );
  const [weatherCode, setWeatherCode] = useState<number | undefined>(entry?.weatherCode);
  const [weatherDesc, setWeatherDesc] = useState<string>(entry?.weatherDesc || '');
  const [weatherWindKmh, setWeatherWindKmh] = useState<number | undefined>(entry?.weatherWindKmh);

  const [gpsDistanceKm, setGpsDistanceKm] = useState<number | undefined>(entry?.gpsDistanceKm);
  const [gpsDistanceMode, setGpsDistanceMode] = useState<'road' | 'direct' | undefined>(
    entry?.gpsDistanceMode
  );
  const [place, setPlace] = useState<string>(entry?.place || '');
  const [notes, setNotes] = useState<string>(entry?.notes || '');

  const [gpsLoading, setGpsLoading] = useState<boolean>(false);
  const [gpsStatus, setGpsStatus] = useState<string>('');
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const handleL100Change = (val: string) => {
    setConsumptionL100(val);
    const n = parseFloat(val);
    if (Number.isFinite(n) && n > 0) {
      setMileageKmpl(String(l100ToKmpl(n)));
    } else if (!val.trim()) {
      setMileageKmpl('');
    }
  };

  const handleKmplChange = (val: string) => {
    setMileageKmpl(val);
    const n = parseFloat(val);
    if (Number.isFinite(n) && n > 0) {
      setConsumptionL100(String(kmplToL100(n)));
    } else if (!val.trim()) {
      setConsumptionL100('');
    }
  };

  const livePreview = useMemo(() => {
    const odoVal = parseFloat(odometerKm);
    const hasOdo = Number.isFinite(odoVal) && odoVal > 0;
    const prevOdo = prevEntry?.odometerKm;

    let legKm: number | null = null;
    let odoLowerWarning = false;
    if (hasOdo && typeof prevOdo === 'number' && prevOdo > 0) {
      const diff = round1(odoVal - prevOdo);
      if (diff < 0) odoLowerWarning = true;
      else legKm = diff;
    }

    const baseStartOdo = firstOdoKm ?? prevOdo ?? null;
    const cumKm =
      hasOdo && baseStartOdo !== null && odoVal >= baseStartOdo
        ? round1(odoVal - baseStartOdo)
        : legKm;

    const elapsedMin = prevEntry
      ? diffMinutes(prevEntry.date, prevEntry.time, date, time)
      : 0;
    const brk = parseInt(breakMin, 10);
    const safeBreak = Number.isFinite(brk) && brk > 0 ? brk : 0;
    const drivingMin =
      elapsedMin > 0 ? Math.max(1, elapsedMin - Math.min(safeBreak, elapsedMin - 1)) : 0;

    const legSpeed =
      legKm !== null && legKm > 0 && drivingMin > 0
        ? round1(legKm / (drivingMin / 60))
        : null;

    const l100Val = parseFloat(consumptionL100);
    const kmplVal = Number.isFinite(l100Val) && l100Val > 0 ? l100ToKmpl(l100Val) : null;
    const priceVal = parseFloat(fuelPrice);
    const costPerKm = calcFuelCostPerKm(
      Number.isFinite(l100Val) ? l100Val : null,
      Number.isFinite(priceVal) ? priceVal : null
    );

    const estCumFuel =
      cumKm !== null && cumKm > 0 && Number.isFinite(l100Val) && l100Val > 0
        ? round2((cumKm * l100Val) / 100)
        : null;
    const estCumCost =
      estCumFuel !== null && Number.isFinite(priceVal) && priceVal > 0
        ? round2(estCumFuel * priceVal)
        : null;

    const litVal = parseFloat(refuelLitres);
    const refuelBillInr =
      Number.isFinite(litVal) && litVal > 0 && Number.isFinite(priceVal) && priceVal > 0
        ? round2(litVal * priceVal)
        : null;

    return {
      legKm,
      cumKm,
      odoLowerWarning,
      elapsedMin,
      drivingMin,
      legSpeed,
      kmplVal,
      costPerKm,
      estCumFuel,
      estCumCost,
      refuelBillInr,
    };
  }, [
    odometerKm,
    prevEntry,
    firstOdoKm,
    date,
    time,
    breakMin,
    consumptionL100,
    fuelPrice,
    refuelLitres,
  ]);

  const handleCaptureGps = async () => {
    setGpsLoading(true);
    setGpsStatus('Acquiring GPS, Elevation & Weather...');
    try {
      const pt = await captureCurrentGpsCheckpoint();
      setLat(String(pt.lat));
      setLon(String(pt.lon));
      setAccuracyM(pt.accuracyM);
      if (pt.elevationM !== undefined) {
        setElevationM(String(pt.elevationM));
        setElevationSource(pt.elevationSource);
      }
      if (pt.weatherTempC !== undefined) setWeatherTempC(String(pt.weatherTempC));
      if (pt.weatherCode !== undefined) setWeatherCode(pt.weatherCode);
      if (pt.weatherDesc) setWeatherDesc(pt.weatherDesc);
      if (pt.weatherWindKmh !== undefined) setWeatherWindKmh(pt.weatherWindKmh);
      if (pt.place) {
        if (!place.trim()) setPlace(pt.place);
        if (!label.trim()) setLabel(pt.place);
      }

      const envBits = [
        pt.elevationM !== undefined ? `${pt.elevationM}m` : '',
        pt.weatherTempC !== undefined
          ? `${pt.weatherTempC}°C ${pt.weatherDesc || ''}`.trim()
          : '',
      ]
        .filter(Boolean)
        .join(' · ');

      if (
        prevEntry &&
        prevEntry.id !== entry?.id &&
        typeof prevEntry.lat === 'number' &&
        typeof prevEntry.lon === 'number'
      ) {
        setGpsStatus('Calculating road distance from previous stop...');
        const leg = await calculateGpsLegDistance(
          prevEntry.lat,
          prevEntry.lon,
          pt.lat,
          pt.lon
        );
        setGpsDistanceKm(leg.distanceKm);
        setGpsDistanceMode(leg.mode);
        setGpsStatus(
          `GPS locked · +${leg.distanceKm} km (${leg.mode})${envBits ? ` · ${envBits}` : ''}`
        );
      } else {
        setGpsStatus(
          `GPS locked (±${pt.accuracyM}m)${envBits ? ` · ${envBits}` : ''}${
            pt.place ? ` · ${pt.place}` : ''
          }`
        );
      }
    } catch (err) {
      setGpsStatus(err instanceof Error ? err.message : 'Unable to fetch GPS coordinates.');
    } finally {
      setGpsLoading(false);
    }
  };

  const submitCheckpoint = () => {
    const parsedOdo = parseFloat(odometerKm);
    const parsedLat = parseFloat(lat);
    const parsedLon = parseFloat(lon);
    const parsedL100 = parseFloat(consumptionL100);
    const parsedKmpl = parseFloat(mileageKmpl);
    const parsedPrice = parseFloat(fuelPrice);
    const parsedBreak = parseInt(breakMin, 10);
    const parsedRefuel = parseFloat(refuelLitres);
    const parsedElev = parseFloat(elevationM);
    const parsedTemp = parseFloat(weatherTempC);

    const hasOdo = Number.isFinite(parsedOdo) && parsedOdo > 0;
    const hasGps = Number.isFinite(parsedLat) && Number.isFinite(parsedLon);

    if (!hasOdo && !hasGps) {
      setErrorMsg('Please enter your Odometer reading (km) or capture GPS coordinates.');
      return;
    }

    const finalL100 =
      Number.isFinite(parsedL100) && parsedL100 > 0
        ? round2(parsedL100)
        : Number.isFinite(parsedKmpl) && parsedKmpl > 0
        ? kmplToL100(parsedKmpl)
        : undefined;

    const finalKmpl =
      finalL100 !== undefined
        ? l100ToKmpl(finalL100)
        : Number.isFinite(parsedKmpl) && parsedKmpl > 0
        ? round2(parsedKmpl)
        : undefined;

    const finalLabel =
      label.trim() ||
      place.trim() ||
      (isFirstStop ? 'Trip Start' : `Checkpoint (${hasOdo ? `${Math.round(parsedOdo)} km` : time})`);

    let refuelSyncPayload: RefuelExpenseSync | undefined;
    if (
      !isEdit &&
      isRefuelStop &&
      syncToExpenses &&
      livePreview.refuelBillInr !== null &&
      livePreview.refuelBillInr > 0
    ) {
      refuelSyncPayload = {
        amount: livePreview.refuelBillInr,
        payerId: syncPayerId,
        paymentModeId: syncModeId,
        title: `${isFullTank ? 'Full Tank Refuel' : 'Fuel Refuel'} (${parsedRefuel} L @ ₹${parsedPrice}/L)`,
        date: date || getNowDateStr(),
        time: time || getNowTimeStr(),
        place: place.trim() || undefined,
        notes: hasOdo ? `Synced from Journey · Odo ${round1(parsedOdo)} km` : 'Synced from Journey',
      };
    }

    onSave(
      {
        tripId,
        date: date || getNowDateStr(),
        time: time || getNowTimeStr(),
        label: finalLabel,
        source: hasOdo ? 'odometer_checkpoint' : 'gps_checkpoint',
        odometerKm: hasOdo ? round1(parsedOdo) : undefined,
        consumptionL100: finalL100,
        mileageKmpl: finalKmpl,
        fuelPricePerLitre:
          Number.isFinite(parsedPrice) && parsedPrice > 0 ? round2(parsedPrice) : undefined,
        breakMin:
          Number.isFinite(parsedBreak) && parsedBreak > 0 ? parsedBreak : undefined,
        drivingCondition,
        phase,
        isRefuelStop,
        isFullTank: isRefuelStop ? isFullTank : false,
        refuelLitres:
          isRefuelStop && Number.isFinite(parsedRefuel) && parsedRefuel > 0
            ? round2(parsedRefuel)
            : undefined,
        isCumulative: true,
        gpsDistanceKm,
        gpsDistanceMode,
        lat: hasGps ? Number(parsedLat.toFixed(6)) : undefined,
        lon: hasGps ? Number(parsedLon.toFixed(6)) : undefined,
        accuracyM,
        elevationM: Number.isFinite(parsedElev) ? Math.round(parsedElev) : undefined,
        elevationSource: Number.isFinite(parsedElev) ? elevationSource || 'dem' : undefined,
        weatherTempC: Number.isFinite(parsedTemp) ? round1(parsedTemp) : undefined,
        weatherCode,
        weatherDesc: weatherDesc.trim() || undefined,
        weatherWindKmh,
        place: place.trim() || undefined,
        notes: notes.trim() || undefined,
      },
      entry?.id,
      refuelSyncPayload
    );
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submitCheckpoint();
  };

  const weatherBadge = weatherCode !== undefined ? decodeWmoWeather(weatherCode).emoji : '🌤️';

  return (
    <div className="ios-sheet-backdrop" onClick={onClose}>
      <div className="ios-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="ios-sheet-grabber" />
        <div className="ios-sheet-header">
          <button type="button" className="ios-text-btn" onClick={onClose}>
            Cancel
          </button>
          <h3>
            {isEdit
              ? 'Edit Checkpoint'
              : isFirstStop
              ? 'Start Odometer & GPS'
              : 'Log Journey Checkpoint'}
          </h3>
          <button type="button" className="ios-text-btn primary" onClick={submitCheckpoint}>
            Save
          </button>
        </div>

        <form className="ios-sheet-body" onSubmit={handleSubmit}>
          {/* Hero Odometer Input */}
          <div className="odo-hero-card">
            <div className="odo-hero-top">
              <span className="odo-hero-label">
                <Gauge size={14} /> TOTAL ODOMETER (KM)
              </span>
              {prevEntry?.odometerKm !== undefined && (
                <span className="odo-prev-pill">
                  Prev: {prevEntry.odometerKm.toLocaleString('en-IN')} km
                </span>
              )}
            </div>
            <div className="odo-input-row">
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                placeholder={
                  prevEntry?.odometerKm !== undefined
                    ? String(prevEntry.odometerKm + 50)
                    : 'e.g., 64120'
                }
                value={odometerKm}
                onChange={(e) => {
                  setOdometerKm(e.target.value);
                  setErrorMsg('');
                }}
                className="odo-hero-input"
                autoFocus={!isEdit}
              />
              <span className="odo-unit">km</span>
            </div>
            {livePreview.legKm !== null && (
              <div className="odo-delta-chip">
                +{livePreview.legKm} km from {prevEntry?.place || prevEntry?.label || 'last stop'}
                {livePreview.legSpeed !== null ? ` · ${livePreview.legSpeed} km/h` : ''}
              </div>
            )}
          </div>

          {livePreview.odoLowerWarning && (
            <div className="ios-warn-banner">
              <AlertTriangle size={15} />
              <span>
                Entered odometer is lower than previous reading ({prevEntry?.odometerKm} km).
                Double-check the digits.
              </span>
            </div>
          )}

          {errorMsg && <div className="ios-error-banner">{errorMsg}</div>}

          {/* Live Calculated Telemetry Preview Box */}
          {(livePreview.kmplVal !== null ||
            livePreview.costPerKm !== null ||
            livePreview.elapsedMin > 0) && (
            <div className="live-calc-box">
              <div className="live-calc-header">LIVE CALCULATIONS</div>
              <div className="live-calc-grid">
                <div>
                  <span className="live-calc-lbl">Mileage</span>
                  <strong>
                    {livePreview.kmplVal !== null ? `${livePreview.kmplVal} km/L` : '—'}
                  </strong>
                </div>
                <div>
                  <span className="live-calc-lbl">Fuel Cost / km</span>
                  <strong className="accent-green">
                    {livePreview.costPerKm !== null
                      ? `${formatINR(livePreview.costPerKm, true)}/km`
                      : '—'}
                  </strong>
                </div>
                <div>
                  <span className="live-calc-lbl">Leg Time / Speed</span>
                  <strong>
                    {livePreview.elapsedMin > 0
                      ? `${formatDuration(livePreview.drivingMin)}${
                          livePreview.legSpeed ? ` · ${livePreview.legSpeed} km/h` : ''
                        }`
                      : '—'}
                  </strong>
                </div>
              </div>
              {livePreview.estCumFuel !== null && (
                <div className="live-calc-foot">
                  Trip so far ({livePreview.cumKm} km): ~{livePreview.estCumFuel} L petrol
                  {livePreview.estCumCost !== null
                    ? ` (${formatINR(livePreview.estCumCost)})`
                    : ''}
                </div>
              )}
            </div>
          )}

          {/* Fuel Consumption & Petrol Price */}
          <div className="ios-form-section">
            <label className="ios-section-label">
              FUEL CONSUMPTION (UP TO NOW) &amp; PETROL RATE
            </label>
            <div className="ios-grouped-card">
              <div className="ios-field-row">
                <span className="ios-field-label icon-label">
                  <Fuel size={15} /> L / 100 km
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  placeholder="e.g., 9.0 (up to now)"
                  value={consumptionL100}
                  onChange={(e) => handleL100Change(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">Mileage (km/L)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  placeholder="Auto from L/100km"
                  value={mileageKmpl}
                  onChange={(e) => handleKmplChange(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">Petrol Price (₹ / L)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  placeholder="e.g., 102.60"
                  value={fuelPrice}
                  onChange={(e) => setFuelPrice(e.target.value)}
                  className="ios-field-input"
                />
              </div>
            </div>
          </div>

          {/* GPS Position, Elevation, Weather & Time */}
          <div className="ios-form-section">
            <label className="ios-section-label">GPS POSITION, ELEVATION, WEATHER &amp; TIME</label>
            <div className="ios-grouped-card">
              <div className="ios-field-row">
                <span className="ios-field-label icon-label">
                  <MapPin size={15} /> Place
                </span>
                <div className="ios-inline-actions">
                  <input
                    type="text"
                    placeholder="Town, highway, toll, hotel..."
                    value={place}
                    onChange={(e) => {
                      setPlace(e.target.value);
                      if (!label.trim()) setLabel(e.target.value);
                    }}
                    className="ios-field-input"
                  />
                  <button
                    type="button"
                    className="ios-mini-btn primary"
                    disabled={gpsLoading}
                    onClick={() => void handleCaptureGps()}
                  >
                    <Navigation size={12} />
                    {gpsLoading ? '...' : 'GPS'}
                  </button>
                </div>
              </div>

              {gpsStatus && <div className="ios-field-hint">{gpsStatus}</div>}

              <div className="ios-field-row">
                <span className="ios-field-label">Checkpoint Label</span>
                <input
                  type="text"
                  placeholder={isFirstStop ? 'e.g., Start · Coimbatore' : 'Optional stop label'}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label icon-label">
                  <Calendar size={15} /> Date
                </span>
                <div className="ios-inline-actions">
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="ios-field-input compact"
                  />
                  <button
                    type="button"
                    className="ios-mini-btn"
                    onClick={() => {
                      setDate(getNowDateStr());
                      setTime(getNowTimeStr());
                    }}
                  >
                    Now
                  </button>
                </div>
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label icon-label">
                  <Clock size={15} /> Time
                </span>
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              {!isFirstStop && (
                <div className="ios-field-row">
                  <span className="ios-field-label">Break / Halt (min)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    placeholder="Optional (excl. from avg speed)"
                    value={breakMin}
                    onChange={(e) => setBreakMin(e.target.value)}
                    className="ios-field-input"
                  />
                </div>
              )}

              <div className="ios-field-row">
                <span className="ios-field-label icon-label">
                  <Compass size={15} /> Lat / Lon
                </span>
                <div className="latlon-inline">
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    placeholder="Lat"
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                    className="ios-field-input"
                  />
                  <span className="latlon-sep">,</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    placeholder="Lon"
                    value={lon}
                    onChange={(e) => setLon(e.target.value)}
                    className="ios-field-input"
                  />
                </div>
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label icon-label">
                  <Mountain size={15} /> Elevation (m)
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="Auto via GPS (e.g., 411)"
                  value={elevationM}
                  onChange={(e) => setElevationM(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label icon-label">
                  <CloudSun size={15} /> Temp (°C)
                </span>
                <div className="ios-inline-actions">
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    placeholder="Auto via GPS"
                    value={weatherTempC}
                    onChange={(e) => setWeatherTempC(e.target.value)}
                    className="ios-field-input compact"
                  />
                  {weatherDesc && (
                    <span className="weather-mini-tag">
                      {weatherBadge} {weatherDesc}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Trip Phase, Road Condition & Refuel + Sync to Expenses */}
          <div className="ios-form-section">
            <label className="ios-section-label">TRIP PHASE &amp; ROAD CONDITION</label>
            <div className="pill-wrap" style={{ marginBottom: 8 }}>
              {PHASES.map((ph) => {
                const meta = TRIP_PHASE_META[ph];
                const active = phase === ph;
                return (
                  <button
                    key={ph}
                    type="button"
                    className={`mode-pill ${active ? 'active' : ''}`}
                    onClick={() => setPhase(ph)}
                  >
                    <span>{meta.emoji}</span>
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="pill-wrap" style={{ marginBottom: 10 }}>
              {CONDITIONS.map((cond) => {
                const meta = DRIVING_CONDITION_META[cond];
                const active = drivingCondition === cond;
                return (
                  <button
                    key={cond}
                    type="button"
                    className={`mode-pill ${active ? 'active' : ''}`}
                    onClick={() => setDrivingCondition(cond)}
                  >
                    <span>{meta.emoji}</span>
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="ios-grouped-card">
              <label className="settings-toggle-row">
                <div>
                  <div className="settings-row-label">Refuel Stop</div>
                  <div className="settings-row-sub">
                    Log litres pumped for tank gauge &amp; pump calibration
                  </div>
                </div>
                <input
                  type="checkbox"
                  className="ios-switch"
                  checked={isRefuelStop}
                  onChange={(e) => setIsRefuelStop(e.target.checked)}
                />
              </label>

              {isRefuelStop && (
                <>
                  <label className="settings-toggle-row">
                    <div>
                      <div className="settings-row-label">Full Tank Fill-Up</div>
                      <div className="settings-row-sub">
                        Resets Virtual Tank DTE &amp; calibrates cluster km/L
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      className="ios-switch"
                      checked={isFullTank}
                      onChange={(e) => setIsFullTank(e.target.checked)}
                    />
                  </label>

                  <div className="ios-field-row">
                    <span className="ios-field-label">Litres Filled (L)</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      placeholder="e.g., 35.5"
                      value={refuelLitres}
                      onChange={(e) => setRefuelLitres(e.target.value)}
                      className="ios-field-input"
                    />
                  </div>

                  {!isEdit && (
                    <>
                      <label className="settings-toggle-row">
                        <div>
                          <div className="settings-row-label">Sync to Expenses Tab</div>
                          <div className="settings-row-sub">
                            {livePreview.refuelBillInr !== null
                              ? `Auto-add ${formatINR(livePreview.refuelBillInr)} Fuel expense`
                              : 'Enter Litres & Petrol ₹/L to auto-log bill'}
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          className="ios-switch"
                          checked={syncToExpenses}
                          onChange={(e) => setSyncToExpenses(e.target.checked)}
                        />
                      </label>

                      {syncToExpenses && (
                        <div className="ios-field-row">
                          <span className="ios-field-label">Who / Mode</span>
                          <div className="ios-inline-actions">
                            <select
                              value={syncPayerId}
                              onChange={(e) => setSyncPayerId(e.target.value)}
                              className="ios-filter-select compact-sel"
                            >
                              {payers.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                            <select
                              value={syncModeId}
                              onChange={(e) => setSyncModeId(e.target.value)}
                              className="ios-filter-select compact-sel"
                            >
                              {paymentModes.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.icon} {m.name.split(' ')[0]}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}

              <div className="ios-field-row">
                <span className="ios-field-label">Notes</span>
                <input
                  type="text"
                  placeholder="Traffic, AC on, toll delay, pump name..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="ios-field-input"
                />
              </div>
            </div>
          </div>

          <button type="submit" className="ios-primary-btn full-width" style={{ marginTop: 14 }}>
            {isEdit ? 'Update Checkpoint' : 'Save Checkpoint'}
          </button>

          {isEdit && entry && onDelete && (
            <div className="delete-zone">
              {!confirmDelete ? (
                <button
                  type="button"
                  className="ios-danger-btn full-width"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 size={16} /> Delete Checkpoint
                </button>
              ) : (
                <div className="confirm-delete-box">
                  <span>Delete this checkpoint permanently?</span>
                  <div className="confirm-delete-actions">
                    <button
                      type="button"
                      className="ios-secondary-btn"
                      onClick={() => setConfirmDelete(false)}
                    >
                      <X size={15} /> Keep
                    </button>
                    <button
                      type="button"
                      className="ios-danger-solid-btn"
                      onClick={() => onDelete(entry.id)}
                    >
                      <Trash2 size={15} /> Confirm Delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
