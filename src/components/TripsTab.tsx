import { CheckCircle2, Pencil, Plus, Share2 } from 'lucide-react';
import { TRIP_TYPE_META } from '../defaults';
import { formatINR, formatShortDate } from '../engine';
import type { Expense, Trip } from '../types';

interface TripsTabProps {
  trips: Trip[];
  activeTripId: string | null;
  expenses: Expense[];
  onSelectTrip: (tripId: string) => void;
  onCreateTrip: () => void;
  onEditTrip: (trip: Trip) => void;
  onShareTripJSON: (trip: Trip) => void;
}

export function TripsTab({
  trips,
  activeTripId,
  expenses,
  onSelectTrip,
  onCreateTrip,
  onEditTrip,
  onShareTripJSON,
}: TripsTabProps) {
  const activeTrips = trips.filter((t) => t.status === 'active');
  const completedTrips = trips.filter((t) => t.status === 'completed');

  const getTripStats = (tripId: string) => {
    const list = expenses.filter((e) => e.tripId === tripId);
    return {
      total: list.reduce((s, e) => s + e.amount, 0),
      count: list.length,
    };
  };

  const renderTripCard = (trip: Trip) => {
    const meta = TRIP_TYPE_META[trip.type];
    const stats = getTripStats(trip.id);
    const isSelected = trip.id === activeTripId;
    const pct = trip.budget > 0 ? Math.min(100, (stats.total / trip.budget) * 100) : 0;

    return (
      <div
        key={trip.id}
        className={`trip-list-card ${isSelected ? 'selected' : ''}`}
        onClick={() => onSelectTrip(trip.id)}
      >
        <div className="trip-card-top">
          <div className="trip-card-title-row">
            <span className="trip-emoji">{meta.emoji}</span>
            <div>
              <div className="trip-card-name">
                {trip.name}
                {isSelected && <CheckCircle2 size={15} className="active-check" />}
              </div>
              <div className="trip-card-meta">
                {meta.label} · {formatShortDate(trip.startDate)}
                {trip.endDate ? ` – ${formatShortDate(trip.endDate)}` : ''}
                {trip.vehicle ? ` · ${trip.vehicle}` : ''}
              </div>
            </div>
          </div>
          <div className="master-row-actions">
            <button
              type="button"
              className="icon-circle-btn"
              onClick={(e) => {
                e.stopPropagation();
                onShareTripJSON(trip);
              }}
              aria-label={`Share ${trip.name} for Two-Phone Sync`}
              title="Share Trip JSON (Two-Phone Sync)"
            >
              <Share2 size={15} />
            </button>
            <button
              type="button"
              className="icon-circle-btn"
              onClick={(e) => {
                e.stopPropagation();
                onEditTrip(trip);
              }}
              aria-label={`Edit ${trip.name}`}
            >
              <Pencil size={15} />
            </button>
          </div>
        </div>

        <div className="trip-card-bottom">
          <div>
            <span className="trip-spent-val">{formatINR(stats.total)}</span>
            {trip.budget > 0 && (
              <span className="trip-budget-sub"> / {formatINR(trip.budget)}</span>
            )}
          </div>
          <span className="trip-count-badge">
            {stats.count} {stats.count === 1 ? 'expense' : 'expenses'}
          </span>
        </div>

        {trip.budget > 0 && (
          <div className="mini-bar-track" style={{ marginTop: 8 }}>
            <div
              className="mini-bar-fill"
              style={{
                width: `${pct}%`,
                backgroundColor: stats.total > trip.budget ? '#FF3B30' : '#007AFF',
              }}
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="page-content">
      <button type="button" className="ios-primary-btn full-width" onClick={onCreateTrip}>
        <Plus size={18} /> Create New Trip
      </button>

      {trips.length === 0 ? (
        <div className="ios-card padded empty-state-mini" style={{ marginTop: 16 }}>
          <p>No trips created yet. Start by creating a road trip or vacation above.</p>
        </div>
      ) : (
        <>
          {activeTrips.length > 0 && (
            <div className="ios-section">
              <div className="ios-section-header">
                <span>ACTIVE TRIPS ({activeTrips.length})</span>
              </div>
              <div className="trip-stack">{activeTrips.map(renderTripCard)}</div>
            </div>
          )}

          {completedTrips.length > 0 && (
            <div className="ios-section">
              <div className="ios-section-header">
                <span>COMPLETED TRIPS ({completedTrips.length})</span>
              </div>
              <div className="trip-stack">{completedTrips.map(renderTripCard)}</div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
