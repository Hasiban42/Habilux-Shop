import type { LandingPage, Order, OrderStatus } from '../types';

export type FilterPeriodMode = 'all' | 'year' | 'month' | 'datetime';
export type FilterStatusMode = 'all' | 'active-only' | OrderStatus;
export type FilterPaymentMode = 'all' | 'cod' | 'bkash';

export interface AdminFilterState {
  mode: FilterPeriodMode;
  year: number;
  month: number; // 1..12
  startDate: string; // YYYY-MM-DD (Asia/Dhaka)
  startTime: string; // HH:mm
  endDate: string; // YYYY-MM-DD (Asia/Dhaka)
  endTime: string; // HH:mm
  pageId: string; // 'all' or LandingPage.id
  status: FilterStatusMode;
  payment: FilterPaymentMode;
}

export const BN_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

export const BN_SHORT_MONTHS = [
  'জানু',
  'ফেব্রু',
  'মার্চ',
  'এপ্রি',
  'মে',
  'জুন',
  'জুলা',
  'আগ',
  'সেপ্টে',
  'অক্টো',
  'নভে',
  'ডিসে',
];

const dhakaPartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dhaka',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function getDhakaDateParts(iso: string): {
  year: number;
  month: number;
  day: number;
  dateStr: string;
  timeStr: string;
} {
  const date = new Date(iso);
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const parts = dhakaPartsFormatter.formatToParts(safeDate);
  let yearStr = String(safeDate.getFullYear());
  let monthStr = String(safeDate.getMonth() + 1).padStart(2, '0');
  let dayStr = String(safeDate.getDate()).padStart(2, '0');
  let hourStr = '00';
  let minStr = '00';

  for (const p of parts) {
    if (p.type === 'year') yearStr = p.value;
    if (p.type === 'month') monthStr = p.value;
    if (p.type === 'day') dayStr = p.value;
    if (p.type === 'hour') hourStr = p.value === '24' ? '00' : p.value;
    if (p.type === 'minute') minStr = p.value;
  }

  return {
    year: Number(yearStr) || safeDate.getFullYear(),
    month: Number(monthStr) || safeDate.getMonth() + 1,
    day: Number(dayStr) || safeDate.getDate(),
    dateStr: `${yearStr}-${monthStr}-${dayStr}`,
    timeStr: `${hourStr}:${minStr}`,
  };
}

export function shiftDhakaDate(baseDateStr: string, offsetDays: number): string {
  const ms = Date.parse(`${baseDateStr}T12:00:00+06:00`);
  if (!Number.isFinite(ms)) return baseDateStr;
  const shifted = new Date(ms + offsetDays * 86400000);
  return getDhakaDateParts(shifted.toISOString()).dateStr;
}

export function createDefaultAdminFilter(): AdminFilterState {
  const now = getDhakaDateParts(new Date().toISOString());
  return {
    mode: 'all',
    year: now.year,
    month: now.month,
    startDate: now.dateStr,
    startTime: '00:00',
    endDate: now.dateStr,
    endTime: '23:59',
    pageId: 'all',
    status: 'all',
    payment: 'all',
  };
}

export function isDefaultAdminFilter(filter: AdminFilterState): boolean {
  return (
    filter.mode === 'all' &&
    filter.pageId === 'all' &&
    filter.status === 'all' &&
    filter.payment === 'all'
  );
}

export function getAllSelectableYears(orders: Order[]): number[] {
  const nowYear = getDhakaDateParts(new Date().toISOString()).year;
  const set = new Set<number>();
  // Always display a broad, complete multi-year range plus any order years
  for (let y = 2020; y <= nowYear + 2; y++) {
    set.add(y);
  }
  for (const order of orders) {
    set.add(getDhakaDateParts(order.createdAt).year);
  }
  return Array.from(set).sort((a, b) => b - a);
}

export function filterOrdersByState(
  orders: Order[],
  filter: AdminFilterState
): Order[] {
  let startBoundMs: number | null = null;
  let endBoundMs: number | null = null;

  if (filter.mode === 'datetime') {
    if (filter.startDate) {
      const sTime = /^\d{2}:\d{2}$/.test(filter.startTime)
        ? filter.startTime
        : '00:00';
      const parsed = Date.parse(`${filter.startDate}T${sTime}:00+06:00`);
      if (Number.isFinite(parsed)) startBoundMs = parsed;
    }
    if (filter.endDate) {
      const eTime = /^\d{2}:\d{2}$/.test(filter.endTime)
        ? filter.endTime
        : '23:59';
      const parsed = Date.parse(`${filter.endDate}T${eTime}:59.999+06:00`);
      if (Number.isFinite(parsed)) endBoundMs = parsed;
    }
    if (
      startBoundMs !== null &&
      endBoundMs !== null &&
      startBoundMs > endBoundMs
    ) {
      const swap = startBoundMs;
      startBoundMs = endBoundMs;
      endBoundMs = swap;
    }
  }

  return orders.filter((order) => {
    if (filter.pageId !== 'all' && order.pageId !== filter.pageId) {
      return false;
    }
    if (filter.status === 'active-only') {
      if (order.status === 'cancelled' || order.status === 'returned') {
        return false;
      }
    } else if (filter.status !== 'all' && order.status !== filter.status) {
      return false;
    }
    if (filter.payment !== 'all' && order.paymentMethod !== filter.payment) {
      return false;
    }

    if (filter.mode === 'all') return true;

    if (filter.mode === 'datetime') {
      const orderMs = new Date(order.createdAt).getTime();
      if (!Number.isFinite(orderMs)) return false;
      if (startBoundMs !== null && orderMs < startBoundMs) return false;
      if (endBoundMs !== null && orderMs > endBoundMs) return false;
      return true;
    }

    const parts = getDhakaDateParts(order.createdAt);
    if (parts.year !== filter.year) return false;
    if (filter.mode === 'month' && parts.month !== filter.month) return false;
    return true;
  });
}

export function getOrderFinancials(order: Order) {
  const qty = Math.max(0, Math.round(Number(order.quantity) || 0));
  const unitOffer = Math.max(0, Math.round(Number(order.unitOfferPrice) || 0));
  const shipping = Math.max(0, Math.round(Number(order.shippingFee) || 0));
  const addonItems = Array.isArray(order.addonItems) ? order.addonItems : [];
  const addonQty = addonItems.reduce(
    (sum, item) => sum + Math.max(1, Math.round(Number(item.quantity) || 1)),
    0
  );
  const addonOfferTotal = addonItems.reduce(
    (sum, item) =>
      sum +
      Math.max(0, Math.round(Number(item.offerPrice) || 0)) *
        Math.max(1, Math.round(Number(item.quantity) || 1)),
    0
  );
  const productSubtotal = Math.round(unitOffer * qty + addonOfferTotal);
  const rawGrand = Number(order.grandTotal);
  const grandTotal = Number.isFinite(rawGrand)
    ? Math.max(0, Math.round(rawGrand))
    : productSubtotal + shipping;
  const discount = Math.max(0, Math.round(Number(order.discountTotal) || 0));

  return {
    qty,
    addonQty,
    addonOfferTotal,
    productSubtotal,
    shipping,
    grandTotal,
    discount,
  };
}

export function formatTaka(value: number): string {
  return `${Math.round(value).toLocaleString('en-US')}৳`;
}

export function formatFilterSummary(
  filter: AdminFilterState,
  pages: LandingPage[]
): { timeLabel: string; productLabel: string; extraLabel: string } {
  let timeLabel = 'সব সময়';
  if (filter.mode === 'year') {
    timeLabel = `${filter.year} সাল (পুরো বছর)`;
  } else if (filter.mode === 'month') {
    timeLabel = `${BN_MONTHS[filter.month - 1]} ${filter.year}`;
  } else if (filter.mode === 'datetime') {
    const startText = filter.startDate
      ? `${filter.startDate} ${filter.startTime || '00:00'}`
      : 'শুরু';
    const endText = filter.endDate
      ? `${filter.endDate} ${filter.endTime || '23:59'}`
      : 'এখন';
    timeLabel =
      filter.startDate && filter.startDate === filter.endDate &&
      filter.startTime === '00:00' &&
      filter.endTime === '23:59'
        ? `তারিখ: ${filter.startDate}`
        : `${startText} → ${endText}`;
  }

  const foundPage =
    filter.pageId === 'all'
      ? null
      : pages.find((p) => p.id === filter.pageId);
  const productLabel = foundPage
    ? `${foundPage.brandName}`
    : 'সব পণ্য ও পেজ';

  const extras: string[] = [];
  if (filter.status === 'active-only') extras.push('শুধু কার্যকর');
  else if (filter.status !== 'all') extras.push(`স্ট্যাটাস: ${filter.status}`);
  if (filter.payment !== 'all') {
    extras.push(filter.payment === 'bkash' ? 'bKash' : 'COD');
  }

  return {
    timeLabel,
    productLabel,
    extraLabel: extras.join(' · '),
  };
}
