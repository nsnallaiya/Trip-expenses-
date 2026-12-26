import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Calendar,
  Clock,
  Compass,
  Fuel,
  Gauge,
  MapPin,
  Navigation,
  Trash2,
  X,
} from 'lucide-react';
import { formatINR, getNowDateStr, getNowTimeStr } from '../engine';
import {
  calcFuelCostPerKm,
  calculateGpsLegDistance,
  captureCurrentGpsCheckpoint,
  diffMinutes,
  DRIVING_CONDITION_META,
  formatDuration,
  kmplToL100,
  l100ToKmpl,
  round1,
  round2,
} from '../journeyEngine';
import type { DrivingCondition, JourneyEntry } from '../types';

interface JourneyModalProps {
  tripId: string;
  entry: JourneyEntry | null;
  prevEntry: JourneyEntry | null;
  firstOdoKm: number | null;
  lastFuelPrice: number | null;
  onClose: () => void;
  onSave: (
    payload: Omit<JourneyEntry, 'id' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => void;
  onDelete?: (id: string) => void;
}

const CONDITIONS: DrivingCondition[] = ['highway', 'city', 'ghat', 'mixed'];

export function JourneyModal({
  tripId,
  entry,
  prevEntry,
  firstOdoKm,
  lastFuelPrice,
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
  const [isRefuelStop, setIsRefuelStop] = useState<boolean>(entry?.isRefuelStop ?? false);
  const [refuelLitres, setRefuelLitres] = useState<string>(
    entry?.refuelLitres !== undefined ? String(entry.refuelLitres) : ''
  );

  // GPS fields
  const [lat, setLat] = useState<string>(entry?.lat !== undefined ? String(entry.lat) : '');
  const [lon, setLon] = useState<string>(entry?.lon !== undefined ? String(entry.lon) : '');
  const [accuracyM, setAccuracyM] = useState<number | undefined>(entry?.accuracyM);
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

  // Live two-way fuel conversion handlers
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

  // Live instant telemetry preview while user types
  const livePreview = useMemo(() => {
    const odoVal = parseFloat(odometerKm);
    const hasOdo = Number.isFinite(odoVal) && odoVal > 0;
    const prevOdo = prevEntry?.odometerKm;

    let legKm: number | null = null;
    let odoLowerWarning = false;
    if (hasOdo && typeof prevOdo === 'number' && prevOdo > 0) {
      const diff = round1(odoVal - prevOdo);
      if (diff < 0) {
        odoLowerWarning = true;
      } else {
        legKm = diff;
      }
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
    };
  }, [odometerKm, prevEntry, firstOdoKm, date, time, breakMin, consumptionL100, fuelPrice]);

  const handleCaptureGps = async () => {
    setGpsLoading(true);
    setGpsStatus('Acquiring GPS fix...');
    try {
      const pt = await captureCurrentGpsCheckpoint();
      setLat(String(pt.lat));
      setLon(String(pt.lon));
      setAccuracyM(pt.accuracyM);
      if (pt.place) {
        if (!place.trim()) setPlace(pt.place);
        if (!label.trim()) setLabel(pt.place);
      }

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
          `GPS locked (±${pt.accuracyM}m) · ${leg.distanceKm} km ${
            leg.mode === 'road' ? 'road distance' : 'direct GPS'
          } from ${prevEntry.place || prevEntry.label}`
        );
      } else {
        setGpsStatus(`GPS locked (±${pt.accuracyM}m)${pt.place ? ` · ${pt.place}` : ''}`);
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
        isRefuelStop,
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
        place: place.trim() || undefined,
        notes: notes.trim() || undefined,
      },
      entry?.id
    );
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submitCheckpoint();
  };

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
              FUEL CONSUMPTION (UP TO NOW) & PETROL RATE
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

          {/* GPS Position & Time */}
          <div className="ios-form-section">
            <label className="ios-section-label">GPS POSITION, PLACE & TIME</label>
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
            </div>
          </div>

          {/* Driving Condition & Optional Refuel Tag */}
          <div className="ios-form-section">
            <label className="ios-section-label">ROAD CONDITION & OPTIONAL REFUEL</label>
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
                  <div className="settings-row-sub">Log litres pumped to cross-check real mileage</div>
                </div>
                <input
                  type="checkbox"
                  className="ios-switch"
                  checked={isRefuelStop}
                  onChange={(e) => setIsRefuelStop(e.target.checked)}
                />
              </label>

              {isRefuelStop && (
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
