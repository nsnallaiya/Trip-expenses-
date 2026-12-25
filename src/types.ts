export type TripType =
  | 'road_trip'
  | 'family_vacation'
  | 'pilgrimage'
  | 'flight_train'
  | 'weekend'
  | 'business'
  | 'other';

export type TripStatus = 'active' | 'completed';

export type TabId = 'dashboard' | 'expenses' | 'journey' | 'reports' | 'trips' | 'settings';

export type JourneyEntrySource =
  | 'ocr_photo'
  | 'gps_live'
  | 'gps_checkpoint'
  | 'paste_text'
  | 'manual';

export interface CategoryItem {
  id: string;
  name: string;
  icon: string;
  color: string;
  isDefault?: boolean;
}

export interface PayerItem {
  id: string;
  name: string;
  color: string;
  initials: string;
  isDefault?: boolean;
}

export interface PaymentModeItem {
  id: string;
  name: string;
  icon: string;
  isDefault?: boolean;
}

export interface Trip {
  id: string;
  name: string;
  type: TripType;
  startDate: string;
  endDate?: string;
  budget: number;
  vehicle?: string;
  startOdometer?: number;
  endOdometer?: number;
  notes?: string;
  status: TripStatus;
  createdAt: string;
}

export interface Expense {
  id: string;
  tripId: string;
  amount: number;
  categoryId: string;
  payerId: string;
  paymentModeId: string;
  title: string;
  date: string; // YYYY-MM-DD (local)
  time: string; // HH:MM (24h local)
  place?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface JourneyEntry {
  id: string;
  tripId: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  label: string;
  source: JourneyEntrySource;
  isCumulative?: boolean; // true = "From reset", false = "From start" / individual leg
  distanceKm?: number;
  gpsDistanceKm?: number;
  gpsDistanceMode?: 'road' | 'direct';
  durationMin?: number;
  avgSpeedKmh?: number;
  mileageKmpl?: number;
  consumptionL100?: number;
  fuelUsedLitres?: number;
  odometerKm?: number;
  ambientTempC?: number;
  lat?: number;
  lon?: number;
  accuracyM?: number;
  place?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  autoCaptureDateTime: boolean;
  autoCaptureLocation: boolean;
  showSplitSettlement: boolean;
  currencySymbol: string;
}

export interface AppData {
  version: number;
  activeTripId: string | null;
  trips: Trip[];
  expenses: Expense[];
  journeyEntries: JourneyEntry[];
  categories: CategoryItem[];
  payers: PayerItem[];
  paymentModes: PaymentModeItem[];
  settings: AppSettings;
}

export interface CategoryBreakdown {
  id: string;
  name: string;
  icon: string;
  color: string;
  total: number;
  count: number;
  pct: number;
}

export interface PayerBreakdown {
  id: string;
  name: string;
  color: string;
  initials: string;
  total: number;
  count: number;
  pct: number;
  fairShare: number;
  netBalance: number;
}

export interface SettlementTransfer {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amount: number;
}

export interface PaymentModeBreakdown {
  id: string;
  name: string;
  icon: string;
  total: number;
  count: number;
  pct: number;
}

export interface DayBreakdown {
  date: string;
  shortLabel: string;
  fullLabel: string;
  total: number;
  count: number;
}

export interface TripAnalytics {
  totalSpent: number;
  expenseCount: number;
  daysCount: number;
  dailyAverage: number;
  budgetRemaining: number;
  budgetUsedPct: number;
  highestExpense: Expense | null;
  totalKm: number | null;
  costPerKm: number | null;
  byCategory: CategoryBreakdown[];
  byPayer: PayerBreakdown[];
  settlements: SettlementTransfer[];
  byPaymentMode: PaymentModeBreakdown[];
  byDay: DayBreakdown[];
  recentPlaces: string[];
}

export interface JourneyGpsPoint {
  id: string;
  label: string;
  place?: string;
  lat: number;
  lon: number;
  date: string;
  time: string;
  legKm?: number;
  legMode?: 'road' | 'direct';
}

export interface JourneyAnalytics {
  entryCount: number;
  totalDistanceKm: number;
  distanceSourceLabel: string;
  gpsTotalKm: number;
  totalDurationMin: number;
  weightedAvgSpeedKmh: number | null;
  weightedMileageKmpl: number | null;
  weightedL100: number | null;
  estimatedFuelLitres: number | null;
  fuelExpenseTotal: number;
  fuelCostPerKm: number | null;
  tripCostPerKm: number | null;
  gpsPoints: JourneyGpsPoint[];
}
