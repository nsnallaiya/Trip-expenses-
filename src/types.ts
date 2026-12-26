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

export type TripPhase = 'outbound' | 'local' | 'return';

export type FuelType = 'petrol' | 'diesel' | 'cng' | 'ev' | 'hybrid';

export type PdfTemplateId = 'executive' | 'full_audit' | 'vehicle_log';

export interface SavedPlace {
  name: string;
  lat: number;
  lon: number;
  elevationM?: number;
  updatedAt?: string;
}

export interface VehicleItem {
  id: string;
  name: string;
  registration?: string;
  fuelType: FuelType;
  tankCapacityL: number;
  defaultFuelPrice?: number;
  isDefault?: boolean;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface BookingNote {
  id: string;
  title: string;
  checkIn?: string;
  checkOut?: string;
  bookingRef?: string;
  phone?: string;
  place?: string;
  notes?: string;
}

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
  vehicleId?: string;
  vehicle?: string;
  tankCapacityL?: number;
  startOdometer?: number;
  endOdometer?: number;
  currentDestination?: SavedPlace;
  checklist?: ChecklistItem[];
  bookings?: BookingNote[];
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
  odometerKm?: number;
  consumptionL100?: number;
  mileageKmpl?: number;
  fuelPricePerLitre?: number;
  breakMin?: number;
  drivingCondition?: DrivingCondition;
  phase?: TripPhase;
  isRefuelStop?: boolean;
  isFullTank?: boolean;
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
  // GPS position, Elevation & Auto Weather Stamp
  lat?: number;
  lon?: number;
  accuracyM?: number;
  elevationM?: number;
  elevationSource?: 'gps' | 'dem';
  weatherTempC?: number;
  weatherCode?: number;
  weatherDesc?: string;
  weatherWindKmh?: number;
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
  homeLocation?: SavedPlace;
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
  vehicles: VehicleItem[];
  settings: AppSettings;
}

export interface ReportFilter {
  dateFrom: string;
  dateTo: string;
  payerId: string;
  categoryId: string;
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

export interface PlaceBreakdown {
  place: string;
  total: number;
  count: number;
  pct: number;
}

export interface CategoryPayerMatrix {
  categories: Array<{ id: string; name: string; icon: string }>;
  payers: Array<{ id: string; name: string }>;
  cells: Record<string, Record<string, number>>;
  rowTotals: Record<string, number>;
  colTotals: Record<string, number>;
  grandTotal: number;
}

export interface BudgetBurnRate {
  budget: number;
  spent: number;
  plannedDays: number;
  elapsedDays: number;
  plannedDaily: number;
  actualDaily: number;
  projectedTotal: number;
  projectedVariance: number; // positive = under budget (surplus), negative = over budget
}

export interface CrossTripRow {
  tripId: string;
  name: string;
  type: TripType;
  status: TripStatus;
  startDate: string;
  totalSpent: number;
  dailyAvg: number;
  totalKm: number;
  avgKmpl: number | null;
  fuelCostPerKm: number | null;
  allInCostPerKm: number | null;
}

export interface VehicleLifetimeStats {
  vehicleId: string;
  tripCount: number;
  totalKm: number;
  avgKmpl: number | null;
  avgFuelCostPerKm: number | null;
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
  elevationM?: number;
  cumulativeKm: number;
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
  // Elevation, Slope & Home tracking
  elevationM: number | null;
  elevationDeltaM: number | null;
  gradientPct: number | null;
  directHomeKm: number | null;
  // Non-stop stretch tracking
  nonStopMin: number;
  nonStopKm: number;
  // Fuel & Cost metrics at this checkpoint
  effectiveL100: number | null;
  effectiveKmpl: number | null;
  effectiveFuelPrice: number | null;
  runningFuelCostPerKm: number | null;
  cumulativeFuelLitres: number | null;
  cumulativeFuelCostInr: number | null;
  legImpliedFuelLitres: number | null;
  legImpliedKmpl: number | null;
  legFuelCostInr: number | null;
  legFuelCostPerKm: number | null;
}

export interface TerrainBucket {
  condition: DrivingCondition;
  label: string;
  emoji: string;
  legCount: number;
  distanceKm: number;
  avgKmpl: number | null;
  avgCostPerKm: number | null;
  avgSpeedKmh: number | null;
}

export interface SpeedBandBucket {
  id: string;
  label: string;
  legCount: number;
  distanceKm: number;
  avgKmpl: number | null;
  avgCostPerKm: number | null;
}

export interface PhaseBucket {
  phase: TripPhase;
  label: string;
  emoji: string;
  legCount: number;
  distanceKm: number;
  drivingMin: number;
  avgSpeedKmh: number | null;
  avgKmpl: number | null;
}

export interface TankStatus {
  tankCapacityL: number;
  kmSinceFullTank: number;
  estFuelUsedSinceFullL: number;
  estRemainingL: number;
  pctRemaining: number;
  dteKm: number | null;
  safeDteKm: number | null; // leaving 15% reserve buffer
  lastFullTankLabel: string;
}

export interface ClusterCalibration {
  fullTankCount: number;
  calibratedKm: number;
  totalPumpLitres: number;
  pumpKmpl: number;
  clusterKmpl: number | null;
  errorPct: number | null; // positive => cluster optimistic
}

export interface DriveHighlights {
  bestMileageLeg: { label: string; kmpl: number; costPerKm: number | null } | null;
  fastestLeg: { label: string; speedKmh: number; distanceKm: number } | null;
  highestElevStop: { label: string; elevationM: number } | null;
  biggestClimbLeg: { label: string; climbM: number; gradientPct: number | null } | null;
  longestNonStop: { label: string; distanceKm: number; durationMin: number } | null;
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
  doorToDoorAvgSpeedKmh: number | null;
  driveEfficiencyPct: number | null;
  // Continuous drive / fatigue tracking
  continuousDriveMin: number;
  continuousDriveKm: number;
  restRecommended: boolean;
  // Elevation telemetry
  latestElevationM: number | null;
  maxElevationM: number | null;
  minElevationM: number | null;
  totalElevationGainM: number;
  latestHomeDirectKm: number | null;
  // Latest cumulative fuel economy ("up to now")
  currentL100: number | null;
  currentKmpl: number | null;
  latestFuelPrice: number | null;
  // Running cost/km based on L/100km & Petrol ₹/L
  runningFuelCostPerKm: number | null;
  estimatedFuelLitres: number | null;
  estimatedFuelCostInr: number | null;
  // Cross-check with actual Expense Ledger & Tolls
  fuelExpenseTotal: number;
  tollExpenseTotal: number;
  actualFuelCostPerKm: number | null;
  highwayTransitCostPerKm: number | null; // (Fuel + Tolls) / km
  tripCostPerKm: number | null;
  // Virtual Tank, Pump Calibration & Analytics Buckets
  totalRefuelLitres: number;
  pumpMileageKmpl: number | null;
  tankStatus: TankStatus | null;
  calibration: ClusterCalibration | null;
  highlights: DriveHighlights;
  byTerrain: TerrainBucket[];
  bySpeedBand: SpeedBandBucket[];
  byPhase: PhaseBucket[];
  // Computed chronological legs & GPS points
  legs: ComputedJourneyLeg[];
  gpsPoints: JourneyGpsPoint[];
}
