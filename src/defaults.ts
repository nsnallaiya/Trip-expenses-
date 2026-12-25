import type {
  AppData,
  AppSettings,
  CategoryItem,
  PayerItem,
  PaymentModeItem,
  TripType,
} from './types';

export const TRIP_TYPE_META: Record<TripType, { label: string; emoji: string }> = {
  road_trip: { label: 'Road Trip', emoji: '🚗' },
  family_vacation: { label: 'Family Vacation', emoji: '🏖️' },
  pilgrimage: { label: 'Temple / Pilgrimage', emoji: '🛕' },
  flight_train: { label: 'Flight / Train', emoji: '✈️' },
  weekend: { label: 'Weekend Getaway', emoji: '🌄' },
  business: { label: 'Business Trip', emoji: '💼' },
  other: { label: 'Other Trip', emoji: '🧳' },
};

export const MASTER_COLORS: string[] = [
  '#007AFF',
  '#34C759',
  '#FF9500',
  '#FF3B30',
  '#AF52DE',
  '#5856D6',
  '#FF2D55',
  '#00C7BE',
  '#32ADE6',
  '#A2845E',
  '#8E8E93',
  '#1C7C54',
];

export const CATEGORY_EMOJIS: string[] = [
  '⛽', '🛣️', '🏨', '🍽️', '☕', '🅿️', '🛕', '🚕',
  '🛍️', '💧', '🙏', '🚑', '🔧', '🎟️', '🚂', '✈️',
  '🚤', '🍎', '📸', '🎁', '📱', '📦',
];

export const PAYMENT_EMOJIS: string[] = [
  '📱', '💳', '💵', '🚗', '🏦', '🧾', '🪙', '💼',
];

export const DEFAULT_CATEGORIES: CategoryItem[] = [
  { id: 'cat_fuel', name: 'Fuel (Petrol / Diesel)', icon: '⛽', color: '#FF9500', isDefault: true },
  { id: 'cat_toll', name: 'Toll / FASTag', icon: '🛣️', color: '#5856D6', isDefault: true },
  { id: 'cat_stay', name: 'Stay / Hotel / Homestay', icon: '🏨', color: '#007AFF', isDefault: true },
  { id: 'cat_dining', name: 'Dining / Meals', icon: '🍽️', color: '#FF3B30', isDefault: true },
  { id: 'cat_snacks', name: 'Tea, Coffee & Snacks', icon: '☕', color: '#A2845E', isDefault: true },
  { id: 'cat_parking', name: 'Parking', icon: '🅿️', color: '#32ADE6', isDefault: true },
  { id: 'cat_entry', name: 'Temple / Entry Tickets', icon: '🛕', color: '#AF52DE', isDefault: true },
  { id: 'cat_local', name: 'Local Travel (Auto/Cab/Ferry)', icon: '🚕', color: '#FFCC00', isDefault: true },
  { id: 'cat_shopping', name: 'Shopping & Souvenirs', icon: '🛍️', color: '#FF2D55', isDefault: true },
  { id: 'cat_groceries', name: 'Water & Groceries', icon: '💧', color: '#00C7BE', isDefault: true },
  { id: 'cat_tips', name: 'Tips & Porter', icon: '🙏', color: '#34C759', isDefault: true },
  { id: 'cat_medical', name: 'Medical / Pharmacy', icon: '🚑', color: '#E11D48', isDefault: true },
  { id: 'cat_repair', name: 'Vehicle / Repair', icon: '🔧', color: '#64748B', isDefault: true },
  { id: 'cat_misc', name: 'Miscellaneous', icon: '📦', color: '#8E8E93', isDefault: true },
];

export const DEFAULT_PAYERS: PayerItem[] = [
  { id: 'payer_me', name: 'Me', color: '#007AFF', initials: 'ME', isDefault: true },
  { id: 'payer_wife', name: 'Wife', color: '#AF52DE', initials: 'WF', isDefault: true },
];

export const DEFAULT_PAYMENT_MODES: PaymentModeItem[] = [
  { id: 'pm_upi', name: 'UPI (GPay / PhonePe)', icon: '📱', isDefault: true },
  { id: 'pm_cc', name: 'Credit Card', icon: '💳', isDefault: true },
  { id: 'pm_dc', name: 'Debit Card', icon: '💳', isDefault: true },
  { id: 'pm_cash', name: 'Cash', icon: '💵', isDefault: true },
  { id: 'pm_fastag', name: 'FASTag Wallet', icon: '🚗', isDefault: true },
  { id: 'pm_net', name: 'Net Banking', icon: '🏦', isDefault: true },
];

export const DEFAULT_SETTINGS: AppSettings = {
  autoCaptureDateTime: true,
  autoCaptureLocation: false,
  showSplitSettlement: true,
  currencySymbol: '₹',
};

export function createEmptyAppData(): AppData {
  return {
    version: 1,
    activeTripId: null,
    trips: [],
    expenses: [],
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    payers: DEFAULT_PAYERS.map((p) => ({ ...p })),
    paymentModes: DEFAULT_PAYMENT_MODES.map((m) => ({ ...m })),
    settings: { ...DEFAULT_SETTINGS },
  };
}

export function createSampleAppData(): AppData {
  const now = new Date();
  const fmtOffset = (daysAgo: number): string => {
    const d = new Date(now);
    d.setDate(d.getDate() - daysAgo);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const d1 = fmtOffset(2);
  const d2 = fmtOffset(1);
  const d3 = fmtOffset(0);
  const iso = now.toISOString();

  const tripId = 'trip_sample_kodaikanal';

  return {
    version: 1,
    activeTripId: tripId,
    trips: [
      {
        id: tripId,
        name: 'Kodaikanal Family Road Trip',
        type: 'road_trip',
        startDate: d1,
        endDate: d3,
        budget: 28000,
        vehicle: 'Sedan Petrol',
        startOdometer: 64120,
        endOdometer: 64680,
        notes: '3-day hill station drive via Palani Ghat Road.',
        status: 'active',
        createdAt: iso,
      },
    ],
    expenses: [
      {
        id: 'exp_s1',
        tripId,
        amount: 4200,
        categoryId: 'cat_fuel',
        payerId: 'payer_me',
        paymentModeId: 'pm_cc',
        title: 'Full Tank Petrol',
        date: d1,
        time: '06:45',
        place: 'Avinashi Highway IndianOil',
        notes: 'Reset trip meter to 0',
        createdAt: iso,
        updatedAt: iso,
      },
      {
        id: 'exp_s2',
        tripId,
        amount: 245,
        categoryId: 'cat_toll',
        payerId: 'payer_me',
        paymentModeId: 'pm_fastag',
        title: 'NH Highway Toll Plazas',
        date: d1,
        time: '08:15',
        place: 'Vijayamangalam Toll',
        createdAt: iso,
        updatedAt: iso,
      },
      {
        id: 'exp_s3',
        tripId,
        amount: 640,
        categoryId: 'cat_dining',
        payerId: 'payer_wife',
        paymentModeId: 'pm_upi',
        title: 'South Indian Breakfast & Filter Coffee',
        date: d1,
        time: '08:50',
        place: 'Dharapuram Bypass',
        createdAt: iso,
        updatedAt: iso,
      },
      {
        id: 'exp_s4',
        tripId,
        amount: 9500,
        categoryId: 'cat_stay',
        payerId: 'payer_me',
        paymentModeId: 'pm_cc',
        title: 'Valley View Homestay (2 Nights)',
        date: d1,
        time: '13:30',
        place: 'Kodaikanal Lake Road',
        notes: 'Includes complimentary breakfast',
        createdAt: iso,
        updatedAt: iso,
      },
      {
        id: 'exp_s5',
        tripId,
        amount: 1480,
        categoryId: 'cat_dining',
        payerId: 'payer_me',
        paymentModeId: 'pm_upi',
        title: 'Family Dinner',
        date: d1,
        time: '20:10',
        place: 'Kodaikanal Town',
        createdAt: iso,
        updatedAt: iso,
      },
      {
        id: 'exp_s6',
        tripId,
        amount: 320,
        categoryId: 'cat_snacks',
        payerId: 'payer_wife',
        paymentModeId: 'pm_cash',
        title: 'Hot Corn, Tea & Bread Omelette',
        date: d2,
        time: '11:05',
        place: 'Coaker’s Walk',
        createdAt: iso,
        updatedAt: iso,
      },
      {
        id: 'exp_s7',
        tripId,
        amount: 650,
        categoryId: 'cat_entry',
        payerId: 'payer_wife',
        paymentModeId: 'pm_upi',
        title: 'Bryant Park & Boating Tickets',
        date: d2,
        time: '12:20',
        place: 'Kodaikanal Lake',
        createdAt: iso,
        updatedAt: iso,
      },
      {
        id: 'exp_s8',
        tripId,
        amount: 150,
        categoryId: 'cat_parking',
        payerId: 'payer_me',
        paymentModeId: 'pm_cash',
        title: 'Lake & Pillar Rocks Parking',
        date: d2,
        time: '14:10',
        place: 'Pillar Rocks Viewpoint',
        createdAt: iso,
        updatedAt: iso,
      },
      {
        id: 'exp_s9',
        tripId,
        amount: 2150,
        categoryId: 'cat_shopping',
        payerId: 'payer_wife',
        paymentModeId: 'pm_upi',
        title: 'Homemade Chocolates, Spices & Eucalyptus Oil',
        date: d2,
        time: '17:45',
        place: 'Anna Salai Market, Kodaikanal',
        createdAt: iso,
        updatedAt: iso,
      },
      {
        id: 'exp_s10',
        tripId,
        amount: 1320,
        categoryId: 'cat_dining',
        payerId: 'payer_wife',
        paymentModeId: 'pm_cc',
        title: 'Lunch & Desserts',
        date: d2,
        time: '13:45',
        place: 'Upper Lake View',
        createdAt: iso,
        updatedAt: iso,
      },
      {
        id: 'exp_s11',
        tripId,
        amount: 400,
        categoryId: 'cat_tips',
        payerId: 'payer_me',
        paymentModeId: 'pm_cash',
        title: 'Homestay Caretaker & Luggage Tips',
        date: d3,
        time: '09:30',
        place: 'Kodaikanal',
        createdAt: iso,
        updatedAt: iso,
      },
      {
        id: 'exp_s12',
        tripId,
        amount: 260,
        categoryId: 'cat_groceries',
        payerId: 'payer_wife',
        paymentModeId: 'pm_upi',
        title: 'Drinking Water & Hill Fruits',
        date: d3,
        time: '10:15',
        place: 'Silver Cascade Road',
        createdAt: iso,
        updatedAt: iso,
      },
      {
        id: 'exp_s13',
        tripId,
        amount: 2500,
        categoryId: 'cat_fuel',
        payerId: 'payer_me',
        paymentModeId: 'pm_cc',
        title: 'Return Fuel Top-Up',
        date: d3,
        time: '12:40',
        place: 'Palani Bypass HPCL',
        createdAt: iso,
        updatedAt: iso,
      },
    ],
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    payers: DEFAULT_PAYERS.map((p) => ({ ...p })),
    paymentModes: DEFAULT_PAYMENT_MODES.map((m) => ({ ...m })),
    settings: { ...DEFAULT_SETTINGS },
  };
}
