import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Car,
  ChevronRight,
  CreditCard,
  Download,
  GitMerge,
  Home,
  Map as MapIcon,
  Navigation,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  APP_VERSION,
  CATEGORY_EMOJIS,
  FUEL_TYPE_META,
  MASTER_COLORS,
  PAYMENT_EMOJIS,
} from '../defaults';
import {
  computeVehicleLifetimeStats,
  formatINR,
  generateId,
  makeInitials,
  refreshAppCacheSafely,
} from '../engine';
import { captureCurrentGpsCheckpoint } from '../journeyEngine';
import type {
  AppData,
  AppSettings,
  CategoryItem,
  FuelType,
  PayerItem,
  PaymentModeItem,
  VehicleItem,
} from '../types';

interface SettingsTabProps {
  data: AppData;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSaveCategories: (items: CategoryItem[]) => void;
  onSavePayers: (items: PayerItem[]) => void;
  onSavePaymentModes: (items: PaymentModeItem[]) => void;
  onSaveVehicles: (items: VehicleItem[]) => void;
  onResetDefaultMasters: (kind: 'categories' | 'payers' | 'modes' | 'vehicles') => void;
  onExportJSON: () => void;
  onImportJSON: (text: string) => void;
  onMergeJSON: (text: string) => string;
  onLoadSample: () => void;
  onClearAll: () => void;
  onOpenTrips: () => void;
}

type MasterPanel = null | 'categories' | 'payers' | 'modes' | 'vehicles';
const FUEL_TYPES: FuelType[] = ['petrol', 'diesel', 'cng', 'hybrid', 'ev'];

export function SettingsTab({
  data,
  onUpdateSettings,
  onSaveCategories,
  onSavePayers,
  onSavePaymentModes,
  onSaveVehicles,
  onResetDefaultMasters,
  onExportJSON,
  onImportJSON,
  onMergeJSON,
  onLoadSample,
  onClearAll,
  onOpenTrips,
}: SettingsTabProps) {
  const [activePanel, setActivePanel] = useState<MasterPanel>(null);
  const [confirmClear, setConfirmClear] = useState<boolean>(false);
  const [toast, setToast] = useState<string>('');
  const [savingHome, setSavingHome] = useState<boolean>(false);
  const [refreshingCache, setRefreshingCache] = useState<boolean>(false);

  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const mergeInputRef = useRef<HTMLInputElement | null>(null);

  // Generic master editor state
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState<string>('');
  const [editIcon, setEditIcon] = useState<string>('📦');
  const [editColor, setEditColor] = useState<string>('#007AFF');
  const [showEditor, setShowEditor] = useState<boolean>(false);

  // Vehicle master editor fields
  const [vehReg, setVehReg] = useState<string>('');
  const [vehFuelType, setVehFuelType] = useState<FuelType>('petrol');
  const [vehTankL, setVehTankL] = useState<string>('50');
  const [vehRate, setVehRate] = useState<string>('102.6');

  const vehicleStats = useMemo(
    () => computeVehicleLifetimeStats(data.vehicles, data.trips, data.journeyEntries),
    [data.vehicles, data.trips, data.journeyEntries]
  );

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3200);
  };

  const openAddMaster = (panel: MasterPanel) => {
    setEditId(null);
    setEditName('');
    setEditIcon(panel === 'modes' ? '📱' : '📦');
    setEditColor(MASTER_COLORS[0]);
    setVehReg('');
    setVehFuelType('petrol');
    setVehTankL('50');
    setVehRate('102.6');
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

  const openEditVehicle = (veh: VehicleItem) => {
    setEditId(veh.id);
    setEditName(veh.name);
    setVehReg(veh.registration || '');
    setVehFuelType(veh.fuelType);
    setVehTankL(String(veh.tankCapacityL));
    setVehRate(veh.defaultFuelPrice !== undefined ? String(veh.defaultFuelPrice) : '');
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
    } else if (activePanel === 'vehicles') {
      const tank = Math.max(5, parseFloat(vehTankL) || 50);
      const rateVal = parseFloat(vehRate);
      const defaultFuelPrice = Number.isFinite(rateVal) && rateVal > 0 ? rateVal : undefined;
      if (editId) {
        onSaveVehicles(
          data.vehicles.map((v) =>
            v.id === editId
              ? {
                  ...v,
                  name: trimmed,
                  registration: vehReg.trim() || undefined,
                  fuelType: vehFuelType,
                  tankCapacityL: tank,
                  defaultFuelPrice,
                }
              : v
          )
        );
      } else {
        onSaveVehicles([
          ...data.vehicles,
          {
            id: generateId('veh'),
            name: trimmed,
            registration: vehReg.trim() || undefined,
            fuelType: vehFuelType,
            tankCapacityL: tank,
            defaultFuelPrice,
          },
        ]);
      }
    }

    setShowEditor(false);
    flash(editId ? 'Master item updated' : 'Master item added');
  };

  const deleteMasterItem = (
    kind: 'categories' | 'payers' | 'modes' | 'vehicles',
    id: string
  ) => {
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
    } else if (kind === 'modes') {
      if (data.paymentModes.length <= 1) {
        flash('At least one payment mode must remain.');
        return;
      }
      onSavePaymentModes(data.paymentModes.filter((m) => m.id !== id));
    } else {
      onSaveVehicles(data.vehicles.filter((v) => v.id !== id));
    }
    flash('Item deleted');
  };

  const handleRestoreFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        try {
          onImportJSON(reader.result);
          flash('Full backup restored successfully');
        } catch (err) {
          flash(err instanceof Error ? err.message : 'Invalid backup file');
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleMergeFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        try {
          const summary = onMergeJSON(reader.result);
          flash(summary);
        } catch (err) {
          flash(err instanceof Error ? err.message : 'Unable to merge JSON file');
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
        : activePanel === 'modes'
        ? 'Payment Modes'
        : 'Vehicles & Lifetime Stats';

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
            ‹ Masters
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
                  : activePanel === 'vehicles'
                  ? 'Vehicle name (e.g., Mercedes E250, XUV500)'
                  : 'Category name'
              }
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="ios-standalone-input"
              autoFocus
            />

            {activePanel === 'vehicles' && (
              <>
                <input
                  type="text"
                  placeholder="Registration # (optional)"
                  value={vehReg}
                  onChange={(e) => setVehReg(e.target.value)}
                  className="ios-standalone-input"
                />
                <div className="picker-block">
                  <span className="ios-section-label">FUEL TYPE</span>
                  <div className="pill-wrap">
                    {FUEL_TYPES.map((ft) => (
                      <button
                        key={ft}
                        type="button"
                        className={`mode-pill ${vehFuelType === ft ? 'active' : ''}`}
                        onClick={() => setVehFuelType(ft)}
                      >
                        {FUEL_TYPE_META[ft].label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="inline-search-row" style={{ marginBottom: 12 }}>
                  <input
                    type="number"
                    inputMode="decimal"
                    placeholder="Tank (L)"
                    value={vehTankL}
                    onChange={(e) => setVehTankL(e.target.value)}
                    className="inline-search-input"
                  />
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    placeholder="Default ₹/L"
                    value={vehRate}
                    onChange={(e) => setVehRate(e.target.value)}
                    className="inline-search-input"
                  />
                </div>
              </>
            )}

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

          {activePanel === 'vehicles' &&
            data.vehicles.map((v) => {
              const st = vehicleStats.get(v.id);
              return (
                <div key={v.id} className="master-row">
                  <div className="master-row-left">
                    <span className="settings-icon-badge indigo">
                      <Car size={15} />
                    </span>
                    <div>
                      <div className="master-row-name">
                        {v.name} {v.registration ? `(${v.registration})` : ''}
                      </div>
                      <div className="settings-row-sub">
                        {FUEL_TYPE_META[v.fuelType].label} · {v.tankCapacityL}L tank
                        {v.defaultFuelPrice ? ` · ₹${v.defaultFuelPrice}/L` : ''}
                      </div>
                      {st && st.tripCount > 0 && (
                        <div className="veh-lifetime-line">
                          Lifetime: {st.tripCount} {st.tripCount === 1 ? 'trip' : 'trips'} ·{' '}
                          {st.totalKm} km
                          {st.avgKmpl !== null ? ` · ${st.avgKmpl} km/L` : ''}
                          {st.avgFuelCostPerKm !== null
                            ? ` · ${formatINR(st.avgFuelCostPerKm, true)}/km`
                            : ''}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="master-row-actions">
                    <button
                      type="button"
                      className="icon-circle-btn"
                      onClick={() => openEditVehicle(v)}
                      aria-label={`Edit ${v.name}`}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon-circle-btn danger"
                      onClick={() => deleteMasterItem('vehicles', v.id)}
                      aria-label={`Delete ${v.name}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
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
            <span className="settings-row-label">My Trips (Switch / Create / Sync)</span>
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

          <button
            type="button"
            className="settings-row-btn"
            onClick={() => setActivePanel('vehicles')}
          >
            <span className="settings-icon-badge orange">
              <Car size={16} />
            </span>
            <span className="settings-row-label">Vehicles &amp; Lifetime Stats</span>
            <span className="settings-row-val">{data.vehicles.length}</span>
            <ChevronRight size={16} className="chevron" />
          </button>
        </div>
      </div>

      {/* Saved Home Location */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>SAVED HOME LOCATION (DISTANCE FROM HOME)</span>
        </div>
        <div className="ios-grouped-card">
          <div className="master-row">
            <div className="master-row-left">
              <span className="settings-icon-badge blue">
                <Home size={16} />
              </span>
              <div>
                <div className="master-row-name">
                  {data.settings.homeLocation ? data.settings.homeLocation.name : 'Not Set'}
                </div>
                <div className="settings-row-sub">
                  {data.settings.homeLocation
                    ? `${data.settings.homeLocation.lat.toFixed(4)}, ${data.settings.homeLocation.lon.toFixed(4)}${
                        data.settings.homeLocation.elevationM !== undefined
                          ? ` · ${data.settings.homeLocation.elevationM} m`
                          : ''
                      }`
                    : 'Save once to see km from Home on all trips'}
                </div>
              </div>
            </div>
            <div className="master-row-actions">
              <button
                type="button"
                className="ios-mini-btn primary"
                disabled={savingHome}
                onClick={async () => {
                  setSavingHome(true);
                  try {
                    const pt = await captureCurrentGpsCheckpoint();
                    onUpdateSettings({
                      homeLocation: {
                        name: pt.place || 'Home',
                        lat: pt.lat,
                        lon: pt.lon,
                        elevationM: pt.elevationM,
                        updatedAt: new Date().toISOString(),
                      },
                    });
                    flash(`Home saved: ${pt.place || 'Current GPS'}`);
                  } catch (err) {
                    flash(err instanceof Error ? err.message : 'Unable to capture GPS');
                  } finally {
                    setSavingHome(false);
                  }
                }}
              >
                <Navigation size={12} /> {savingHome ? '...' : 'Set GPS'}
              </button>
              {data.settings.homeLocation && (
                <button
                  type="button"
                  className="icon-circle-btn danger"
                  onClick={() => {
                    onUpdateSettings({ homeLocation: undefined });
                    flash('Home location cleared');
                  }}
                  aria-label="Clear home location"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Auto-Capture & Display Preferences */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>AUTO-CAPTURE &amp; PREFERENCES</span>
        </div>
        <div className="ios-grouped-card">
          <label className="settings-toggle-row">
            <div>
              <div className="settings-row-label">Auto-Capture Date &amp; Time</div>
              <div className="settings-row-sub">Pre-fill current local date &amp; time</div>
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

      {/* Backup, Two-Phone Merge & App Cache */}
      <div className="ios-section">
        <div className="ios-section-header">
          <span>DATA, TWO-PHONE SYNC &amp; APP UPDATE</span>
        </div>
        <div className="ios-grouped-card">
          <button
            type="button"
            className="settings-row-btn"
            onClick={() => mergeInputRef.current?.click()}
          >
            <span className="settings-icon-badge green">
              <GitMerge size={16} />
            </span>
            <div style={{ flex: 1 }}>
              <div className="settings-row-label">Merge Trip / Backup (Two-Phone Sync)</div>
              <div className="settings-row-sub">
                Adds spouse&apos;s entries without overwriting yours
              </div>
            </div>
            <ChevronRight size={16} className="chevron" />
          </button>

          <button
            type="button"
            className="settings-row-btn"
            onClick={() => {
              onExportJSON();
              flash('Full backup JSON downloaded');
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
            onClick={() => restoreInputRef.current?.click()}
          >
            <span className="settings-icon-badge orange">
              <Upload size={16} />
            </span>
            <span className="settings-row-label">Restore Full Backup (Replaces Data)</span>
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

          <button
            type="button"
            className="settings-row-btn"
            disabled={refreshingCache}
            onClick={async () => {
              setRefreshingCache(true);
              flash('Refreshing app cache safely (keeping all local data)...');
              await refreshAppCacheSafely();
            }}
          >
            <span className="settings-icon-badge blue">
              <RefreshCw size={16} />
            </span>
            <div style={{ flex: 1 }}>
              <div className="settings-row-label">Refresh App Cache (Safe · Keeps Data)</div>
              <div className="settings-row-sub">
                Loads latest GitHub build without touching your saved trips
              </div>
            </div>
            <ChevronRight size={16} className="chevron" />
          </button>
        </div>

        <input
          ref={mergeInputRef}
          type="file"
          accept=".json,application/json"
          style={{ display: 'none' }}
          onChange={handleMergeFile}
        />
        <input
          ref={restoreInputRef}
          type="file"
          accept=".json,application/json"
          style={{ display: 'none' }}
          onChange={handleRestoreFile}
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
            <Trash2 size={16} /> Clear All Trips &amp; Expenses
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
        <img src="./nsn-crest.png" alt="NSN Coat of Arms" className="footer-crest" />
        <strong>NSN Trip Ledger v{APP_VERSION}</strong>
        <span>Offline-First PWA · INR (₹) · Zero Password · Zero API Keys</span>
      </div>
    </div>
  );
}
