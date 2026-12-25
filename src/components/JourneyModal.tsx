import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  Clipboard,
  Compass,
  Navigation,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { getNowDateStr, getNowTimeStr } from '../engine';
import {
  calculateGpsLegDistance,
  captureCurrentGpsCheckpoint,
  formatDurationInput,
  kmplToL100,
  l100ToKmpl,
  parseDashboardText,
  parseDurationInput,
  preprocessDashboardPhoto,
  round1,
  round2,
  runDashboardOcr,
  type CropPreset,
} from '../journeyEngine';
import type { JourneyEntry, JourneyEntrySource } from '../types';

interface JourneyModalProps {
  tripId: string;
  entry: JourneyEntry | null;
  lastGpsEntry: JourneyEntry | null;
  onClose: () => void;
  onSave: (
    payload: Omit<JourneyEntry, 'id' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => void;
  onDelete?: (id: string) => void;
}

export function JourneyModal({
  tripId,
  entry,
  lastGpsEntry,
  onClose,
  onSave,
  onDelete,
}: JourneyModalProps) {
  const isEdit = Boolean(entry);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [label, setLabel] = useState<string>(entry?.label || '');
  const [source, setSource] = useState<JourneyEntrySource>(entry?.source || 'manual');
  const [isCumulative, setIsCumulative] = useState<boolean>(entry?.isCumulative ?? false);
  const [date, setDate] = useState<string>(entry?.date || getNowDateStr());
  const [time, setTime] = useState<string>(entry?.time || getNowTimeStr());

  const [distanceKm, setDistanceKm] = useState<string>(
    entry?.distanceKm !== undefined ? String(entry.distanceKm) : ''
  );
  const [durationStr, setDurationStr] = useState<string>(
    formatDurationInput(entry?.durationMin)
  );
  const [avgSpeedKmh, setAvgSpeedKmh] = useState<string>(
    entry?.avgSpeedKmh !== undefined ? String(entry.avgSpeedKmh) : ''
  );
  const [mileageKmpl, setMileageKmpl] = useState<string>(
    entry?.mileageKmpl !== undefined ? String(entry.mileageKmpl) : ''
  );
  const [consumptionL100, setConsumptionL100] = useState<string>(
    entry?.consumptionL100 !== undefined ? String(entry.consumptionL100) : ''
  );
  const [fuelUsedLitres, setFuelUsedLitres] = useState<string>(
    entry?.fuelUsedLitres !== undefined ? String(entry.fuelUsedLitres) : ''
  );
  const [odometerKm, setOdometerKm] = useState<string>(
    entry?.odometerKm !== undefined ? String(entry.odometerKm) : ''
  );
  const [ambientTempC, setAmbientTempC] = useState<string>(
    entry?.ambientTempC !== undefined ? String(entry.ambientTempC) : ''
  );

  const [lat, setLat] = useState<string>(entry?.lat !== undefined ? String(entry.lat) : '');
  const [lon, setLon] = useState<string>(entry?.lon !== undefined ? String(entry.lon) : '');
  const [accuracyM, setAccuracyM] = useState<number | undefined>(entry?.accuracyM);
  const [gpsDistanceKm, setGpsDistanceKm] = useState<number | undefined>(entry?.gpsDistanceKm);
  const [gpsDistanceMode, setGpsDistanceMode] = useState<'road' | 'direct' | undefined>(
    entry?.gpsDistanceMode
  );
  const [place, setPlace] = useState<string>(entry?.place || '');
  const [notes, setNotes] = useState<string>(entry?.notes || '');

  // Temporary in-memory OCR state (photo is NEVER saved to localStorage)
  const [tempFile, setTempFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [cropPreset, setCropPreset] = useState<CropPreset>('left_speedo');
  const [invertDarkScreen, setInvertDarkScreen] = useState<boolean>(true);
  const [ocrBusy, setOcrBusy] = useState<boolean>(false);
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const [ocrStatus, setOcrStatus] = useState<string>('');
  const [rawOcrText, setRawOcrText] = useState<string>('');
  const [showPasteBox, setShowPasteBox] = useState<boolean>(false);
  const [pasteInput, setPasteInput] = useState<string>('');

  const [gpsLoading, setGpsLoading] = useState<boolean>(false);
  const [gpsStatus, setGpsStatus] = useState<string>('');
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const applyParsedMetrics = (
    rawText: string,
    newSource: JourneyEntrySource
  ) => {
    const parsed = parseDashboardText(rawText);
    setSource(newSource);
    setIsCumulative(parsed.isCumulative);

    if (parsed.distanceKm !== undefined) setDistanceKm(String(parsed.distanceKm));
    if (parsed.durationMin !== undefined) setDurationStr(formatDurationInput(parsed.durationMin));
    if (parsed.avgSpeedKmh !== undefined) setAvgSpeedKmh(String(parsed.avgSpeedKmh));
    if (parsed.mileageKmpl !== undefined) setMileageKmpl(String(parsed.mileageKmpl));
    if (parsed.consumptionL100 !== undefined) {
      setConsumptionL100(String(parsed.consumptionL100));
    }
    if (parsed.fuelUsedLitres !== undefined) {
      setFuelUsedLitres(String(parsed.fuelUsedLitres));
    }
    if (parsed.ambientTempC !== undefined) setAmbientTempC(String(parsed.ambientTempC));
    if (parsed.odometerKm !== undefined) setOdometerKm(String(parsed.odometerKm));
    if (!label.trim()) {
      setLabel(parsed.isCumulative ? 'From Reset Reading' : 'From Start Leg');
    }
  };

  const executeOcr = async (
    file: File,
    preset: CropPreset,
    invert: boolean
  ) => {
    setOcrBusy(true);
    setOcrProgress(5);
    setOcrStatus('Preparing dashboard photo...');
    setErrorMsg('');
    try {
      const processedUrl = await preprocessDashboardPhoto(file, {
        cropPreset: preset,
        invertDarkScreen: invert,
      });
      setPreviewUrl(processedUrl);

      const { rawText } = await runDashboardOcr(processedUrl, (pct, status) => {
        setOcrProgress(pct);
        setOcrStatus(status);
      });
      setRawOcrText(rawText);

      if (rawText) {
        applyParsedMetrics(rawText, 'ocr_photo');
        setOcrStatus('Extracted! Review the numbers below (photo will not be saved).');
      } else {
        setOcrStatus('No text detected — try switching crop preset (Full / Left-Speedo / Center) and tap Re-Scan.');
      }
    } catch (err) {
      setOcrStatus(
        err instanceof Error ? err.message : 'OCR failed. You can enter or paste text manually.'
      );
    } finally {
      setOcrBusy(false);
    }
  };

  const handlePhotoSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setTempFile(file);
    void executeOcr(file, cropPreset, invertDarkScreen);
  };

  const handleRescan = (nextPreset: CropPreset, nextInvert: boolean) => {
    setCropPreset(nextPreset);
    setInvertDarkScreen(nextInvert);
    if (tempFile) {
      void executeOcr(tempFile, nextPreset, nextInvert);
    }
  };

  const handleParsePasted = () => {
    if (!pasteInput.trim()) return;
    setRawOcrText(pasteInput.trim());
    applyParsedMetrics(pasteInput, 'paste_text');
    setShowPasteBox(false);
    setOcrStatus('Parsed from text! Review fields below.');
  };

  const handleCaptureGps = async () => {
    setGpsLoading(true);
    setGpsStatus('Acquiring GPS fix...');
    try {
      const pt = await captureCurrentGpsCheckpoint();
      setLat(String(pt.lat));
      setLon(String(pt.lon));
      setAccuracyM(pt.accuracyM);
      if (pt.place && !place.trim()) {
        setPlace(pt.place);
      }
      if (!label.trim() && pt.place) {
        setLabel(pt.place);
      }
      if (source === 'manual') {
        setSource('gps_checkpoint');
      }

      if (
        lastGpsEntry &&
        lastGpsEntry.id !== entry?.id &&
        typeof lastGpsEntry.lat === 'number' &&
        typeof lastGpsEntry.lon === 'number'
      ) {
        setGpsStatus('Calculating road distance from previous stop...');
        const leg = await calculateGpsLegDistance(
          lastGpsEntry.lat,
          lastGpsEntry.lon,
          pt.lat,
          pt.lon
        );
        setGpsDistanceKm(leg.distanceKm);
        setGpsDistanceMode(leg.mode);
        if (!distanceKm.trim() && leg.distanceKm > 0) {
          setDistanceKm(String(leg.distanceKm));
        }
        setGpsStatus(
          `GPS locked (±${pt.accuracyM}m) · ${leg.distanceKm} km ${
            leg.mode === 'road' ? 'road distance' : 'direct GPS'
          } from previous stop`
        );
      } else {
        setGpsStatus(`GPS locked (±${pt.accuracyM}m)`);
      }
    } catch (err) {
      setGpsStatus(err instanceof Error ? err.message : 'Unable to fetch GPS coordinates.');
    } finally {
      setGpsLoading(false);
    }
  };

  // Two-way sync: L/100km <-> km/L and auto fuel estimate
  const handleKmplChange = (val: string) => {
    setMileageKmpl(val);
    const n = parseFloat(val);
    if (Number.isFinite(n) && n > 0) {
      setConsumptionL100(String(kmplToL100(n)));
      const d = parseFloat(distanceKm);
      if (Number.isFinite(d) && d > 0) {
        setFuelUsedLitres(String(round2(d / n)));
      }
    } else if (!val.trim()) {
      setConsumptionL100('');
    }
  };

  const handleL100Change = (val: string) => {
    setConsumptionL100(val);
    const n = parseFloat(val);
    if (Number.isFinite(n) && n > 0) {
      const kmpl = l100ToKmpl(n);
      setMileageKmpl(String(kmpl));
      const d = parseFloat(distanceKm);
      if (Number.isFinite(d) && d > 0 && kmpl > 0) {
        setFuelUsedLitres(String(round2(d / kmpl)));
      }
    } else if (!val.trim()) {
      setMileageKmpl('');
    }
  };

  const handleDistanceChange = (val: string) => {
    setDistanceKm(val);
    const d = parseFloat(val);
    const kmpl = parseFloat(mileageKmpl);
    if (Number.isFinite(d) && d > 0 && Number.isFinite(kmpl) && kmpl > 0) {
      setFuelUsedLitres(String(round2(d / kmpl)));
    }
    const durMin = parseDurationInput(durationStr);
    if (Number.isFinite(d) && d > 0 && durMin && durMin > 0 && !avgSpeedKmh.trim()) {
      setAvgSpeedKmh(String(round1(d / (durMin / 60))));
    }
  };

  const submitJourney = () => {
    const parsedDist = parseFloat(distanceKm);
    const parsedDur = parseDurationInput(durationStr);
    const parsedSpd = parseFloat(avgSpeedKmh);
    const parsedKmpl = parseFloat(mileageKmpl);
    const parsedL100 = parseFloat(consumptionL100);
    const parsedFuel = parseFloat(fuelUsedLitres);
    const parsedOdo = parseFloat(odometerKm);
    const parsedTemp = parseFloat(ambientTempC);
    const parsedLat = parseFloat(lat);
    const parsedLon = parseFloat(lon);

    const hasMetric =
      (Number.isFinite(parsedDist) && parsedDist > 0) ||
      (Number.isFinite(parsedOdo) && parsedOdo > 0) ||
      (Number.isFinite(parsedLat) && Number.isFinite(parsedLon));

    if (!hasMetric) {
      setErrorMsg('Enter Distance (km), Odometer, or capture GPS coordinates before saving.');
      return;
    }

    const finalDist = Number.isFinite(parsedDist) && parsedDist > 0 ? round1(parsedDist) : undefined;
    const finalKmpl = Number.isFinite(parsedKmpl) && parsedKmpl > 0 ? round2(parsedKmpl) : undefined;
    const finalL100 = Number.isFinite(parsedL100) && parsedL100 > 0 ? round2(parsedL100) : undefined;
    const finalSpd =
      Number.isFinite(parsedSpd) && parsedSpd > 0
        ? round1(parsedSpd)
        : finalDist && parsedDur && parsedDur > 0
        ? round1(finalDist / (parsedDur / 60))
        : undefined;
    const finalFuel =
      Number.isFinite(parsedFuel) && parsedFuel > 0
        ? round2(parsedFuel)
        : finalDist && finalKmpl
        ? round2(finalDist / finalKmpl)
        : undefined;

    const finalLabel =
      label.trim() ||
      place.trim() ||
      (isCumulative ? 'Cumulative Reading' : 'Journey Leg');

    // Clear temporary preview so zero photo data persists
    setTempFile(null);
    setPreviewUrl('');

    onSave(
      {
        tripId,
        date: date || getNowDateStr(),
        time: time || getNowTimeStr(),
        label: finalLabel,
        source,
        isCumulative,
        distanceKm: finalDist,
        gpsDistanceKm,
        gpsDistanceMode,
        durationMin: parsedDur,
        avgSpeedKmh: finalSpd,
        mileageKmpl: finalKmpl,
        consumptionL100: finalL100,
        fuelUsedLitres: finalFuel,
        odometerKm: Number.isFinite(parsedOdo) && parsedOdo > 0 ? Math.round(parsedOdo) : undefined,
        ambientTempC: Number.isFinite(parsedTemp) ? round1(parsedTemp) : undefined,
        lat: Number.isFinite(parsedLat) ? Number(parsedLat.toFixed(6)) : undefined,
        lon: Number.isFinite(parsedLon) ? Number(parsedLon.toFixed(6)) : undefined,
        accuracyM,
        place: place.trim() || undefined,
        notes: notes.trim() || undefined,
      },
      entry?.id
    );
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submitJourney();
  };

  return (
    <div className="ios-sheet-backdrop" onClick={onClose}>
      <div className="ios-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="ios-sheet-grabber" />
        <div className="ios-sheet-header">
          <button type="button" className="ios-text-btn" onClick={onClose}>
            Cancel
          </button>
          <h3>{isEdit ? 'Edit Journey Log' : 'Log Journey & Mileage'}</h3>
          <button type="button" className="ios-text-btn primary" onClick={submitJourney}>
            Save
          </button>
        </div>

        <form className="ios-sheet-body" onSubmit={handleSubmit}>
          {/* Smart Capture Strip: Photo OCR, Live Text Paste, GPS */}
          <div className="capture-strip">
            <button
              type="button"
              className="capture-action-btn primary"
              disabled={ocrBusy}
              onClick={() => photoInputRef.current?.click()}
            >
              <Camera size={17} />
              <span>{ocrBusy ? 'Reading...' : 'Scan Cluster'}</span>
            </button>
            <button
              type="button"
              className="capture-action-btn"
              onClick={() => setShowPasteBox((v) => !v)}
            >
              <Clipboard size={16} />
              <span>Paste Text</span>
            </button>
            <button
              type="button"
              className="capture-action-btn"
              disabled={gpsLoading}
              onClick={() => void handleCaptureGps()}
            >
              <Navigation size={16} />
              <span>{gpsLoading ? 'GPS...' : 'Get GPS'}</span>
            </button>
          </div>

          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handlePhotoSelect}
          />

          {/* In-Memory OCR Preview & Crop Controls (photo discarded on save) */}
          {(ocrBusy || previewUrl || ocrStatus) && (
            <div className="ocr-box">
              {ocrBusy && (
                <div className="ocr-progress-wrap">
                  <div className="ocr-progress-label">
                    <span>{ocrStatus}</span>
                    <strong>{ocrProgress}%</strong>
                  </div>
                  <div className="mini-bar-track">
                    <div
                      className="mini-bar-fill"
                      style={{ width: `${ocrProgress}%`, backgroundColor: '#007AFF' }}
                    />
                  </div>
                </div>
              )}

              {!ocrBusy && ocrStatus && <div className="ocr-status-msg">{ocrStatus}</div>}

              {previewUrl && (
                <>
                  <img
                    src={previewUrl}
                    alt="Temporary OCR preview"
                    className="ocr-preview-img"
                  />
                  <div className="ocr-controls-row">
                    <div className="ios-segmented">
                      <button
                        type="button"
                        className={cropPreset === 'left_speedo' ? 'active' : ''}
                        onClick={() => handleRescan('left_speedo', invertDarkScreen)}
                      >
                        Speedo
                      </button>
                      <button
                        type="button"
                        className={cropPreset === 'center' ? 'active' : ''}
                        onClick={() => handleRescan('center', invertDarkScreen)}
                      >
                        Center
                      </button>
                      <button
                        type="button"
                        className={cropPreset === 'full' ? 'active' : ''}
                        onClick={() => handleRescan('full', invertDarkScreen)}
                      >
                        Full
                      </button>
                    </div>
                    <button
                      type="button"
                      className="ios-mini-btn primary"
                      disabled={ocrBusy}
                      onClick={() => handleRescan(cropPreset, !invertDarkScreen)}
                    >
                      <RefreshCw size={12} />
                      {invertDarkScreen ? 'Dark LCD: ON' : 'Dark LCD: OFF'}
                    </button>
                  </div>
                </>
              )}

              {rawOcrText && (
                <details className="ocr-raw-details">
                  <summary>View extracted raw text</summary>
                  <pre>{rawOcrText}</pre>
                </details>
              )}
            </div>
          )}

          {/* Optional Paste iPhone Live Text Box */}
          {showPasteBox && (
            <div className="paste-box">
              <textarea
                rows={4}
                placeholder="Paste text copied from iPhone Photos Live Text (e.g., 55 km, 0:45 h, 7.6 l/100km, 73 km/h)..."
                value={pasteInput}
                onChange={(e) => setPasteInput(e.target.value)}
                className="paste-textarea"
              />
              <button
                type="button"
                className="ios-primary-btn full-width"
                onClick={handleParsePasted}
              >
                Extract Numbers from Text
              </button>
            </div>
          )}

          {gpsStatus && <div className="ios-field-hint" style={{ borderRadius: 10, marginTop: 8 }}>{gpsStatus}</div>}
          {errorMsg && <div className="ios-error-banner">{errorMsg}</div>}

          {/* Reading Mode & Label */}
          <div className="ios-form-section">
            <label className="ios-section-label">JOURNEY LEG & READING MODE</label>
            <div className="ios-grouped-card">
              <div className="ios-field-row">
                <span className="ios-field-label">Label</span>
                <input
                  type="text"
                  placeholder="e.g., Highway Leg 1, Palani Stop"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">Type</span>
                <div className="ios-segmented">
                  <button
                    type="button"
                    className={!isCumulative ? 'active' : ''}
                    onClick={() => setIsCumulative(false)}
                  >
                    Leg (From Start)
                  </button>
                  <button
                    type="button"
                    className={isCumulative ? 'active' : ''}
                    onClick={() => setIsCumulative(true)}
                  >
                    Cumulative
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Core Metrics */}
          <div className="ios-form-section">
            <label className="ios-section-label">DISTANCE, MILEAGE & SPEED</label>
            <div className="ios-grouped-card">
              <div className="ios-field-row">
                <span className="ios-field-label">Distance (km)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  placeholder="e.g., 55"
                  value={distanceKm}
                  onChange={(e) => {
                    handleDistanceChange(e.target.value);
                    setErrorMsg('');
                  }}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">Duration (h:mm)</span>
                <input
                  type="text"
                  placeholder="e.g., 0:45"
                  value={durationStr}
                  onChange={(e) => setDurationStr(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">Avg Speed (km/h)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  placeholder="e.g., 73"
                  value={avgSpeedKmh}
                  onChange={(e) => setAvgSpeedKmh(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">Mileage (km/L)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  placeholder="Auto from L/100km (e.g., 13.16)"
                  value={mileageKmpl}
                  onChange={(e) => handleKmplChange(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">L / 100 km</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  placeholder="e.g., 7.6"
                  value={consumptionL100}
                  onChange={(e) => handleL100Change(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">Est. Fuel (L)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  placeholder="Auto-calculated"
                  value={fuelUsedLitres}
                  onChange={(e) => setFuelUsedLitres(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">Odometer (km)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="Optional"
                  value={odometerKm}
                  onChange={(e) => setOdometerKm(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">Ambient Temp (°C)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  placeholder="Optional (e.g., 30.5)"
                  value={ambientTempC}
                  onChange={(e) => setAmbientTempC(e.target.value)}
                  className="ios-field-input"
                />
              </div>
            </div>
          </div>

          {/* GPS Coordinates & Timestamp */}
          <div className="ios-form-section">
            <label className="ios-section-label">GPS COORDINATES & TIMESTAMP</label>
            <div className="ios-grouped-card">
              <div className="ios-field-row">
                <span className="ios-field-label icon-label">
                  <Compass size={15} /> Latitude
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  placeholder="Optional"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label icon-label">
                  <Compass size={15} /> Longitude
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  placeholder="Optional"
                  value={lon}
                  onChange={(e) => setLon(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">Place</span>
                <input
                  type="text"
                  placeholder="Town, highway, toll, hotel..."
                  value={place}
                  onChange={(e) => setPlace(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">Date</span>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">Time</span>
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">Notes</span>
                <input
                  type="text"
                  placeholder="Road conditions, AC on, ghat climb..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="ios-field-input"
                />
              </div>
            </div>
          </div>

          <button type="submit" className="ios-primary-btn full-width" style={{ marginTop: 14 }}>
            {isEdit ? 'Update Journey Log' : 'Save Journey Log'}
          </button>

          {isEdit && entry && onDelete && (
            <div className="delete-zone">
              {!confirmDelete ? (
                <button
                  type="button"
                  className="ios-danger-btn full-width"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 size={16} /> Delete Journey Log
                </button>
              ) : (
                <div className="confirm-delete-box">
                  <span>Delete this journey entry permanently?</span>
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
