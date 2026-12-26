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
  | 'odometer_checkpoint'
  | 'gps_checkpoint'
  | 'gps_live'
  | 'manual'
  | 'ocr_photo'
  | 'paste_text';

export type DrivingCondition = 'highway' | 'city' | 'ghat' | 'mixed';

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
  // Incremental Odometer & Fuel Inputs
  odometerKm?: number; // Total car odometer reading (km)
  consumptionL100?: number; // Fuel consumption up to now (L/100km)
  mileageKmpl?: number; // Auto-converted km/L (100 / L100)
  fuelPricePerLitre?: number; // Petrol/diesel rate in INR/litre
  breakMin?: number; // Optional halt/break minutes excluded from driving speed
  drivingCondition?: DrivingCondition;
  isRefuelStop?: boolean;
  refuelLitres?: number;
  // Optional/Legacy fields preserved for backward compatibility
  isCumulative?: boolean;
  distanceKm?: number;
  gpsDistanceKm?: number;
  gpsDistanceMode?: 'road' | 'direct';
  durationMin?: number;
  avgSpeedKmh?: number;
  fuelUsedLitres?: number;
  ambientTempC?: number;
  // GPS position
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

export interface ComputedJourneyLeg {
  entry: JourneyEntry;
  index: number;
  prevLabel?: string;
  legDistanceKm: number;
  legDistanceSource: 'odometer' | 'gps' | 'manual' | 'start';
  legGpsKm?: number;
  odoGpsDiffKm?: number;
  hasOdoWarning: boolean;
  cumulativeDistanceKm: number;
  legElapsedMin: number;
  legBreakMin: number;
  legDrivingMin: number;
  cumulativeElapsedMin: number;
  cumulativeDrivingMin: number;
  legAvgSpeedKmh: number | null;
  cumulativeAvgSpeedKmh: number | null;
  // Fuel & Cost metrics at this checkpoint
  effectiveL100: number | null;
  effectiveKmpl: number | null;
  effectiveFuelPrice: number | null;
  runningFuelCostPerKm: number | null; // (L100 / 100) * fuelPrice
  cumulativeFuelLitres: number | null;
  cumulativeFuelCostInr: number | null;
  legImpliedFuelLitres: number | null;
  legImpliedKmpl: number | null;
  legFuelCostInr: number | null;
  legFuelCostPerKm: number | null;
}

export interface JourneyAnalytics {
  entryCount: number;
  startOdometerKm: number | null;
  latestOdometerKm: number | null;
  totalDistanceKm: number;
  distanceSourceLabel: string;
  gpsTotalKm: number;
  totalElapsedMin: number;
  totalBreakMin: number;
  totalDrivingMin: number;
  overallAvgSpeedKmh: number | null;
  // Latest cumulative fuel economy ("up to now")
  currentL100: number | null;
  currentKmpl: number | null;
  latestFuelPrice: number | null;
  // Running cost/km based on L/100km & Petrol ₹/L
  runningFuelCostPerKm: number | null;
  estimatedFuelLitres: number | null;
  estimatedFuelCostInr: number | null;
  // Cross-check with actual Expense Ledger
  fuelExpenseTotal: number;
  actualFuelCostPerKm: number | null;
  tripCostPerKm: number | null;
  // Refuel pump totals
  totalRefuelLitres: number;
  pumpMileageKmpl: number | null;
  // Computed chronological legs & GPS points
  legs: ComputedJourneyLeg[];
  gpsPoints: JourneyGpsPoint[];
}
