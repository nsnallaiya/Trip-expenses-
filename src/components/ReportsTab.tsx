import { useMemo, useState } from 'react';
import { Download, FileText, Filter, Share2, TrendingUp } from 'lucide-react';
import { TRIP_TYPE_META } from '../defaults';
import {
  buildWhatsAppTripSummary,
  computeBudgetBurnRate,
  computeCategoryPayerMatrix,
  computeCrossTripComparison,
  computePlaceBreakdown,
  computeTripAnalytics,
  filterExpensesForReport,
  formatINR,
} from '../engine';
import { generateAndShareTripPdf } from '../pdfReport';
import type {
  AppSettings,
  CategoryItem,
  Expense,
  JourneyAnalytics,
  JourneyEntry,
  PayerItem,
  PaymentModeItem,
  PdfTemplateId,
  ReportFilter,
  Trip,
} from '../types';
import { DailyBarChart, DonutChart } from './Charts';

interface ReportsTabProps {
  trip: Trip | null;
  trips: Trip[];
  allExpenses: Expense[];
  allJourneyEntries: JourneyEntry[];
  journeyAnalytics: JourneyAnalytics | null;
  categories: CategoryItem[];
  payers: PayerItem[];
  paymentModes: PaymentModeItem[];
  settings: AppSettings;
  onExportCSV: (filteredExpenses: Expense[]) => void;
}

export function ReportsTab({
  trip,
  trips,
  allExpenses,
  allJourneyEntries,
  journeyAnalytics,
  categories,
  payers,
  paymentModes,
  settings,
  onExportCSV,
}: ReportsTabProps) {
  const [filter, setFilter] = useState<ReportFilter>({
    dateFrom: '',
    dateTo: '',
    payerId: 'all',
    categoryId: 'all',
  });
  const [pdfTemplate, setPdfTemplate] = useState<PdfTemplateId>('full_audit');
  const [pdfBusy, setPdfBusy] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'overview' | 'places' | 'matrix' | 'compare'>('overview');
  const [toast, setToast] = useState<string>('');

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3200);
  };

  const filteredExpenses = useMemo(() => {
    if (!trip) return [];
    return filterExpensesForReport(trip, allExpenses, filter);
  }, [trip, allExpenses, filter]);

  const filteredAnalytics = useMemo(() => {
    if (!trip) return null;
    return computeTripAnalytics(trip, filteredExpenses, categories, payers, paymentModes);
  }, [trip, filteredExpenses, categories, payers, paymentModes]);

  const placeBreakdown = useMemo(
    () => computePlaceBreakdown(filteredExpenses),
    [filteredExpenses]
  );

  const matrix = useMemo(
    () => computeCategoryPayerMatrix(filteredExpenses, categories, payers),
    [filteredExpenses, categories, payers]
  );

  const burnRate = useMemo(() => {
    if (!trip || !filteredAnalytics) return null;
    return computeBudgetBurnRate(trip, filteredAnalytics.totalSpent, filteredAnalytics.daysCount);
  }, [trip, filteredAnalytics]);

  const crossTripRows = useMemo(
    () => computeCrossTripComparison(trips, allExpenses, allJourneyEntries),
    [trips, allExpenses, allJourneyEntries]
  );

  if (!trip || !filteredAnalytics) {
    return (
      <div className="page-content">
        <div className="ios-card padded empty-state-mini">
          <p>Select or create a trip to view analytics, charts, and formatted PDF reports.</p>
        </div>
      </div>
    );
  }

  const hasFilters = Boolean(
    filter.dateFrom || filter.dateTo || filter.payerId !== 'all' || filter.categoryId !== 'all'
  );

  const filterNoteParts: string[] = [];
  if (filter.dateFrom || filter.dateTo) {
    filterNoteParts.push(`${filter.dateFrom || 'Start'} to ${filter.dateTo || 'End'}`);
  }
  if (filter.payerId !== 'all') {
    const pName = payers.find((p) => p.id === filter.payerId)?.name;
    if (pName) filterNoteParts.push(`Who: ${pName}`);
  }
  if (filter.categoryId !== 'all') {
    const cName = categories.find((c) => c.id === filter.categoryId)?.name;
    if (cName) filterNoteParts.push(`Cat: ${cName}`);
  }
  const filterNote = filterNoteParts.join(' · ') || undefined;

  const handleGeneratePdf = async () => {
    setPdfBusy(true);
    try {
      const outcome = await generateAndShareTripPdf({
        template: pdfTemplate,
        trip,
        analytics: filteredAnalytics,
        journeyAnalytics,
        expenses: filteredExpenses,
        categories,
        payers,
        paymentModes,
        filterNote,
      });
      flash(
        outcome === 'shared'
          ? 'PDF ready in Share Sheet (Save to Files / WhatsApp / Print)'
          : 'Formatted PDF downloaded'
      );
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to generate PDF');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleShareWhatsAppText = async () => {
    const summaryText = buildWhatsAppTripSummary(
      trip,
      filteredAnalytics,
      journeyAnalytics,
      filterNote
    );
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `NSN Trip Ledger · ${trip.name}`,
          text: summaryText,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(summaryText);
      flash('WhatsApp summary copied to clipboard');
    } catch {
      flash('Could not copy summary');
    }
  };

  const distanceDisplay =
    journeyAnalytics && journeyAnalytics.totalDistanceKm > 0
      ? journeyAnalytics.totalDistanceKm
      : filteredAnalytics.totalKm;
  const costPerKmDisplay =
    journeyAnalytics && journeyAnalytics.tripCostPerKm !== null
      ? journeyAnalytics.tripCostPerKm
      : filteredAnalytics.costPerKm;

  return (
    <div className="page-content">
      {toast && <div className="ios-toast">{toast}</div>}

      {/* FORMATTED PDF BUILDER & EXPORT SUITE */}
      <div className="ios-card padded pdf-builder-card">
        <div className="pdf-builder-top">
          <div className="pdf-builder-title">
            <FileText size={16} className="snap-icon" />
            <span>Formatted A4 PDF Report</span>
          </div>
          <span className="pdf-badge">iPhone Share / Save</span>
        </div>

        <div className="pdf-template-grid">
          <button
            type="button"
            className={`pdf-tpl-btn ${pdfTemplate === 'executive' ? 'active' : ''}`}
            onClick={() => setPdfTemplate('executive')}
          >
            <strong>Executive</strong>
            <span>KPIs &amp; Totals</span>
          </button>
          <button
            type="button"
            className={`pdf-tpl-btn ${pdfTemplate === 'full_audit' ? 'active' : ''}`}
            onClick={() => setPdfTemplate('full_audit')}
          >
            <strong>Full Audit</strong>
            <span>All Ledgers</span>
          </button>
          <button
            type="button"
            className={`pdf-tpl-btn ${pdfTemplate === 'vehicle_log' ? 'active' : ''}`}
            onClick={() => setPdfTemplate('vehicle_log')}
          >
            <strong>Vehicle Log</strong>
            <span>Odo &amp; km/L</span>
          </button>
        </div>

        <button
          type="button"
          className="ios-primary-btn full-width"
          disabled={pdfBusy}
          onClick={() => void handleGeneratePdf()}
        >
          <FileText size={16} />
          {pdfBusy ? 'Building Formatted PDF...' : 'Generate & Share Formatted PDF'}
        </button>

        <div className="export-action-row" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="ios-secondary-btn"
            style={{ padding: '10px 12px', fontSize: 13.5 }}
            onClick={() => onExportCSV(filteredExpenses)}
          >
            <Download size={15} /> Export CSV
          </button>
          <button
            type="button"
            className="ios-secondary-btn"
            style={{ padding: '10px 12px', fontSize: 13.5 }}
            onClick={() => void handleShareWhatsAppText()}
          >
            <Share2 size={15} /> WhatsApp Text
          </button>
        </div>
      </div>

      {/* INTERACTIVE REPORT FILTERS */}
      <div className="ios-section" style={{ marginTop: 14 }}>
        <div className="ios-section-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Filter size={12} /> REPORT FILTERS {hasFilters ? '(ACTIVE)' : ''}
          </span>
          {hasFilters && (
            <button
              type="button"
              className="ios-link-btn"
              onClick={() =>
                setFilter({ dateFrom: '', dateTo: '', payerId: 'all', categoryId: 'all' })
              }
            >
              Reset
            </button>
          )}
        </div>
        <div className="filter-bar" style={{ marginTop: 0 }}>
          <input
            type="date"
            value={filter.dateFrom}
            onChange={(e) => setFilter((f) => ({ ...f, dateFrom: e.target.value }))}
            className="ios-filter-select"
            aria-label="From date"
            title="From date"
          />
          <input
            type="date"
            value={filter.dateTo}
            onChange={(e) => setFilter((f) => ({ ...f, dateTo: e.target.value }))}
            className="ios-filter-select"
            aria-label="To date"
            title="To date"
          />
          <select
            value={filter.payerId}
            onChange={(e) => setFilter((f) => ({ ...f, payerId: e.target.value }))}
            className="ios-filter-select"
            aria-label="Filter by person"
          >
            <option value="all">Who: All</option>
            {payers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={filter.categoryId}
            onChange={(e) => setFilter((f) => ({ ...f, categoryId: e.target.value }))}
            className="ios-filter-select"
            aria-label="Filter by category"
          >
            <option value="all">Category: All</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* REPORT SUB-VIEW SWITCHER */}
      <div className="report-view-tabs">
        <button
          type="button"
          className={viewMode === 'overview' ? 'active' : ''}
          onClick={() => setViewMode('overview')}
        >
          Overview
        </button>
        <button
          type="button"
          className={viewMode === 'places' ? 'active' : ''}
          onClick={() => setViewMode('places')}
        >
          Places
        </button>
        <button
          type="button"
          className={viewMode === 'matrix' ? 'active' : ''}
          onClick={() => setViewMode('matrix')}
        >
          Matrix
        </button>
        <button
          type="button"
          className={viewMode === 'compare' ? 'active' : ''}
          onClick={() => setViewMode('compare')}
        >
          All Trips
        </button>
      </div>

      {/* VIEW 1: OVERVIEW (KPIs, Burn-Rate, Donut, Who Spent, Daily, Modes) */}
      {viewMode === 'overview' && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <span className="kpi-label">Total Spent</span>
              <strong className="kpi-value">{formatINR(filteredAnalytics.totalSpent)}</strong>
              <span className="kpi-sub">
                {filteredAnalytics.expenseCount}{' '}
                {filteredAnalytics.expenseCount === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">Daily Average</span>
              <strong className="kpi-value">{formatINR(filteredAnalytics.dailyAverage)}</strong>
              <span className="kpi-sub">
                Across {filteredAnalytics.daysCount}{' '}
                {filteredAnalytics.daysCount === 1 ? 'day' : 'days'}
              </span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">Highest Spend</span>
              <strong className="kpi-value">
                {filteredAnalytics.highestExpense
                  ? formatINR(filteredAnalytics.highestExpense.amount)
                  : '₹0'}
              </strong>
              <span className="kpi-sub truncate">
                {filteredAnalytics.highestExpense ? filteredAnalytics.highestExpense.title : 'None'}
              </span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">
                {distanceDisplay ? 'All-In Cost / km' : 'Budget Status'}
              </span>
              <strong className="kpi-value">
                {costPerKmDisplay !== null
                  ? formatINR(costPerKmDisplay, true)
                  : trip.budget > 0
                  ? `${filteredAnalytics.budgetUsedPct.toFixed(0)}%`
                  : 'No Limit'}
              </strong>
              <span className="kpi-sub">
                {distanceDisplay
                  ? `${distanceDisplay} km driven`
                  : trip.budget > 0
                  ? `of ${formatINR(trip.budget)}`
                  : 'Set budget in trip'}
              </span>
            </div>
          </div>

          {/* BUDGET BURN-RATE & PROJECTION */}
          {burnRate && !hasFilters && (
            <div className="ios-section">
              <div className="ios-section-header">
                <span>BUDGET BURN-RATE &amp; PROJECTION</span>
                <TrendingUp size={13} />
              </div>
              <div className="ios-card padded">
                <div className="burn-grid">
                  <div>
                    <span className="live-calc-lbl">Planned / Day</span>
                    <strong>{formatINR(burnRate.plannedDaily)}</strong>
                    <small>{burnRate.plannedDays}d trip</small>
                  </div>
                  <div>
                    <span className="live-calc-lbl">Actual / Day</span>
                    <strong
                      style={{
                        color:
                          burnRate.actualDaily > burnRate.plannedDaily ? '#FF3B30' : '#167934',
                      }}
                    >
                      {formatINR(burnRate.actualDaily)}
                    </strong>
                    <small>Day {burnRate.elapsedDays}</small>
                  </div>
                  <div>
                    <span className="live-calc-lbl">Projected End</span>
                    <strong>{formatINR(burnRate.projectedTotal)}</strong>
                    <small
                      style={{
                        color: burnRate.projectedVariance >= 0 ? '#167934' : '#FF3B30',
                      }}
                    >
                      {burnRate.projectedVariance >= 0
                        ? `${formatINR(burnRate.projectedVariance)} surplus`
                        : `${formatINR(Math.abs(burnRate.projectedVariance))} over`}
                    </small>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Category Breakdown */}
          <div className="ios-section">
            <div className="ios-section-header">
              <span>SPENDING BY CATEGORY</span>
            </div>
            <div className="ios-card padded">
              {filteredAnalytics.byCategory.length === 0 ? (
                <p className="empty-inline">No expenses match the current selection.</p>
              ) : (
                <>
                  <DonutChart
                    items={filteredAnalytics.byCategory}
                    total={filteredAnalytics.totalSpent}
                  />
                  <div className="breakdown-list">
                    {filteredAnalytics.byCategory.map((cat) => (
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

          {/* Who Spent */}
          <div className="ios-section">
            <div className="ios-section-header">
              <span>WHO SPENT BREAKDOWN</span>
            </div>
            <div className="ios-card padded">
              {filteredAnalytics.byPayer.map((p) => (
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

              {settings.showSplitSettlement &&
                filteredAnalytics.totalSpent > 0 &&
                filteredAnalytics.byPayer.length >= 2 && (
                  <div className="settlement-box">
                    <div className="settlement-title">
                      Equal Share Reference ({formatINR(filteredAnalytics.byPayer[0].fairShare)} /
                      person)
                    </div>
                    {filteredAnalytics.settlements.length === 0 ? (
                      <p className="settlement-line">Everyone spent equally — all settled!</p>
                    ) : (
                      filteredAnalytics.settlements.map((s, idx) => (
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
              <DailyBarChart days={filteredAnalytics.byDay} />
            </div>
          </div>

          {/* Payment Mode Breakdown */}
          <div className="ios-section">
            <div className="ios-section-header">
              <span>PAYMENT MODES</span>
            </div>
            <div className="ios-card padded">
              {filteredAnalytics.byPaymentMode.length === 0 ? (
                <p className="empty-inline">No payment mode records yet.</p>
              ) : (
                filteredAnalytics.byPaymentMode.map((pm) => (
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
        </>
      )}

      {/* VIEW 2: PLACE-WISE SPENDING BREAKDOWN */}
      {viewMode === 'places' && (
        <div className="ios-section" style={{ marginTop: 14 }}>
          <div className="ios-section-header">
            <span>SPENDING BY PLACE / TOWN ({placeBreakdown.length})</span>
          </div>
          <div className="ios-card padded">
            {placeBreakdown.length === 0 ? (
              <p className="empty-inline">No expenses recorded yet.</p>
            ) : (
              placeBreakdown.map((pl) => (
                <div key={pl.place} className="breakdown-item">
                  <div className="breakdown-top">
                    <span className="breakdown-name truncate">
                      📍 {pl.place} <small>({pl.count})</small>
                    </span>
                    <span className="breakdown-amt">
                      {formatINR(pl.total)} <small>({pl.pct.toFixed(1)}%)</small>
                    </span>
                  </div>
                  <div className="mini-bar-track">
                    <div
                      className="mini-bar-fill"
                      style={{ width: `${pl.pct}%`, backgroundColor: '#5856D6' }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* VIEW 3: CATEGORY × WHO SPENT MATRIX */}
      {viewMode === 'matrix' && (
        <div className="ios-section" style={{ marginTop: 14 }}>
          <div className="ios-section-header">
            <span>CATEGORY × WHO SPENT MATRIX</span>
          </div>
          <div className="ios-card padded">
            {matrix.categories.length === 0 ? (
              <p className="empty-inline">Add expenses to view the pivot matrix.</p>
            ) : (
              <div className="matrix-scroll">
                <table className="ios-matrix-table">
                  <thead>
                    <tr>
                      <th>Category</th>
                      {matrix.payers.map((p) => (
                        <th key={p.id} className="num">
                          {p.name}
                        </th>
                      ))}
                      <th className="num">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matrix.categories.map((cat) => (
                      <tr key={cat.id}>
                        <td>
                          {cat.icon} {cat.name}
                        </td>
                        {matrix.payers.map((p) => (
                          <td key={p.id} className="num">
                            {matrix.cells[cat.id]?.[p.id]
                              ? formatINR(matrix.cells[cat.id][p.id])
                              : '—'}
                          </td>
                        ))}
                        <td className="num strong">{formatINR(matrix.rowTotals[cat.id] || 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>Total</td>
                      {matrix.payers.map((p) => (
                        <td key={p.id} className="num">
                          {formatINR(matrix.colTotals[p.id] || 0)}
                        </td>
                      ))}
                      <td className="num">{formatINR(matrix.grandTotal)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 4: CROSS-TRIP COMPARISON */}
      {viewMode === 'compare' && (
        <div className="ios-section" style={{ marginTop: 14 }}>
          <div className="ios-section-header">
            <span>CROSS-TRIP COMPARISON ({crossTripRows.length} TRIPS)</span>
          </div>
          <div className="ios-card padded">
            {crossTripRows.length === 0 ? (
              <p className="empty-inline">Create trips to compare performance side-by-side.</p>
            ) : (
              <div className="matrix-scroll">
                <table className="ios-matrix-table">
                  <thead>
                    <tr>
                      <th>Trip</th>
                      <th className="num">Total</th>
                      <th className="num">/ Day</th>
                      <th className="num">km</th>
                      <th className="num">km/L</th>
                      <th className="num">Fuel/km</th>
                    </tr>
                  </thead>
                  <tbody>
                    {crossTripRows.map((r) => (
                      <tr key={r.tripId} className={r.tripId === trip.id ? 'highlight-row' : ''}>
                        <td>
                          {TRIP_TYPE_META[r.type].emoji} {r.name}
                        </td>
                        <td className="num strong">{formatINR(r.totalSpent)}</td>
                        <td className="num">{formatINR(r.dailyAvg)}</td>
                        <td className="num">{r.totalKm > 0 ? r.totalKm : '—'}</td>
                        <td className="num">{r.avgKmpl !== null ? r.avgKmpl : '—'}</td>
                        <td className="num">
                          {r.fuelCostPerKm !== null ? formatINR(r.fuelCostPerKm, true) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
