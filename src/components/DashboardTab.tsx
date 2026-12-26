import { Car, ChevronRight, Gauge, MapPin, Pencil, Plus, Sparkles, TrendingUp, Wallet } from 'lucide-react';
import { TRIP_TYPE_META } from '../defaults';
import { formatDisplayTime, formatINR, formatShortDate } from '../engine';
import type {
  CategoryItem,
  Expense,
  PayerItem,
  PaymentModeItem,
  TabId,
  JourneyAnalytics,
  Trip,
  TripAnalytics,
} from '../types';

interface DashboardTabProps {
  trip: Trip | null;
  analytics: TripAnalytics | null;
  journeyAnalytics: JourneyAnalytics | null;
  expenses: Expense[];
  categories: CategoryItem[];
  payers: PayerItem[];
  paymentModes: PaymentModeItem[];
  onAddExpense: () => void;
  onEditExpense: (exp: Expense) => void;
  onCreateTrip: () => void;
  onEditTrip: (trip: Trip) => void;
  onLoadSample: () => void;
  onNavigate: (tab: TabId) => void;
}

export function DashboardTab({
  trip,
  analytics,
  journeyAnalytics,
  expenses,
  categories,
  payers,
  paymentModes,
  onAddExpense,
  onEditExpense,
  onCreateTrip,
  onEditTrip,
  onLoadSample,
  onNavigate,
}: DashboardTabProps) {
  if (!trip || !analytics) {
    return (
      <div className="page-content">
        <div className="onboarding-card">
          <img
            src="./nsn-crest.png"
            alt="NSN Coat of Arms"
            className="onboarding-crest"
          />
          <h2>Welcome to NSN Trip Ledger</h2>
          <p>
            Track road trips, family vacations, temple visits, and travel budgets right on your
            iPhone — 100% offline, localized for India (₹), with zero login or password friction.
          </p>
          <div className="onboarding-actions">
            <button type="button" className="ios-primary-btn full-width" onClick={onCreateTrip}>
              <Plus size={18} /> Create Your First Trip
            </button>
            <button type="button" className="ios-secondary-btn full-width" onClick={onLoadSample}>
              <Sparkles size={16} /> Load Sample India Road Trip
            </button>
          </div>
        </div>
      </div>
    );
  }

  const catMap = new Map(categories.map((c) => [c.id, c]));
  const payerMap = new Map(payers.map((p) => [p.id, p]));
  const pmMap = new Map(paymentModes.map((m) => [m.id, m]));
  const typeMeta = TRIP_TYPE_META[trip.type];

  const recentExpenses = expenses
    .filter((e) => e.tripId === trip.id)
    .sort((a, b) => `${b.date} ${b.time} ${b.updatedAt}`.localeCompare(`${a.date} ${a.time} ${a.updatedAt}`))
    .slice(0, 6);

  const budgetColor =
    analytics.budgetUsedPct > 100
      ? '#FF3B30'
      : analytics.budgetUsedPct > 80
      ? '#FF9500'
      : '#34C759';

  return (
    <div className="page-content">
      {/* Wallet-style Trip Hero Card */}
      <div className="hero-wallet-card">
        <div className="hero-top-row">
          <button
            type="button"
            className="hero-trip-pill"
            onClick={() => onNavigate('trips')}
            title="Switch Trip"
          >
            <span>{typeMeta.emoji}</span>
            <span>{typeMeta.label}</span>
            <ChevronRight size={14} />
          </button>
          <div className="hero-top-right">
            <img
              src="./apple-touch-icon.png?v=2"
              alt="NSN Crest"
              className="hero-crest-badge"
            />
            <button
              type="button"
              className="hero-edit-icon"
              onClick={() => onEditTrip(trip)}
              aria-label="Edit trip"
            >
              <Pencil size={15} />
            </button>
          </div>
        </div>

        <h2 className="hero-trip-title">{trip.name}</h2>
        <div className="hero-date-sub">
          {formatShortDate(trip.startDate)}
          {trip.endDate ? ` – ${formatShortDate(trip.endDate)}` : ' · Ongoing'}
          {trip.vehicle ? ` · ${trip.vehicle}` : ''}
        </div>

        <div className="hero-amount-block">
          <span className="hero-amount-label">Total Spent</span>
          <div className="hero-amount-value">{formatINR(analytics.totalSpent)}</div>
        </div>

        {trip.budget > 0 && (
          <div className="hero-budget-block">
            <div className="hero-budget-row">
              <span>Budget {formatINR(trip.budget)}</span>
              <span className={analytics.budgetRemaining < 0 ? 'over-budget-text' : ''}>
                {analytics.budgetRemaining >= 0
                  ? `${formatINR(analytics.budgetRemaining)} left`
                  : `${formatINR(Math.abs(analytics.budgetRemaining))} over`}
              </span>
            </div>
            <div className="hero-progress-track">
              <div
                className="hero-progress-fill"
                style={{
                  width: `${Math.min(100, analytics.budgetUsedPct)}%`,
                  backgroundColor: budgetColor,
                }}
              />
            </div>
          </div>
        )}

        <div className="hero-stats-strip">
          <div className="hero-stat-cell">
            <TrendingUp size={14} />
            <div>
              <div className="hero-stat-val">{formatINR(analytics.dailyAverage)}</div>
              <div className="hero-stat-lbl">Daily Avg</div>
            </div>
          </div>
          <div className="hero-stat-cell">
            <Wallet size={14} />
            <div>
              <div className="hero-stat-val">{analytics.expenseCount}</div>
              <div className="hero-stat-lbl">Expenses</div>
            </div>
          </div>
          <div className="hero-stat-cell">
            <Car size={14} />
            <div>
              <div className="hero-stat-val">
                {analytics.costPerKm !== null
                  ? `${formatINR(analytics.costPerKm, true)}/km`
                  : journeyAnalytics && journeyAnalytics.tripCostPerKm !== null
                  ? `${formatINR(journeyAnalytics.tripCostPerKm, true)}/km`
                  : `${analytics.daysCount}d`}
              </div>
              <div className="hero-stat-lbl">
                {analytics.totalKm !== null
                  ? `${analytics.totalKm} km`
                  : journeyAnalytics && journeyAnalytics.totalDistanceKm > 0
                  ? `${journeyAnalytics.totalDistanceKm} km`
                  : 'Active Days'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Action CTA */}
      <button type="button" className="ios-primary-btn full-width add-cta" onClick={onAddExpense}>
        <Plus size={18} /> Add Expense
      </button>

      {/* Journey & Mileage Snapshot */}
      {journeyAnalytics && (
        <div className="ios-section">
          <div className="ios-section-header">
            <span>JOURNEY & MILEAGE</span>
            <button
              type="button"
              className="ios-link-btn"
              onClick={() => onNavigate('journey')}
            >
              Open Journey <ChevronRight size={14} />
            </button>
          </div>
          <button
            type="button"
            className="journey-snapshot-card four-col"
            onClick={() => onNavigate('journey')}
          >
            <div className="journey-snap-item">
              <Gauge size={14} className="snap-icon" />
              <strong>
                {journeyAnalytics.totalDistanceKm > 0
                  ? `${journeyAnalytics.totalDistanceKm} km`
                  : '0 km'}
              </strong>
              <span>Distance</span>
            </div>
            <div className="journey-snap-item">
              <strong>
                {journeyAnalytics.currentKmpl !== null
                  ? `${journeyAnalytics.currentKmpl}`
                  : '—'}
              </strong>
              <span>km/L</span>
            </div>
            <div className="journey-snap-item">
              <strong style={{ color: '#167934' }}>
                {journeyAnalytics.runningFuelCostPerKm !== null
                  ? formatINR(journeyAnalytics.runningFuelCostPerKm, true)
                  : '—'}
              </strong>
              <span>Fuel / km</span>
            </div>
            <div className="journey-snap-item">
              <strong>
                {journeyAnalytics.overallAvgSpeedKmh !== null
                  ? `${journeyAnalytics.overallAvgSpeedKmh}`
                  : '—'}
              </strong>
              <span>km/h Avg</span>
            </div>
          </button>
        </div>
      )}

      {/* Who Spent Summary */}
      {analytics.byPayer.length > 0 && (
        <div className="ios-section">
          <div className="ios-section-header">
            <span>WHO SPENT</span>
            <button
              type="button"
              className="ios-link-btn"
              onClick={() => onNavigate('reports')}
            >
              Details <ChevronRight size={14} />
            </button>
          </div>
          <div className="ios-card padded">
            {analytics.totalSpent > 0 && (
              <div className="stacked-bar">
                {analytics.byPayer
                  .filter((p) => p.total > 0)
                  .map((p) => (
                    <div
                      key={p.id}
                      style={{ width: `${p.pct}%`, backgroundColor: p.color }}
                      title={`${p.name}: ${formatINR(p.total)}`}
                    />
                  ))}
              </div>
            )}
            <div className="payer-grid">
              {analytics.byPayer.map((p) => (
                <div key={p.id} className="payer-stat-item">
                  <div className="payer-avatar" style={{ backgroundColor: p.color }}>
                    {p.initials}
                  </div>
                  <div className="payer-stat-text">
                    <div className="payer-stat-name">{p.name}</div>
                    <div className="payer-stat-meta">
                      {p.count} {p.count === 1 ? 'item' : 'items'} · {p.pct.toFixed(0)}%
                    </div>
                  </div>
                  <div className="payer-stat-amt">{formatINR(p.total)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Top Spending Categories */}
      {analytics.byCategory.length > 0 && (
        <div className="ios-section">
          <div className="ios-section-header">
            <span>TOP CATEGORIES</span>
            <button
              type="button"
              className="ios-link-btn"
              onClick={() => onNavigate('reports')}
            >
              Reports <ChevronRight size={14} />
            </button>
          </div>
          <div className="ios-card padded">
            {analytics.byCategory.slice(0, 4).map((cat) => (
              <div key={cat.id} className="mini-cat-row">
                <div className="mini-cat-top">
                  <span className="mini-cat-title">
                    <span>{cat.icon}</span> {cat.name}
                  </span>
                  <span className="mini-cat-amt">
                    {formatINR(cat.total)}{' '}
                    <small>({cat.pct.toFixed(0)}%)</small>
                  </span>
                </div>
                <div className="mini-bar-track">
                  <div
                    className="mini-bar-fill"
                    style={{ width: `${cat.pct}%`, backgroundColor: cat.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Expenses */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>RECENT EXPENSES</span>
          {analytics.expenseCount > 0 && (
            <button
              type="button"
              className="ios-link-btn"
              onClick={() => onNavigate('expenses')}
            >
              See All <ChevronRight size={14} />
            </button>
          )}
        </div>

        {recentExpenses.length === 0 ? (
          <div className="ios-card padded empty-state-mini">
            <p>No expenses logged for this trip yet. Tap "Add Expense" to record your first spend.</p>
          </div>
        ) : (
          <div className="ios-grouped-card">
            {recentExpenses.map((exp) => {
              const cat = catMap.get(exp.categoryId);
              const payer = payerMap.get(exp.payerId);
              const pm = pmMap.get(exp.paymentModeId);
              return (
                <button
                  key={exp.id}
                  type="button"
                  className="expense-row-btn"
                  onClick={() => onEditExpense(exp)}
                >
                  <div
                    className="expense-icon-circle"
                    style={{ backgroundColor: `${cat?.color || '#8E8E93'}20` }}
                  >
                    {cat?.icon || '📦'}
                  </div>
                  <div className="expense-main">
                    <div className="expense-title">{exp.title}</div>
                    <div className="expense-sub">
                      <span>{formatShortDate(exp.date)}</span>
                      {exp.time && <span>· {formatDisplayTime(exp.time)}</span>}
                      {pm && <span>· {pm.icon} {pm.name.split(' ')[0]}</span>}
                    </div>
                    {exp.place && (
                      <div className="expense-place">
                        <MapPin size={11} /> {exp.place}
                      </div>
                    )}
                  </div>
                  <div className="expense-right">
                    <div className="expense-amt">{formatINR(exp.amount)}</div>
                    <span
                      className="expense-payer-tag"
                      style={{
                        color: payer?.color || '#6E6E73',
                        backgroundColor: `${payer?.color || '#8E8E93'}16`,
                      }}
                    >
                      {payer?.name || 'Other'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
