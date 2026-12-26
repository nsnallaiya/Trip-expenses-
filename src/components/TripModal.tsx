import { useState, type FormEvent } from 'react';
import { Trash2, X } from 'lucide-react';
import { createDefaultChecklist, TRIP_TYPE_META } from '../defaults';
import { getNowDateStr } from '../engine';
import type { Trip, TripStatus, TripType, VehicleItem } from '../types';

interface TripModalProps {
  trip: Trip | null;
  vehicles: VehicleItem[];
  onClose: () => void;
  onSave: (payload: Omit<Trip, 'id' | 'createdAt'>, existingId?: string) => void;
  onDelete?: (id: string) => void;
}

const TRIP_TYPES: TripType[] = [
  'road_trip',
  'family_vacation',
  'pilgrimage',
  'flight_train',
  'weekend',
  'business',
  'other',
];

export function TripModal({ trip, vehicles, onClose, onSave, onDelete }: TripModalProps) {
  const isEdit = Boolean(trip);

  const [name, setName] = useState<string>(trip?.name || '');
  const [type, setType] = useState<TripType>(trip?.type || 'road_trip');
  const [startDate, setStartDate] = useState<string>(trip?.startDate || getNowDateStr());
  const [endDate, setEndDate] = useState<string>(trip?.endDate || '');
  const [budget, setBudget] = useState<string>(trip && trip.budget > 0 ? String(trip.budget) : '');

  const [vehicleId, setVehicleId] = useState<string>(trip?.vehicleId || '');
  const [vehicle, setVehicle] = useState<string>(trip?.vehicle || '');
  const [tankCapacityL, setTankCapacityL] = useState<string>(
    trip?.tankCapacityL !== undefined ? String(trip.tankCapacityL) : ''
  );

  const [startOdo, setStartOdo] = useState<string>(
    trip?.startOdometer !== undefined ? String(trip.startOdometer) : ''
  );
  const [endOdo, setEndOdo] = useState<string>(
    trip?.endOdometer !== undefined ? String(trip.endOdometer) : ''
  );
  const [status, setStatus] = useState<TripStatus>(trip?.status || 'active');
  const [notes, setNotes] = useState<string>(trip?.notes || '');
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const handleSelectSavedVehicle = (selectedId: string) => {
    setVehicleId(selectedId);
    const v = vehicles.find((item) => item.id === selectedId);
    if (v) {
      setVehicle(v.name);
      setTankCapacityL(String(v.tankCapacityL));
    }
  };

  const submitTrip = () => {
    if (!name.trim()) {
      setErrorMsg('Please enter a trip name.');
      return;
    }
    const parsedBudget = parseFloat(budget);
    const parsedStartOdo = parseFloat(startOdo);
    const parsedEndOdo = parseFloat(endOdo);
    const parsedTank = parseFloat(tankCapacityL);

    onSave(
      {
        name: name.trim(),
        type,
        startDate: startDate || getNowDateStr(),
        endDate: endDate || undefined,
        budget: Number.isFinite(parsedBudget) && parsedBudget > 0 ? parsedBudget : 0,
        vehicleId: vehicleId || undefined,
        vehicle: vehicle.trim() || undefined,
        tankCapacityL: Number.isFinite(parsedTank) && parsedTank > 0 ? parsedTank : undefined,
        startOdometer:
          Number.isFinite(parsedStartOdo) && parsedStartOdo >= 0 ? parsedStartOdo : undefined,
        endOdometer:
          Number.isFinite(parsedEndOdo) && parsedEndOdo >= 0 ? parsedEndOdo : undefined,
        currentDestination: trip?.currentDestination,
        checklist: trip ? trip.checklist : createDefaultChecklist(),
        bookings: trip ? trip.bookings : [],
        status,
        notes: notes.trim() || undefined,
      },
      trip?.id
    );
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submitTrip();
  };

  return (
    <div className="ios-sheet-backdrop" onClick={onClose}>
      <div className="ios-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="ios-sheet-grabber" />
        <div className="ios-sheet-header">
          <button type="button" className="ios-text-btn" onClick={onClose}>
            Cancel
          </button>
          <h3>{isEdit ? 'Edit Trip' : 'New Trip'}</h3>
          <button type="button" className="ios-text-btn primary" onClick={submitTrip}>
            Save
          </button>
        </div>

        <form className="ios-sheet-body" onSubmit={handleSubmit}>
          {errorMsg && <div className="ios-error-banner">{errorMsg}</div>}

          <div className="ios-form-section">
            <label className="ios-section-label">TRIP TYPE</label>
            <div className="pill-wrap">
              {TRIP_TYPES.map((t) => {
                const meta = TRIP_TYPE_META[t];
                const active = t === type;
                return (
                  <button
                    key={t}
                    type="button"
                    className={`mode-pill ${active ? 'active' : ''}`}
                    onClick={() => setType(t)}
                  >
                    <span>{meta.emoji}</span>
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="ios-form-section">
            <label className="ios-section-label">TRIP DETAILS</label>
            <div className="ios-grouped-card">
              <div className="ios-field-row">
                <span className="ios-field-label">Trip Name</span>
                <input
                  type="text"
                  placeholder="e.g., Cochin & Alleppey Drive"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setErrorMsg('');
                  }}
                  className="ios-field-input"
                  autoFocus={!isEdit}
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">Budget (₹)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  placeholder="Optional target budget"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">Start Date</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">End Date</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="ios-field-input"
                />
              </div>

              <div className="ios-field-row">
                <span className="ios-field-label">Status</span>
                <div className="ios-segmented small">
                  <button
                    type="button"
                    className={status === 'active' ? 'active' : ''}
                    onClick={() => setStatus('active')}
                  >
                    Active
                  </button>
                  <button
                    type="button"
                    className={status === 'completed' ? 'active' : ''}
                    onClick={() => setStatus('completed')}
                  >
                    Completed
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="ios-form-section">
            <label className="ios-section-label">VEHICLE, TANK CAPACITY &amp; ODOMETER</label>
            <div className="ios-grouped-card">
              {vehicles.length > 0 && (
                <div className="ios-field-row">
                  <span className="ios-field-label">Saved Vehicle</span>
                  <select
                    value={vehicleId}
                    onChange={(e) => handleSelectSavedVehicle(e.target.value)}
                    className="ios-field-input"
                  >
                    <option value="">Custom / None</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.tankCapacityL}L)
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="ios-field-row">
                <span className="ios-field-label">Vehicle Name</span>
                <input
                  type="text"
                  placeholder="e.g., Car, SUV, Bike"
                  value={vehicle}
                  onChange={(e) => setVehicle(e.target.value)}
                  className="ios-field-input"
                />
              </div>
              <div className="ios-field-row">
                <span className="ios-field-label">Tank Size (L)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="1"
                  placeholder="For DTE range gauge (e.g., 66)"
                  value={tankCapacityL}
                  onChange={(e) => setTankCapacityL(e.target.value)}
                  className="ios-field-input"
                />
              </div>
              <div className="ios-field-row">
                <span className="ios-field-label">Start km</span>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="Odometer start"
                  value={startOdo}
                  onChange={(e) => setStartOdo(e.target.value)}
                  className="ios-field-input"
                />
              </div>
              <div className="ios-field-row">
                <span className="ios-field-label">End km</span>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="Odometer end"
                  value={endOdo}
                  onChange={(e) => setEndOdo(e.target.value)}
                  className="ios-field-input"
                />
              </div>
              <div className="ios-field-row">
                <span className="ios-field-label">Notes</span>
                <input
                  type="text"
                  placeholder="Route, companions, reminders..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="ios-field-input"
                />
              </div>
            </div>
          </div>

          <button type="submit" className="ios-primary-btn full-width">
            {isEdit ? 'Update Trip' : 'Create Trip'}
          </button>

          {isEdit && trip && onDelete && (
            <div className="delete-zone">
              {!confirmDelete ? (
                <button
                  type="button"
                  className="ios-danger-btn full-width"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 size={16} /> Delete Trip &amp; All Its Expenses
                </button>
              ) : (
                <div className="confirm-delete-box">
                  <span>Delete &quot;{trip.name}&quot; and all its expenses?</span>
                  <div className="confirm-delete-actions">
                    <button
                      type="button"
                      className="ios-secondary-btn"
                      onClick={() => setConfirmDelete(false)}
                    >
                      <X size={15} /> Cancel
                    </button>
                    <button
                      type="button"
                      className="ios-danger-solid-btn"
                      onClick={() => onDelete(trip.id)}
                    >
                      <Trash2 size={15} /> Delete Trip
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
