export type CurrencyCode = 'KRW' | 'JPY' | 'TWD' | 'USD' | 'THB' | 'EUR' | 'HKD' | 'SGD';

export type SpotCategory =
  | '景點'
  | '美食'
  | '咖啡廳'
  | '購物'
  | '汗蒸幕'
  | '住宿'
  | '交通';

export type SpotTag = '必去' | '雨備' | 'VBP免費' | '需預約' | 'SES';

export interface SpotItem {
  id: string;
  title: string;
  localName?: string;
  category: SpotCategory;
  durationMins: number;
  travelMinsAfter: number;
  fixedTime?: string;
  transport?: string;
  address?: string;
  lat?: number;
  lng?: number;
  tags: SpotTag[];
  cost?: number;
  note?: string;
  link?: string;
  done?: boolean;
}

export interface TripDay {
  id: string;
  label: string;
  theme: string;
  date?: string;
  startTime: string;
  isBackup?: boolean;
  spots: SpotItem[];
}

export interface FlightInfo {
  id: string;
  direction: '去程' | '回程' | '其他';
  airline: string;
  flightNo: string;
  date: string;
  fromCode: string;
  fromName: string;
  departTime: string;
  toCode: string;
  toName: string;
  arriveTime: string;
  pnr?: string;
  baggage?: string;
  note?: string;
}

export interface HotelInfo {
  id: string;
  name: string;
  localName: string;
  localAddress: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  bookingRef?: string;
  phone?: string;
  cost?: number;
  note?: string;
}

export interface VoucherItem {
  id: string;
  title: string;
  subtitle?: string;
  category: '機票' | '住宿' | '門票' | '交通' | '其他';
  code?: string;
  photoUrl?: string;
  note?: string;
}

export interface ChecklistItem {
  id: string;
  text: string;
  group: string;
  done: boolean;
}

export interface ShoppingItem {
  id: string;
  name: string;
  place?: string;
  cost?: number;
  note?: string;
  done: boolean;
}

export interface TripPlan {
  id: string;
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  currency: CurrencyCode;
  exchangeRateToTwd: number;
  splitMatesUrl?: string;
  flightBudgetTwd?: number;
  passBudgetTwd?: number;
  days: TripDay[];
  wishlist?: SpotItem[];
  flights: FlightInfo[];
  hotels: HotelInfo[];
  vouchers: VoucherItem[];
  checklist: ChecklistItem[];
  shopping: ShoppingItem[];
  updatedAt: number;
}

export interface BoboTripState {
  version: 1;
  trips: TripPlan[];
  activeTripId: string;
  deletedTripIds: Record<string, number>;
  updatedAt: number;
}

export interface ComputedSpot extends SpotItem {
  computedStart: string;
  computedEnd: string;
  indexInDay: number;
}

export const CURRENCY_META: Record<
  CurrencyCode,
  { symbol: string; name: string; defaultToTwd: number }
> = {
  KRW: { symbol: '₩', name: '韓元 KRW', defaultToTwd: 0.0235 },
  JPY: { symbol: '¥', name: '日圓 JPY', defaultToTwd: 0.215 },
  TWD: { symbol: 'NT$', name: '台幣 TWD', defaultToTwd: 1 },
  USD: { symbol: 'US$', name: '美金 USD', defaultToTwd: 32.2 },
  THB: { symbol: '฿', name: '泰銖 THB', defaultToTwd: 0.94 },
  EUR: { symbol: '€', name: '歐元 EUR', defaultToTwd: 34.8 },
  HKD: { symbol: 'HK$', name: '港幣 HKD', defaultToTwd: 4.14 },
  SGD: { symbol: 'S$', name: '星幣 SGD', defaultToTwd: 24.0 },
};

export const CATEGORY_STYLE: Record<
  SpotCategory,
  { emoji: string; badgeClass: string; pinColor: string }
> = {
  景點: { emoji: '📸', badgeClass: 'bg-[#F2CA62]/45 text-[#3F2E0C]', pinColor: '#C48E63' },
  美食: { emoji: '🍽️', badgeClass: 'bg-[#C83D33]/15 text-[#9B2921]', pinColor: '#C83D33' },
  咖啡廳: { emoji: '☕', badgeClass: 'bg-[#C48E63]/25 text-[#6D472A]', pinColor: '#8B5E3C' },
  購物: { emoji: '🛍️', badgeClass: 'bg-[#1E3158]/15 text-[#1E3158]', pinColor: '#1E3158' },
  汗蒸幕: { emoji: '♨️', badgeClass: 'bg-[#E5A77B]/35 text-[#6E3B16]', pinColor: '#D97736' },
  住宿: { emoji: '🏨', badgeClass: 'bg-[#EFECE4] text-[#5C5044]', pinColor: '#5C5044' },
  交通: { emoji: '✈️', badgeClass: 'bg-[#2D251E]/10 text-[#2D251E]', pinColor: '#2D251E' },
};
