import { useMemo, useState } from 'react';
import { MapPin, Plus, Search, X } from 'lucide-react';
import { formatDisplayDate, formatDisplayTime, formatINR } from '../engine';
import type { CategoryItem, Expense, PayerItem, PaymentModeItem, Trip } from '../types';

interface ExpensesTabProps {
  trip: Trip | null;
  expenses: Expense[];
  categories: CategoryItem[];
  payers: PayerItem[];
  paymentModes: PaymentModeItem[];
  onAddExpense: () => void;
  onEditExpense: (exp: Expense) => void;
}

export function ExpensesTab({
  trip,
  expenses,
  categories,
  payers,
  paymentModes,
  onAddExpense,
  onEditExpense,
}: ExpensesTabProps) {
  const [query, setQuery] = useState<string>('');
  const [selectedPayer, setSelectedPayer] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedMode, setSelectedMode] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'highest'>('newest');

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const payerMap = useMemo(() => new Map(payers.map((p) => [p.id, p])), [payers]);
  const pmMap = useMemo(() => new Map(paymentModes.map((m) => [m.id, m])), [paymentModes]);

  const filtered = useMemo(() => {
    if (!trip) return [];
    const q = query.trim().toLowerCase();
    const list = expenses.filter((e) => {
      if (e.tripId !== trip.id) return false;
      if (selectedPayer !== 'all' && e.payerId !== selectedPayer) return false;
      if (selectedCategory !== 'all' && e.categoryId !== selectedCategory) return false;
      if (selectedMode !== 'all' && e.paymentModeId !== selectedMode) return false;
      if (q) {
        const catName = (catMap.get(e.categoryId)?.name || '').toLowerCase();
        const payerName = (payerMap.get(e.payerId)?.name || '').toLowerCase();
        const pmName = (pmMap.get(e.paymentModeId)?.name || '').toLowerCase();
        const hay = `${e.title} ${e.place || ''} ${e.notes || ''} ${catName} ${payerName} ${pmName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'highest') {
      return [...list].sort((a, b) => b.amount - a.amount);
    }
    return [...list].sort((a, b) =>
      `${b.date} ${b.time} ${b.updatedAt}`.localeCompare(`${a.date} ${a.time} ${a.updatedAt}`)
    );
  }, [trip, expenses, query, selectedPayer, selectedCategory, selectedMode, sortBy, catMap, payerMap, pmMap]);

  const groupedByDate = useMemo(() => {
    if (sortBy === 'highest') {
      return [
        {
          date: 'highest',
          label: 'Sorted by Highest Amount',
          subtotal: filtered.reduce((s, e) => s + e.amount, 0),
          items: filtered,
        },
      ];
    }
    const groups = new Map<string, Expense[]>();
    for (const exp of filtered) {
      const key = exp.date || 'Unscheduled';
      const arr = groups.get(key) || [];
      arr.push(exp);
      groups.set(key, arr);
    }
    return Array.from(groups.entries()).map(([date, items]) => ({
      date,
      label: formatDisplayDate(date),
      subtotal: items.reduce((s, e) => s + e.amount, 0),
      items,
    }));
  }, [filtered, sortBy]);

  if (!trip) {
    return (
      <div className="page-content">
        <div className="ios-card padded empty-state-mini">
          <p>Create or select a trip first to view expenses.</p>
        </div>
      </div>
    );
  }

  const filteredTotal = filtered.reduce((s, e) => s + e.amount, 0);
  const hasFilters =
    Boolean(query.trim()) ||
    selectedPayer !== 'all' ||
    selectedCategory !== 'all' ||
    selectedMode !== 'all';

  return (
    <div className="page-content">
      {/* iOS Search Bar */}
      <div className="ios-search-wrap">
        <Search size={16} className="search-icon" />
        <input
          type="search"
          placeholder="Search place, item, category, notes..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="ios-search-input"
        />
        {query && (
          <button
            type="button"
            className="search-clear"
            onClick={() => setQuery('')}
            aria-label="Clear search"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Filter Selectors */}
      <div className="filter-bar">
        <select
          value={selectedPayer}
          onChange={(e) => setSelectedPayer(e.target.value)}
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
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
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

        <select
          value={selectedMode}
          onChange={(e) => setSelectedMode(e.target.value)}
          className="ios-filter-select"
          aria-label="Filter by payment mode"
        >
          <option value="all">Mode: All</option>
          {paymentModes.map((m) => (
            <option key={m.id} value={m.id}>
              {m.icon} {m.name}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'newest' | 'highest')}
          className="ios-filter-select"
          aria-label="Sort expenses"
        >
          <option value="newest">Sort: Date</option>
          <option value="highest">Sort: Amount</option>
        </select>
      </div>

      {/* Summary Bar */}
      <div className="ledger-summary-strip">
        <span>
          {filtered.length} {filtered.length === 1 ? 'expense' : 'expenses'}
          {hasFilters ? ' (filtered)' : ''}
        </span>
        <div className="ledger-summary-right">
          {hasFilters && (
            <button
              type="button"
              className="ios-link-btn"
              onClick={() => {
                setQuery('');
                setSelectedPayer('all');
                setSelectedCategory('all');
                setSelectedMode('all');
              }}
            >
              Reset
            </button>
          )}
          <strong>{formatINR(filteredTotal)}</strong>
        </div>
      </div>

      {/* Grouped Expense List */}
      {filtered.length === 0 ? (
        <div className="ios-card padded empty-state-mini">
          <p>{hasFilters ? 'No expenses match your filters.' : 'No expenses recorded yet.'}</p>
          {!hasFilters && (
            <button type="button" className="ios-primary-btn" onClick={onAddExpense}>
              <Plus size={16} /> Add Expense
            </button>
          )}
        </div>
      ) : (
        groupedByDate.map((group) => (
          <div key={group.date} className="ios-section">
            <div className="ios-section-header">
              <span>{group.label.toUpperCase()}</span>
              <span className="group-subtotal">{formatINR(group.subtotal)}</span>
            </div>
            <div className="ios-grouped-card">
              {group.items.map((exp) => {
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
                        {exp.time && <span>{formatDisplayTime(exp.time)}</span>}
                        {pm && (
                          <span>
                            {exp.time ? ' · ' : ''}
                            {pm.icon} {pm.name}
                          </span>
                        )}
                      </div>
                      {exp.place && (
                        <div className="expense-place">
                          <MapPin size={11} /> {exp.place}
                        </div>
                      )}
                      {exp.notes && <div className="expense-notes">{exp.notes}</div>}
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
          </div>
        ))
      )}
    </div>
  );
}
