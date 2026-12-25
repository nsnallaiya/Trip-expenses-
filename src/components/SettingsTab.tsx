import { useRef, useState, type ChangeEvent } from 'react';
import {
  ChevronRight,
  CreditCard,
  Download,
  Map as MapIcon,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { CATEGORY_EMOJIS, MASTER_COLORS, PAYMENT_EMOJIS } from '../defaults';
import { generateId, makeInitials } from '../engine';
import type { AppData, AppSettings, CategoryItem, PayerItem, PaymentModeItem } from '../types';

interface SettingsTabProps {
  data: AppData;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSaveCategories: (items: CategoryItem[]) => void;
  onSavePayers: (items: PayerItem[]) => void;
  onSavePaymentModes: (items: PaymentModeItem[]) => void;
  onResetDefaultMasters: (kind: 'categories' | 'payers' | 'modes') => void;
  onExportJSON: () => void;
  onImportJSON: (text: string) => void;
  onLoadSample: () => void;
  onClearAll: () => void;
  onOpenTrips: () => void;
}

type MasterPanel = null | 'categories' | 'payers' | 'modes';

export function SettingsTab({
  data,
  onUpdateSettings,
  onSaveCategories,
  onSavePayers,
  onSavePaymentModes,
  onResetDefaultMasters,
  onExportJSON,
  onImportJSON,
  onLoadSample,
  onClearAll,
  onOpenTrips,
}: SettingsTabProps) {
  const [activePanel, setActivePanel] = useState<MasterPanel>(null);
  const [confirmClear, setConfirmClear] = useState<boolean>(false);
  const [toast, setToast] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Editor state for Masters
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState<string>('');
  const [editIcon, setEditIcon] = useState<string>('📦');
  const [editColor, setEditColor] = useState<string>('#007AFF');
  const [showEditor, setShowEditor] = useState<boolean>(false);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 2800);
  };

  const openAddMaster = (panel: MasterPanel) => {
    setEditId(null);
    setEditName('');
    setEditIcon(panel === 'modes' ? '📱' : '📦');
    setEditColor(MASTER_COLORS[0]);
    setShowEditor(true);
  };

  const openEditCategory = (cat: CategoryItem) => {
    setEditId(cat.id);
    setEditName(cat.name);
    setEditIcon(cat.icon);
    setEditColor(cat.color);
    setShowEditor(true);
  };

  const openEditPayer = (payer: PayerItem) => {
    setEditId(payer.id);
    setEditName(payer.name);
    setEditColor(payer.color);
    setShowEditor(true);
  };

  const openEditMode = (mode: PaymentModeItem) => {
    setEditId(mode.id);
    setEditName(mode.name);
    setEditIcon(mode.icon);
    setShowEditor(true);
  };

  const saveMasterItem = () => {
    const trimmed = editName.trim();
    if (!trimmed) return;

    if (activePanel === 'categories') {
      if (editId) {
        onSaveCategories(
          data.categories.map((c) =>
            c.id === editId ? { ...c, name: trimmed, icon: editIcon, color: editColor } : c
          )
        );
      } else {
        onSaveCategories([
          ...data.categories,
          { id: generateId('cat'), name: trimmed, icon: editIcon, color: editColor },
        ]);
      }
    } else if (activePanel === 'payers') {
      if (editId) {
        onSavePayers(
          data.payers.map((p) =>
            p.id === editId
              ? { ...p, name: trimmed, color: editColor, initials: makeInitials(trimmed) }
              : p
          )
        );
      } else {
        onSavePayers([
          ...data.payers,
          {
            id: generateId('payer'),
            name: trimmed,
            color: editColor,
            initials: makeInitials(trimmed),
          },
        ]);
      }
    } else if (activePanel === 'modes') {
      if (editId) {
        onSavePaymentModes(
          data.paymentModes.map((m) =>
            m.id === editId ? { ...m, name: trimmed, icon: editIcon } : m
          )
        );
      } else {
        onSavePaymentModes([
          ...data.paymentModes,
          { id: generateId('pm'), name: trimmed, icon: editIcon },
        ]);
      }
    }

    setShowEditor(false);
    flash(editId ? 'Master item updated' : 'Master item added');
  };

  const deleteMasterItem = (kind: 'categories' | 'payers' | 'modes', id: string) => {
    if (kind === 'categories') {
      if (data.categories.length <= 1) {
        flash('At least one category must remain.');
        return;
      }
      onSaveCategories(data.categories.filter((c) => c.id !== id));
    } else if (kind === 'payers') {
      if (data.payers.length <= 1) {
        flash('At least one person must remain.');
        return;
      }
      onSavePayers(data.payers.filter((p) => p.id !== id));
    } else {
      if (data.paymentModes.length <= 1) {
        flash('At least one payment mode must remain.');
        return;
      }
      onSavePaymentModes(data.paymentModes.filter((m) => m.id !== id));
    }
    flash('Item deleted');
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        try {
          onImportJSON(reader.result);
          flash('Backup restored successfully');
        } catch (err) {
          flash(err instanceof Error ? err.message : 'Invalid backup file');
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Sub-view for editing Masters
  if (activePanel !== null) {
    const panelTitle =
      activePanel === 'categories'
        ? 'Expense Categories'
        : activePanel === 'payers'
        ? 'Who Spent (People)'
        : 'Payment Modes';

    return (
      <div className="page-content">
        <div className="subview-header">
          <button
            type="button"
            className="ios-text-btn primary"
            onClick={() => {
              setActivePanel(null);
              setShowEditor(false);
            }}
          >
            ‹ Settings
          </button>
          <h3>{panelTitle}</h3>
          <button
            type="button"
            className="ios-text-btn primary"
            onClick={() => openAddMaster(activePanel)}
          >
            <Plus size={18} />
          </button>
        </div>

        {toast && <div className="ios-toast">{toast}</div>}

        {showEditor && (
          <div className="ios-card padded master-editor-card">
            <div className="master-editor-top">
              <strong>{editId ? 'Edit Item' : 'Add New Item'}</strong>
              <button
                type="button"
                className="icon-circle-btn"
                onClick={() => setShowEditor(false)}
              >
                <X size={15} />
              </button>
            </div>

            <input
              type="text"
              placeholder={
                activePanel === 'payers'
                  ? 'Name (e.g., Me, Wife, Son)'
                  : activePanel === 'modes'
                  ? 'Mode (e.g., UPI, Cash, FASTag)'
                  : 'Category name'
              }
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="ios-standalone-input"
              autoFocus
            />

            {(activePanel === 'categories' || activePanel === 'modes') && (
              <div className="picker-block">
                <span className="ios-section-label">ICON</span>
                <div className="emoji-picker-grid">
                  {(activePanel === 'categories' ? CATEGORY_EMOJIS : PAYMENT_EMOJIS).map((em) => (
                    <button
                      key={em}
                      type="button"
                      className={`emoji-opt ${editIcon === em ? 'active' : ''}`}
                      onClick={() => setEditIcon(em)}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(activePanel === 'categories' || activePanel === 'payers') && (
              <div className="picker-block">
                <span className="ios-section-label">COLOR</span>
                <div className="color-picker-row">
                  {MASTER_COLORS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      className={`color-swatch ${editColor === col ? 'active' : ''}`}
                      style={{ backgroundColor: col }}
                      onClick={() => setEditColor(col)}
                      aria-label={`Color ${col}`}
                    />
                  ))}
                </div>
              </div>
            )}

            <button type="button" className="ios-primary-btn full-width" onClick={saveMasterItem}>
              {editId ? 'Save Changes' : 'Add to Master'}
            </button>
          </div>
        )}

        <div className="ios-grouped-card">
          {activePanel === 'categories' &&
            data.categories.map((cat) => (
              <div key={cat.id} className="master-row">
                <div className="master-row-left">
                  <span
                    className="expense-icon-circle small"
                    style={{ backgroundColor: `${cat.color}22` }}
                  >
                    {cat.icon}
                  </span>
                  <span className="master-row-name">{cat.name}</span>
                </div>
                <div className="master-row-actions">
                  <button
                    type="button"
                    className="icon-circle-btn"
                    onClick={() => openEditCategory(cat)}
                    aria-label={`Edit ${cat.name}`}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-circle-btn danger"
                    onClick={() => deleteMasterItem('categories', cat.id)}
                    aria-label={`Delete ${cat.name}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}

          {activePanel === 'payers' &&
            data.payers.map((p) => (
              <div key={p.id} className="master-row">
                <div className="master-row-left">
                  <span className="payer-avatar small" style={{ backgroundColor: p.color }}>
                    {p.initials}
                  </span>
                  <span className="master-row-name">{p.name}</span>
                </div>
                <div className="master-row-actions">
                  <button
                    type="button"
                    className="icon-circle-btn"
                    onClick={() => openEditPayer(p)}
                    aria-label={`Edit ${p.name}`}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-circle-btn danger"
                    onClick={() => deleteMasterItem('payers', p.id)}
                    aria-label={`Delete ${p.name}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}

          {activePanel === 'modes' &&
            data.paymentModes.map((m) => (
              <div key={m.id} className="master-row">
                <div className="master-row-left">
                  <span className="mode-icon-box">{m.icon}</span>
                  <span className="master-row-name">{m.name}</span>
                </div>
                <div className="master-row-actions">
                  <button
                    type="button"
                    className="icon-circle-btn"
                    onClick={() => openEditMode(m)}
                    aria-label={`Edit ${m.name}`}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-circle-btn danger"
                    onClick={() => deleteMasterItem('modes', m.id)}
                    aria-label={`Delete ${m.name}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
        </div>

        <button
          type="button"
          className="ios-secondary-btn full-width"
          style={{ marginTop: 14 }}
          onClick={() => {
            onResetDefaultMasters(activePanel);
            flash('Restored India default master list');
          }}
        >
          <RotateCcw size={15} /> Restore India Defaults
        </button>
      </div>
    );
  }

  return (
    <div className="page-content">
      {toast && <div className="ios-toast">{toast}</div>}

      {/* Trips Switcher Shortcut */}
      <div className="ios-section" style={{ marginTop: 4 }}>
        <div className="ios-grouped-card">
          <button type="button" className="settings-row-btn" onClick={onOpenTrips}>
            <span className="settings-icon-badge indigo">
              <MapIcon size={16} />
            </span>
            <span className="settings-row-label">My Trips (Switch / Create)</span>
            <span className="settings-row-val">{data.trips.length}</span>
            <ChevronRight size={16} className="chevron" />
          </button>
        </div>
      </div>

      {/* Masters Section */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>MASTERS (EDIT / ADD / DELETE)</span>
        </div>
        <div className="ios-grouped-card">
          <button
            type="button"
            className="settings-row-btn"
            onClick={() => setActivePanel('categories')}
          >
            <span className="settings-icon-badge blue">
              <Tag size={16} />
            </span>
            <span className="settings-row-label">Expense Categories</span>
            <span className="settings-row-val">{data.categories.length}</span>
            <ChevronRight size={16} className="chevron" />
          </button>

          <button
            type="button"
            className="settings-row-btn"
            onClick={() => setActivePanel('payers')}
          >
            <span className="settings-icon-badge purple">
              <Users size={16} />
            </span>
            <span className="settings-row-label">Who Spent (People)</span>
            <span className="settings-row-val">
              {data.payers.map((p) => p.name).join(', ')}
            </span>
            <ChevronRight size={16} className="chevron" />
          </button>

          <button
            type="button"
            className="settings-row-btn"
            onClick={() => setActivePanel('modes')}
          >
            <span className="settings-icon-badge green">
              <CreditCard size={16} />
            </span>
            <span className="settings-row-label">Payment Modes</span>
            <span className="settings-row-val">{data.paymentModes.length}</span>
            <ChevronRight size={16} className="chevron" />
          </button>
        </div>
      </div>

      {/* Auto-Capture & Display Preferences */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>AUTO-CAPTURE & PREFERENCES</span>
        </div>
        <div className="ios-grouped-card">
          <label className="settings-toggle-row">
            <div>
              <div className="settings-row-label">Auto-Capture Date & Time</div>
              <div className="settings-row-sub">Pre-fill current local date & time</div>
            </div>
            <input
              type="checkbox"
              className="ios-switch"
              checked={data.settings.autoCaptureDateTime}
              onChange={(e) => onUpdateSettings({ autoCaptureDateTime: e.target.checked })}
            />
          </label>

          <label className="settings-toggle-row">
            <div>
              <div className="settings-row-label">Auto-Detect Place via GPS</div>
              <div className="settings-row-sub">
                Optional GPS lookup when adding an expense
              </div>
            </div>
            <input
              type="checkbox"
              className="ios-switch"
              checked={data.settings.autoCaptureLocation}
              onChange={(e) => onUpdateSettings({ autoCaptureLocation: e.target.checked })}
            />
          </label>

          <label className="settings-toggle-row">
            <div>
              <div className="settings-row-label">Equal Split Reference in Reports</div>
              <div className="settings-row-sub">Show Me vs Wife share difference</div>
            </div>
            <input
              type="checkbox"
              className="ios-switch"
              checked={data.settings.showSplitSettlement}
              onChange={(e) => onUpdateSettings({ showSplitSettlement: e.target.checked })}
            />
          </label>
        </div>
      </div>

      {/* Backup & Data Management */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>DATA & BACKUP (LOCAL DEVICE STORAGE)</span>
        </div>
        <div className="ios-grouped-card">
          <button
            type="button"
            className="settings-row-btn"
            onClick={() => {
              onExportJSON();
              flash('Backup JSON downloaded');
            }}
          >
            <span className="settings-icon-badge teal">
              <Download size={16} />
            </span>
            <span className="settings-row-label">Download Full Backup (JSON)</span>
            <ChevronRight size={16} className="chevron" />
          </button>

          <button
            type="button"
            className="settings-row-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            <span className="settings-icon-badge orange">
              <Upload size={16} />
            </span>
            <span className="settings-row-label">Restore from JSON Backup</span>
            <ChevronRight size={16} className="chevron" />
          </button>

          <button
            type="button"
            className="settings-row-btn"
            onClick={() => {
              onLoadSample();
              flash('Loaded sample India Road Trip');
            }}
          >
            <span className="settings-icon-badge indigo">
              <Sparkles size={16} />
            </span>
            <span className="settings-row-label">Load Sample India Road Trip</span>
            <ChevronRight size={16} className="chevron" />
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />
      </div>

      {/* Reset Zone */}
      <div className="ios-section">
        {!confirmClear ? (
          <button
            type="button"
            className="ios-danger-btn full-width"
            onClick={() => setConfirmClear(true)}
          >
            <Trash2 size={16} /> Clear All Trips & Expenses
          </button>
        ) : (
          <div className="confirm-delete-box">
            <span>Erase all local trips and expenses? Download a JSON backup first.</span>
            <div className="confirm-delete-actions">
              <button
                type="button"
                className="ios-secondary-btn"
                onClick={() => setConfirmClear(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ios-danger-solid-btn"
                onClick={() => {
                  onClearAll();
                  setConfirmClear(false);
                  flash('All data cleared');
                }}
              >
                Erase All
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="about-footer">
        <img
          src="./nsn-crest.png"
          alt="NSN Coat of Arms"
          className="footer-crest"
        />
        <strong>NSN Trip Ledger v1.0</strong>
        <span>Offline-First PWA · INR (₹) · Zero Password / Instant Access</span>
      </div>
    </div>
  );
}
