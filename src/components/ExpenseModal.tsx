import { useEffect, useState, type FormEvent } from 'react';
import { Calendar, Clock, MapPin, Navigation, Trash2, X } from 'lucide-react';
import { detectCurrentPlace, getNowDateStr, getNowTimeStr } from '../engine';
import type {
  AppSettings,
  CategoryItem,
  Expense,
  PayerItem,
  PaymentModeItem,
} from '../types';

interface ExpenseModalProps {
  tripId: string;
  expense: Expense | null;
  categories: CategoryItem[];
  payers: PayerItem[];
  paymentModes: PaymentModeItem[];
  settings: AppSettings;
  recentPlaces: string[];
  onClose: () => void;
  onSave: (payload: Omit<Expense, 'id' | 'createdAt' | 'updatedAt'>, existingId?: string) => void;
  onDelete?: (id: string) => void;
}

export function ExpenseModal({
  tripId,
  expense,
  categories,
  payers,
  paymentModes,
  settings,
  recentPlaces,
  onClose,
  onSave,
  onDelete,
}: ExpenseModalProps) {
  const isEdit = Boolean(expense);

  const [amount, setAmount] = useState<string>(expense ? String(expense.amount) : '');
  const [categoryId, setCategoryId] = useState<string>(
    expense?.categoryId || categories[0]?.id || ''
  );
  const [payerId, setPayerId] = useState<string>(expense?.payerId || payers[0]?.id || '');
  const [paymentModeId, setPaymentModeId] = useState<string>(
    expense?.paymentModeId || paymentModes[0]?.id || ''
  );
  const [title, setTitle] = useState<string>(expense?.title || '');
  const [date, setDate] = useState<string>(
    expense?.date ?? (settings.autoCaptureDateTime ? getNowDateStr() : '')
  );
  const [time, setTime] = useState<string>(
    expense?.time ?? (settings.autoCaptureDateTime ? getNowTimeStr() : '')
  );
  const [place, setPlace] = useState<string>(expense?.place || '');
  const [notes, setNotes] = useState<string>(expense?.notes || '');

  const [locLoading, setLocLoading] = useState<boolean>(false);
  const [locStatus, setLocStatus] = useState<string>('');
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const handleDetectLocation = async () => {
    setLocLoading(true);
    setLocStatus('');
    try {
      const res = await detectCurrentPlace();
      setPlace(res.place);
      setLocStatus(
        res.source === 'nominatim'
          ? 'Location detected'
          : 'Offline — saved GPS coordinates'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to detect location';
      setLocStatus(msg);
    } finally {
      setLocLoading(false);
    }
  };

  useEffect(() => {
    if (!isEdit && settings.autoCaptureLocation) {
      void handleDetectLocation();
    }
    // Run only once on modal mount for new expense
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bumpAmount = (delta: number) => {
    const cur = parseFloat(amount) || 0;
    setAmount(String(cur + delta));
    setErrorMsg('');
  };

  const submitExpense = () => {
    const numericAmount = parseFloat(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setErrorMsg('Please enter a valid amount greater than ₹0.');
      return;
    }
    const chosenCat = categories.find((c) => c.id === categoryId);
    const finalTitle = title.trim() || chosenCat?.name || 'Trip Expense';

    onSave(
      {
        tripId,
        amount: Math.round(numericAmount * 100) / 100,
        categoryId: categoryId || categories[0]?.id || '',
        payerId: payerId || payers[0]?.id || '',
        paymentModeId: paymentModeId || paymentModes[0]?.id || '',
        title: finalTitle,
        date: date || getNowDateStr(),
        time: time || getNowTimeStr(),
        place: place.trim() || undefined,
        notes: notes.trim() || undefined,
      },
      expense?.id
    );
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submitExpense();
  };

  return (
    <div className="ios-sheet-backdrop" onClick={onClose}>
      <div className="ios-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="ios-sheet-grabber" />
        <div className="ios-sheet-header">
          <button type="button" className="ios-text-btn" onClick={onClose}>
            Cancel
          </button>
          <h3>{isEdit ? 'Edit Expense' : 'New Expense'}</h3>
          <button type="button" className="ios-text-btn primary" onClick={submitExpense}>
            Save
          </button>
        </div>

        <form className="ios-sheet-body" onSubmit={handleSubmit}>
          {/* Amount Hero Input */}
          <div className="amount-hero-card">
            <span className="amount-rupee">₹</span>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              placeholder="0"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setErrorMsg('');
              }}
              className="amount-hero-input"
              autoFocus={!isEdit}
            />
          </div>

          <div className="quick-chip-row">
            {[100, 250, 500, 1000, 2000].map((v) => (
              <button
                key={v}
                type="button"
                className="quick-chip"
                onClick={() => bumpAmount(v)}
              >
                +₹{v}
              </button>
            ))}
          </div>

          {errorMsg && <div className="ios-error-banner">{errorMsg}</div>}

          {/* Who Spent (Spender Master) */}
          <div className="ios-form-section">
            <label className="ios-section-label">WHO SPENT</label>
            <div className="pill-wrap">
              {payers.map((p) => {
                const active = p.id === payerId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`payer-pill ${active ? 'active' : ''}`}
                    style={
                      active
                        ? { backgroundColor: p.color, borderColor: p.color, color: '#fff' }
                        : undefined
                    }
                    onClick={() => setPayerId(p.id)}
                  >
                    <span
                      className="payer-dot"
                      style={{ backgroundColor: active ? '#fff' : p.color }}
                    />
                    {p.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Category Selector */}
          <div className="ios-form-section">
            <label className="ios-section-label">EXPENSE CATEGORY</label>
            <div className="cat-grid">
              {categories.map((cat) => {
                const active = cat.id === categoryId;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className={`cat-chip ${active ? 'active' : ''}`}
                    style={
                      active
                        ? { borderColor: cat.color, backgroundColor: `${cat.color}18` }
                        : undefined
                    }
                    onClick={() => setCategoryId(cat.id)}
                  >
                    <span className="cat-chip-emoji">{cat.icon}</span>
                    <span className="cat-chip-name">{cat.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Payment Mode */}
          <div className="ios-form-section">
            <label className="ios-section-label">PAYMENT MODE</label>
            <div className="pill-wrap">
              {paymentModes.map((pm) => {
                const active = pm.id === paymentModeId;
                return (
                  <button
                    key={pm.id}
                    type="button"
                    className={`mode-pill ${active ? 'active' : ''}`}
                    onClick={() => setPaymentModeId(pm.id)}
                  >
                    <span>{pm.icon}</span>
                    <span>{pm.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Details Card */}
          <div className="ios-form-section">
            <label className="ios-section-label">DETAILS & OPTIONAL CAPTURE</label>
            <div className="ios-grouped-card">
              <div className="ios-field-row">
                <span className="ios-field-label">Description</span>
                <input
                  type="text"
                  placeholder="Optional (defaults to category)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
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

              <div className="ios-field-row">
                <span className="ios-field-label icon-label">
                  <MapPin size={15} /> Place
                </span>
                <div className="ios-inline-actions">
                  <input
                    type="text"
                    placeholder="Optional place / town"
                    value={place}
                    onChange={(e) => setPlace(e.target.value)}
                    className="ios-field-input"
                  />
                  <button
                    type="button"
                    className="ios-mini-btn primary"
                    disabled={locLoading}
                    onClick={() => void handleDetectLocation()}
                  >
                    <Navigation size={12} />
                    {locLoading ? '...' : 'GPS'}
                  </button>
                </div>
              </div>

              {locStatus && <div className="ios-field-hint">{locStatus}</div>}

              {recentPlaces.length > 0 && (
                <div className="recent-places-row">
                  {recentPlaces.map((rp) => (
                    <button
                      key={rp}
                      type="button"
                      className="recent-place-chip"
                      onClick={() => setPlace(rp)}
                    >
                      📍 {rp}
                    </button>
                  ))}
                </div>
              )}

              <div className="ios-field-row">
                <span className="ios-field-label">Notes</span>
                <input
                  type="text"
                  placeholder="Optional remark, bill #, litres..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="ios-field-input"
                />
              </div>
            </div>
          </div>

          <button type="submit" className="ios-primary-btn full-width">
            {isEdit ? 'Update Expense' : 'Save Expense'}
          </button>

          {isEdit && expense && onDelete && (
            <div className="delete-zone">
              {!confirmDelete ? (
                <button
                  type="button"
                  className="ios-danger-btn full-width"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 size={16} /> Delete Expense
                </button>
              ) : (
                <div className="confirm-delete-box">
                  <span>Delete this expense permanently?</span>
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
                      onClick={() => onDelete(expense.id)}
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
