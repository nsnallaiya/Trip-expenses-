import { Download, Printer } from 'lucide-react';
import { formatINR } from '../engine';
import type { AppSettings, Trip, TripAnalytics } from '../types';
import { DailyBarChart, DonutChart } from './Charts';

interface ReportsTabProps {
  trip: Trip | null;
  analytics: TripAnalytics | null;
  settings: AppSettings;
  onExportCSV: () => void;
  onPrintPDF: () => void;
}

export function ReportsTab({
  trip,
  analytics,
  settings,
  onExportCSV,
  onPrintPDF,
}: ReportsTabProps) {
  if (!trip || !analytics) {
    return (
      <div className="page-content">
        <div className="ios-card padded empty-state-mini">
          <p>Select or create a trip to view analytics and reports.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page-content">
      {/* Export Actions */}
      <div className="export-action-row">
        <button type="button" className="ios-secondary-btn" onClick={onExportCSV}>
          <Download size={16} /> Export CSV
        </button>
        <button type="button" className="ios-primary-btn" onClick={onPrintPDF}>
          <Printer size={16} /> Print / Save PDF
        </button>
      </div>

      {/* KPI Grid */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Total Spent</span>
          <strong className="kpi-value">{formatINR(analytics.totalSpent)}</strong>
          <span className="kpi-sub">
            {analytics.expenseCount} {analytics.expenseCount === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Daily Average</span>
          <strong className="kpi-value">{formatINR(analytics.dailyAverage)}</strong>
          <span className="kpi-sub">
            Across {analytics.daysCount} {analytics.daysCount === 1 ? 'day' : 'days'}
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Highest Spend</span>
          <strong className="kpi-value">
            {analytics.highestExpense ? formatINR(analytics.highestExpense.amount) : '₹0'}
          </strong>
          <span className="kpi-sub truncate">
            {analytics.highestExpense ? analytics.highestExpense.title : 'None yet'}
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">
            {analytics.totalKm !== null ? 'Road Cost / km' : 'Budget Status'}
          </span>
          <strong className="kpi-value">
            {analytics.costPerKm !== null
              ? `${formatINR(analytics.costPerKm, true)}`
              : trip.budget > 0
              ? `${analytics.budgetUsedPct.toFixed(0)}%`
              : 'No Limit'}
          </strong>
          <span className="kpi-sub">
            {analytics.totalKm !== null
              ? `${analytics.totalKm} km driven`
              : trip.budget > 0
              ? `of ${formatINR(trip.budget)}`
              : 'Set budget in trip'}
          </span>
        </div>
      </div>

      {/* Category Breakdown */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>SPENDING BY CATEGORY</span>
        </div>
        <div className="ios-card padded">
          {analytics.byCategory.length === 0 ? (
            <p className="empty-inline">Add expenses to view category charts.</p>
          ) : (
            <>
              <DonutChart items={analytics.byCategory} total={analytics.totalSpent} />
              <div className="breakdown-list">
                {analytics.byCategory.map((cat) => (
                  <div key={cat.id} className="breakdown-item">
                    <div className="breakdown-top">
                      <span className="breakdown-name">
                        <span className="dot" style={{ backgroundColor: cat.color }} />
                        {cat.icon} {cat.name}
                      </span>
                      <span className="breakdown-amt">
                        {formatINR(cat.total)} <small>({cat.pct.toFixed(1)}%)</small>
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
            </>
          )}
        </div>
      </div>

      {/* Who Spent & Equal Split Summary */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>WHO SPENT BREAKDOWN</span>
        </div>
        <div className="ios-card padded">
          {analytics.byPayer.map((p) => (
            <div key={p.id} className="breakdown-item">
              <div className="breakdown-top">
                <span className="breakdown-name">
                  <span className="payer-avatar small" style={{ backgroundColor: p.color }}>
                    {p.initials}
                  </span>
                  {p.name} <small>({p.count})</small>
                </span>
                <span className="breakdown-amt">
                  {formatINR(p.total)} <small>({p.pct.toFixed(1)}%)</small>
                </span>
              </div>
              <div className="mini-bar-track">
                <div
                  className="mini-bar-fill"
                  style={{ width: `${p.pct}%`, backgroundColor: p.color }}
                />
              </div>
            </div>
          ))}

          {settings.showSplitSettlement && analytics.totalSpent > 0 && analytics.byPayer.length >= 2 && (
            <div className="settlement-box">
              <div className="settlement-title">
                Equal Share Reference ({formatINR(analytics.byPayer[0].fairShare)} / person)
              </div>
              {analytics.settlements.length === 0 ? (
                <p className="settlement-line">Everyone spent equally — all settled!</p>
              ) : (
                analytics.settlements.map((s, idx) => (
                  <p key={idx} className="settlement-line">
                    <strong>{s.fromName}</strong> spent {formatINR(s.amount)} less than{' '}
                    <strong>{s.toName}</strong>
                  </p>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Day-by-Day Chart */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>DAY-BY-DAY SPENDING</span>
        </div>
        <div className="ios-card padded">
          <DailyBarChart days={analytics.byDay} />
        </div>
      </div>

      {/* Payment Mode Breakdown */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>PAYMENT MODES</span>
        </div>
        <div className="ios-card padded">
          {analytics.byPaymentMode.length === 0 ? (
            <p className="empty-inline">No payment mode records yet.</p>
          ) : (
            analytics.byPaymentMode.map((pm) => (
              <div key={pm.id} className="breakdown-item">
                <div className="breakdown-top">
                  <span className="breakdown-name">
                    {pm.icon} {pm.name} <small>({pm.count})</small>
                  </span>
                  <span className="breakdown-amt">
                    {formatINR(pm.total)} <small>({pm.pct.toFixed(0)}%)</small>
                  </span>
                </div>
                <div className="mini-bar-track">
                  <div
                    className="mini-bar-fill"
                    style={{ width: `${pm.pct}%`, backgroundColor: '#007AFF' }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
