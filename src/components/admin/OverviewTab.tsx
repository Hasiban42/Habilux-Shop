import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Ban,
  BarChart3,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  Filter,
  Layers,
  Package,
  RotateCcw,
  ShoppingBag,
  Wallet,
} from 'lucide-react';
import { getThemeMeta } from '../../themes';
import type { LandingPage, Order, OrderStatus } from '../../types';
import {
  type AdminFilterState,
  BN_MONTHS,
  BN_SHORT_MONTHS,
  createDefaultAdminFilter,
  filterOrdersByState,
  formatFilterSummary,
  formatTaka,
  getDhakaDateParts,
  getOrderFinancials,
  isDefaultAdminFilter,
} from '../../utils/adminFilters';
import { TransitionOverlay, useTransitionFeedback } from '../TransitionLoader';
import { FilterPopupModal } from './FilterPopupModal';

interface OverviewTabProps {
  orders: Order[];
  pages: LandingPage[];
  filter: AdminFilterState;
  onFilterChange: (next: AdminFilterState) => void;
  canEditPages: boolean;
  copiedSlug: string | null;
  onCopyAdLink: (slug: string) => void;
  onEditPage: (page: LandingPage) => void;
  onOpenPages: () => void;
  onOpenOrders: (presetPatch?: Partial<AdminFilterState>) => void;
}

const STATUS_META: {
  key: OrderStatus;
  label: string;
  barClass: string;
  textClass: string;
  surfaceClass: string;
}[] = [
  {
    key: 'pending',
    label: 'পেন্ডিং (নতুন)',
    barClass: 'bg-amber-500',
    textClass: 'text-amber-800',
    surfaceClass: 'bg-amber-50/70 border-amber-200/80',
  },
  {
    key: 'confirmed',
    label: 'কনফার্মড',
    barClass: 'bg-sky-500',
    textClass: 'text-sky-800',
    surfaceClass: 'bg-sky-50/70 border-sky-200/80',
  },
  {
    key: 'processing',
    label: 'প্যাকেজিং / প্রসেসিং',
    barClass: 'bg-indigo-500',
    textClass: 'text-indigo-800',
    surfaceClass: 'bg-indigo-50/70 border-indigo-200/80',
  },
  {
    key: 'shipped',
    label: 'কুরিয়ারে পাঠানো',
    barClass: 'bg-cyan-600',
    textClass: 'text-cyan-800',
    surfaceClass: 'bg-cyan-50/70 border-cyan-200/80',
  },
  {
    key: 'delivered',
    label: 'ডেলিভারি সম্পন্ন',
    barClass: 'bg-emerald-600',
    textClass: 'text-emerald-800',
    surfaceClass: 'bg-emerald-50/70 border-emerald-200/80',
  },
  {
    key: 'cancelled',
    label: 'ক্যানসেলড / ডিক্লাইন্ড',
    barClass: 'bg-rose-500',
    textClass: 'text-rose-800',
    surfaceClass: 'bg-rose-50/70 border-rose-200/80',
  },
  {
    key: 'returned',
    label: 'রিটার্নড',
    barClass: 'bg-orange-500',
    textClass: 'text-orange-800',
    surfaceClass: 'bg-orange-50/70 border-orange-200/80',
  },
];

export const OverviewTab: React.FC<OverviewTabProps> = ({
  orders,
  pages,
  filter,
  onFilterChange,
  canEditPages,
  copiedSlug,
  onCopyAdLink,
  onEditPage,
  onOpenPages,
  onOpenOrders,
}) => {
  const [filterPopupOpen, setFilterPopupOpen] = useState(false);
  const [hoveredBucketIndex, setHoveredBucketIndex] = useState<number | null>(
    null
  );
  const {
    transitionActive,
    transitionAccent,
    triggerTransition,
  } = useTransitionFeedback('#111827');

  const nowParts = useMemo(
    () => getDhakaDateParts(new Date().toISOString()),
    []
  );

  const filteredOrders = useMemo(
    () => filterOrdersByState(orders, filter),
    [orders, filter]
  );

  const filteredPages = useMemo(() => {
    if (filter.pageId === 'all') return pages;
    return pages.filter((p) => p.id === filter.pageId);
  }, [pages, filter.pageId]);

  // Precision Financial & Unit Accounting
  const stats = useMemo(() => {
    let totalOrders = 0;
    let activeOrders = 0;
    let cancelledOrders = 0;
    let returnedOrders = 0;
    let deliveredOrders = 0;
    let pendingOrders = 0;

    let totalOrderedUnits = 0;
    let activeUnits = 0;
    let cancelledUnits = 0;
    let returnedUnits = 0;
    let deliveredUnits = 0;

    let netRevenue = 0;
    let netProductRevenue = 0;
    let netShippingRevenue = 0;
    let grossOrderedValue = 0;
    let cancelledValue = 0;
    let returnedValue = 0;
    let deliveredValue = 0;
    let pendingValue = 0;
    let totalCustomerSavings = 0;

    let codCount = 0;
    let codValue = 0;
    let bkashCount = 0;
    let bkashValue = 0;

    const statusBuckets: Record<
      OrderStatus,
      { count: number; units: number; amount: number }
    > = {
      pending: { count: 0, units: 0, amount: 0 },
      confirmed: { count: 0, units: 0, amount: 0 },
      processing: { count: 0, units: 0, amount: 0 },
      shipped: { count: 0, units: 0, amount: 0 },
      delivered: { count: 0, units: 0, amount: 0 },
      cancelled: { count: 0, units: 0, amount: 0 },
      returned: { count: 0, units: 0, amount: 0 },
    };

    for (const order of filteredOrders) {
      const f = getOrderFinancials(order);
      const status: OrderStatus = statusBuckets[order.status]
        ? order.status
        : 'pending';

      totalOrders += 1;
      totalOrderedUnits += f.qty;
      grossOrderedValue += f.grandTotal;

      statusBuckets[status].count += 1;
      statusBuckets[status].units += f.qty;
      statusBuckets[status].amount += f.grandTotal;

      if (status === 'cancelled') {
        cancelledOrders += 1;
        cancelledUnits += f.qty;
        cancelledValue += f.grandTotal;
      } else if (status === 'returned') {
        returnedOrders += 1;
        returnedUnits += f.qty;
        returnedValue += f.grandTotal;
      } else {
        activeOrders += 1;
        activeUnits += f.qty;
        netRevenue += f.grandTotal;
        netProductRevenue += f.productSubtotal;
        netShippingRevenue += f.shipping;
        totalCustomerSavings += f.discount;

        if (order.paymentMethod === 'bkash') {
          bkashCount += 1;
          bkashValue += f.grandTotal;
        } else {
          codCount += 1;
          codValue += f.grandTotal;
        }
      }

      if (status === 'delivered') {
        deliveredOrders += 1;
        deliveredUnits += f.qty;
        deliveredValue += f.grandTotal;
      }
      if (status === 'pending') {
        pendingOrders += 1;
        pendingValue += f.grandTotal;
      }
    }

    const totalViews = filteredPages.reduce(
      (sum, p) => sum + Math.max(0, Number(p.viewsCount) || 0),
      0
    );
    const totalInventoryUnits = filteredPages.reduce(
      (sum, p) =>
        sum +
        p.variants.reduce((vs, v) => vs + Math.max(0, Number(v.stock) || 0), 0),
      0
    );
    const lowStockCount = filteredPages.reduce(
      (sum, p) => sum + p.variants.filter((v) => v.stock <= 10).length,
      0
    );

    const avgOrderValue =
      activeOrders > 0 ? Math.round(netRevenue / activeOrders) : 0;
    const cancelRate =
      totalOrders > 0 ? ((cancelledOrders / totalOrders) * 100).toFixed(1) : '0.0';
    const conversionRate =
      totalViews > 0 ? ((activeOrders / totalViews) * 100).toFixed(2) : '0.00';

    return {
      totalOrders,
      activeOrders,
      cancelledOrders,
      returnedOrders,
      deliveredOrders,
      pendingOrders,
      totalOrderedUnits,
      activeUnits,
      cancelledUnits,
      returnedUnits,
      deliveredUnits,
      netRevenue,
      netProductRevenue,
      netShippingRevenue,
      grossOrderedValue,
      cancelledValue,
      returnedValue,
      deliveredValue,
      pendingValue,
      totalCustomerSavings,
      codCount,
      codValue,
      bkashCount,
      bkashValue,
      statusBuckets,
      totalViews,
      totalInventoryUnits,
      lowStockCount,
      avgOrderValue,
      cancelRate,
      conversionRate,
    };
  }, [filteredOrders, filteredPages]);

  // Adaptive Chart Series: Hourly for single-day datetime, Daily for month/range, Monthly for year/all
  const chartData = useMemo(() => {
    if (
      filter.mode === 'datetime' &&
      filter.startDate &&
      filter.startDate === filter.endDate
    ) {
      const buckets = Array.from({ length: 24 }, (_, hr) => ({
        label: String(hr).padStart(2, '0'),
        fullLabel: `${filter.startDate} (${String(hr).padStart(2, '0')}:00 – ${String(hr).padStart(2, '0')}:59)`,
        activeOrders: 0,
        cancelledOrders: 0,
        activeUnits: 0,
        netRevenue: 0,
        cancelledValue: 0,
      }));
      for (const order of filteredOrders) {
        const parts = getDhakaDateParts(order.createdAt);
        const hr = Math.min(23, Math.max(0, Number(parts.timeStr.slice(0, 2)) || 0));
        const bucket = buckets[hr];
        const f = getOrderFinancials(order);
        if (order.status === 'cancelled' || order.status === 'returned') {
          bucket.cancelledOrders += 1;
          bucket.cancelledValue += f.grandTotal;
        } else {
          bucket.activeOrders += 1;
          bucket.activeUnits += f.qty;
          bucket.netRevenue += f.grandTotal;
        }
      }
      return {
        title: `ঘণ্টা ভিত্তিক সেলস চিত্র (${filter.startDate})`,
        subtitle: 'নির্বাচিত তারিখের প্রতিটি ঘণ্টার কার্যকর অর্ডার ও ক্যানসেল হিসাব',
        buckets,
        maxRevenue: Math.max(1, ...buckets.map((b) => b.netRevenue)),
      };
    }

    if (filter.mode === 'datetime') {
      const dateMap = new Map<
        string,
        {
          label: string;
          fullLabel: string;
          activeOrders: number;
          cancelledOrders: number;
          activeUnits: number;
          netRevenue: number;
          cancelledValue: number;
        }
      >();
      for (const order of filteredOrders) {
        const parts = getDhakaDateParts(order.createdAt);
        const key = parts.dateStr;
        const existing = dateMap.get(key) || {
          label: key.slice(5),
          fullLabel: key,
          activeOrders: 0,
          cancelledOrders: 0,
          activeUnits: 0,
          netRevenue: 0,
          cancelledValue: 0,
        };
        const f = getOrderFinancials(order);
        if (order.status === 'cancelled' || order.status === 'returned') {
          existing.cancelledOrders += 1;
          existing.cancelledValue += f.grandTotal;
        } else {
          existing.activeOrders += 1;
          existing.activeUnits += f.qty;
          existing.netRevenue += f.grandTotal;
        }
        dateMap.set(key, existing);
      }
      const buckets = Array.from(dateMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, v]) => v);
      return {
        title: `তারিখ রেঞ্জ সেলস বিশ্লেষণ (${filter.startDate || '...'} → ${filter.endDate || '...'})`,
        subtitle: 'নির্বাচিত তারিখ ও সময়ের মধ্যে প্রতিদিনের কার্যকর বিক্রয় ও ক্যানসেল',
        buckets,
        maxRevenue: Math.max(1, ...buckets.map((b) => b.netRevenue)),
      };
    }

    if (filter.mode === 'month') {
      const daysInMonth = new Date(filter.year, filter.month, 0).getDate();
      const buckets = Array.from({ length: daysInMonth }, (_, idx) => ({
        label: String(idx + 1),
        fullLabel: `${idx + 1} ${BN_MONTHS[filter.month - 1]} ${filter.year}`,
        activeOrders: 0,
        cancelledOrders: 0,
        activeUnits: 0,
        netRevenue: 0,
        cancelledValue: 0,
      }));
      for (const order of filteredOrders) {
        const parts = getDhakaDateParts(order.createdAt);
        const bucket = buckets[parts.day - 1];
        if (!bucket) continue;
        const f = getOrderFinancials(order);
        if (order.status === 'cancelled' || order.status === 'returned') {
          bucket.cancelledOrders += 1;
          bucket.cancelledValue += f.grandTotal;
        } else {
          bucket.activeOrders += 1;
          bucket.activeUnits += f.qty;
          bucket.netRevenue += f.grandTotal;
        }
      }
      return {
        title: `দৈনিক সেলস চিত্র — ${BN_MONTHS[filter.month - 1]} ${filter.year}`,
        subtitle: 'প্রতিদিনের কার্যকর বিক্রয় (সবুজ) ও ক্যানসেল (লাল)',
        buckets,
        maxRevenue: Math.max(1, ...buckets.map((b) => b.netRevenue)),
      };
    }

    // For 'year' or 'all': show 12 months for filter.year (still obeying status/payment/page filters)
    const chartYear = filter.year;
    const yearScopedOrders =
      filter.mode === 'year'
        ? filteredOrders
        : filteredOrders.filter(
            (order) => getDhakaDateParts(order.createdAt).year === chartYear
          );

    const buckets = BN_SHORT_MONTHS.map((shortLabel, idx) => ({
      label: shortLabel,
      fullLabel: `${BN_MONTHS[idx]} ${chartYear}`,
      activeOrders: 0,
      cancelledOrders: 0,
      activeUnits: 0,
      netRevenue: 0,
      cancelledValue: 0,
    }));

    for (const order of yearScopedOrders) {
      const parts = getDhakaDateParts(order.createdAt);
      const bucket = buckets[parts.month - 1];
      if (!bucket) continue;
      const f = getOrderFinancials(order);
      if (order.status === 'cancelled' || order.status === 'returned') {
        bucket.cancelledOrders += 1;
        bucket.cancelledValue += f.grandTotal;
      } else {
        bucket.activeOrders += 1;
        bucket.activeUnits += f.qty;
        bucket.netRevenue += f.grandTotal;
      }
    }

    return {
      title: `মাসিক সেলস ও অর্ডার (${chartYear})`,
      subtitle: `${chartYear} সালের প্রতি মাসের কার্যকর বিক্রয় ও ক্যানসেল`,
      buckets,
      maxRevenue: Math.max(1, ...buckets.map((b) => b.netRevenue)),
    };
  }, [filter, filteredOrders]);

  // Per-page / product precision breakdown
  const pageBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        page: LandingPage;
        totalOrders: number;
        activeOrders: number;
        cancelledOrders: number;
        pendingOrders: number;
        activeUnits: number;
        cancelledUnits: number;
        netRevenue: number;
        cancelledValue: number;
        totalStock: number;
        lowStockVariants: number;
      }
    >();

    for (const page of filteredPages) {
      const totalStock = page.variants.reduce(
        (sum, v) => sum + Math.max(0, Number(v.stock) || 0),
        0
      );
      const lowStockVariants = page.variants.filter((v) => v.stock <= 10).length;
      map.set(page.id, {
        page,
        totalOrders: 0,
        activeOrders: 0,
        cancelledOrders: 0,
        pendingOrders: 0,
        activeUnits: 0,
        cancelledUnits: 0,
        netRevenue: 0,
        cancelledValue: 0,
        totalStock,
        lowStockVariants,
      });
    }

    for (const order of filteredOrders) {
      const entry = map.get(order.pageId);
      if (!entry) continue;
      const f = getOrderFinancials(order);
      entry.totalOrders += 1;
      if (order.status === 'pending') entry.pendingOrders += 1;
      if (order.status === 'cancelled' || order.status === 'returned') {
        entry.cancelledOrders += 1;
        entry.cancelledUnits += f.qty;
        entry.cancelledValue += f.grandTotal;
      } else {
        entry.activeOrders += 1;
        entry.activeUnits += f.qty;
        entry.netRevenue += f.grandTotal;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.netRevenue - a.netRevenue);
  }, [filteredPages, filteredOrders]);

  // Variant-level top sellers
  const variantBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        variantName: string;
        pageBrand: string;
        activeUnits: number;
        cancelledUnits: number;
        netRevenue: number;
        orderCount: number;
      }
    >();

    for (const order of filteredOrders) {
      const key = `${order.pageId}::${order.variantId || order.variantName}`;
      const f = getOrderFinancials(order);
      const existing = map.get(key) || {
        key,
        variantName: order.variantName,
        pageBrand: order.brandName,
        activeUnits: 0,
        cancelledUnits: 0,
        netRevenue: 0,
        orderCount: 0,
      };
      existing.orderCount += 1;
      if (order.status === 'cancelled' || order.status === 'returned') {
        existing.cancelledUnits += f.qty;
      } else {
        existing.activeUnits += f.qty;
        existing.netRevenue += f.grandTotal;
      }
      map.set(key, existing);
    }

    return Array.from(map.values())
      .filter((v) => v.activeUnits > 0)
      .sort((a, b) => b.activeUnits - a.activeUnits || b.netRevenue - a.netRevenue)
      .slice(0, 6);
  }, [filteredOrders]);

  const summary = useMemo(
    () => formatFilterSummary(filter, pages),
    [filter, pages]
  );

  const hasActiveFilters = !isDefaultAdminFilter(filter);
  const activeHoverBucket =
    hoveredBucketIndex !== null ? chartData.buckets[hoveredBucketIndex] : null;

  const isTodaySelected =
    filter.mode === 'datetime' &&
    filter.startDate === nowParts.dateStr &&
    filter.endDate === nowParts.dateStr;
  const isThisMonthSelected =
    filter.mode === 'month' &&
    filter.year === nowParts.year &&
    filter.month === nowParts.month;
  const isThisYearSelected =
    filter.mode === 'year' && filter.year === nowParts.year;

  return (
    <div className="space-y-6">
      {/* Admin Home Header + Clean Compact Filter Bar with Popup Trigger */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white rounded-2xl p-5 sm:p-6 border border-slate-800 space-y-4">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
            স্টোর ওভারভিউ
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            সময়কাল:{' '}
            <span className="font-semibold text-white">
              {summary.timeLabel}
            </span>{' '}
            · পণ্য:{' '}
            <span className="font-semibold text-white">
              {summary.productLabel}
            </span>
            {summary.extraLabel && (
              <>
                {' '}
                ·{' '}
                <span className="font-semibold text-amber-300">
                  {summary.extraLabel}
                </span>
              </>
            )}
          </p>
        </div>

        {/* Clean Compact Quick Filter + Filter Popup Button */}
        <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (filter.mode === 'all') return;
                triggerTransition({
                  durationMs: 150,
                  onSwitch: () =>
                    onFilterChange({
                      ...filter,
                      mode: 'all',
                    }),
                });
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                filter.mode === 'all'
                  ? 'bg-white text-slate-900'
                  : 'bg-slate-950/60 text-slate-300 hover:text-white border border-white/10'
              }`}
            >
              সব সময়
            </button>
            <button
              type="button"
              onClick={() => {
                if (isTodaySelected) return;
                triggerTransition({
                  durationMs: 150,
                  onSwitch: () =>
                    onFilterChange({
                      ...filter,
                      mode: 'datetime',
                      startDate: nowParts.dateStr,
                      startTime: '00:00',
                      endDate: nowParts.dateStr,
                      endTime: '23:59',
                    }),
                });
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                isTodaySelected
                  ? 'bg-white text-slate-900'
                  : 'bg-slate-950/60 text-slate-300 hover:text-white border border-white/10'
              }`}
            >
              আজকের দিন
            </button>
            <button
              type="button"
              onClick={() => {
                if (isThisMonthSelected) return;
                triggerTransition({
                  durationMs: 150,
                  onSwitch: () =>
                    onFilterChange({
                      ...filter,
                      mode: 'month',
                      year: nowParts.year,
                      month: nowParts.month,
                    }),
                });
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                isThisMonthSelected
                  ? 'bg-white text-slate-900'
                  : 'bg-slate-950/60 text-slate-300 hover:text-white border border-white/10'
              }`}
            >
              চলতি মাস
            </button>
            <button
              type="button"
              onClick={() => {
                if (isThisYearSelected) return;
                triggerTransition({
                  durationMs: 150,
                  onSwitch: () =>
                    onFilterChange({
                      ...filter,
                      mode: 'year',
                      year: nowParts.year,
                    }),
                });
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                isThisYearSelected
                  ? 'bg-white text-slate-900'
                  : 'bg-slate-950/60 text-slate-300 hover:text-white border border-white/10'
              }`}
            >
              {nowParts.year} সাল
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() =>
                  triggerTransition({
                    durationMs: 150,
                    onSwitch: () => onFilterChange(createDefaultAdminFilter()),
                  })
                }
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-amber-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>রিসেট</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setFilterPopupOpen(true)}
              className="px-3.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>ফিল্টার করুন</span>
              <Filter className="w-3 h-3 opacity-80" />
            </button>
          </div>
        </div>
      </div>

      {/* Primary Color-Graded KPI Cards (Connected to Orders Tab on Click) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Net Sales / Revenue */}
        <button
          type="button"
          onClick={() => onOpenOrders({ status: 'active-only' })}
          className="text-left rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/60 p-5 space-y-2.5 hover:border-emerald-300 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-emerald-800">
              মোট কার্যকর বিক্রয় (সেলস)
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-emerald-950 tabular-nums tracking-tight">
            {formatTaka(stats.netRevenue)}
          </div>
          <div className="text-[11px] font-medium text-emerald-800/80 tabular-nums leading-relaxed">
            পণ্য: {formatTaka(stats.netProductRevenue)} + ডেলিভারি:{' '}
            {formatTaka(stats.netShippingRevenue)}
          </div>
        </button>

        {/* 2. Total Units / Products Ordered */}
        <button
          type="button"
          onClick={() => onOpenOrders({ status: 'active-only' })}
          className="text-left rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50/90 via-white to-indigo-50/50 p-5 space-y-2.5 hover:border-sky-300 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-sky-900">
              মোট প্রোডাক্ট বিক্রি (পিস)
            </span>
            <div className="w-8 h-8 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-sky-950 tabular-nums tracking-tight">
            {stats.activeUnits.toLocaleString('en-US')}{' '}
            <span className="text-sm font-bold text-sky-700">পিস</span>
          </div>
          <div className="text-[11px] font-medium text-sky-900/75 tabular-nums leading-relaxed">
            ডেলিভারি: {stats.deliveredUnits} পিস · চলমান:{' '}
            {Math.max(0, stats.activeUnits - stats.deliveredUnits)} পিস
          </div>
        </button>

        {/* 3. Active Effective Orders & Average Order Value */}
        <button
          type="button"
          onClick={() => onOpenOrders({ status: 'active-only' })}
          className="text-left rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/85 via-white to-slate-50 p-5 space-y-2.5 hover:border-amber-300 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-900">
              কার্যকর অর্ডার সংখ্যা
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-neutral-900 tabular-nums tracking-tight">
            {stats.activeOrders.toLocaleString('en-US')}{' '}
            <span className="text-sm font-bold text-neutral-600">টি</span>
          </div>
          <div className="text-[11px] font-medium text-neutral-600 tabular-nums leading-relaxed">
            পেন্ডিং: {stats.pendingOrders}টি · গড় অর্ডার:{' '}
            {formatTaka(stats.avgOrderValue)}
          </div>
        </button>

        {/* 4. Cancelled & Returned Orders */}
        <button
          type="button"
          onClick={() => onOpenOrders({ status: 'cancelled' })}
          className="text-left rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50/90 via-white to-orange-50/50 p-5 space-y-2.5 hover:border-rose-300 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-rose-900">
              ক্যানসেল ও রিটার্ন
            </span>
            <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <Ban className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-rose-950 tabular-nums tracking-tight">
            {(stats.cancelledOrders + stats.returnedOrders).toLocaleString('en-US')}{' '}
            <span className="text-sm font-bold text-rose-700">টি</span>
          </div>
          <div className="text-[11px] font-medium text-rose-900/80 tabular-nums leading-relaxed">
            ক্যানসেল: {stats.cancelledOrders}টি · রিটার্ন: {stats.returnedOrders}টি
            {' '}({stats.cancelledUnits + stats.returnedUnits} পিস ·{' '}
            {formatTaka(stats.cancelledValue + stats.returnedValue)})
          </div>
        </button>
      </div>

      {/* Secondary Compact Operational Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-neutral-200 rounded-2xl divide-y sm:divide-y-0 sm:divide-x divide-neutral-200 overflow-hidden">
        <button
          type="button"
          onClick={() => onOpenOrders({ status: 'delivered' })}
          className="p-4 space-y-1 text-left hover:bg-neutral-50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>ডেলিভারি সম্পন্ন</span>
          </div>
          <div className="text-lg font-extrabold text-neutral-900 tabular-nums">
            {stats.deliveredOrders}টি · {formatTaka(stats.deliveredValue)}
          </div>
          <div className="text-[11px] text-neutral-500 tabular-nums">
            {stats.deliveredUnits} পিস পণ্য ডেলিভারি হয়েছে
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenOrders({ status: 'pending' })}
          className="p-4 space-y-1 text-left hover:bg-neutral-50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700">
            <Clock className="w-3.5 h-3.5" />
            <span>পেন্ডিং (কল বাকি)</span>
          </div>
          <div className="text-lg font-extrabold text-neutral-900 tabular-nums">
            {stats.pendingOrders}টি · {formatTaka(stats.pendingValue)}
          </div>
          <div className="text-[11px] text-neutral-500 tabular-nums">
            ক্লিক করে পেন্ডিং অর্ডার দেখুন →
          </div>
        </button>

        <div className="p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-700">
            <Eye className="w-3.5 h-3.5" />
            <span>পেজ ভিজিট ও কনভার্সন</span>
          </div>
          <div className="text-lg font-extrabold text-neutral-900 tabular-nums">
            {stats.totalViews.toLocaleString('en-US')} ভিজিট
          </div>
          <div className="text-[11px] text-neutral-500 tabular-nums">
            কার্যকর অর্ডার হার: {stats.conversionRate}%
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenPages}
          className="p-4 space-y-1 text-left hover:bg-neutral-50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-700">
            <Layers className="w-3.5 h-3.5" />
            <span>স্টক ও ইনভেন্টরি</span>
          </div>
          <div className="text-lg font-extrabold text-neutral-900 tabular-nums">
            {stats.totalInventoryUnits.toLocaleString('en-US')} পিস মজুদ
          </div>
          <div
            className={`text-[11px] tabular-nums font-medium ${
              stats.lowStockCount > 0 ? 'text-rose-600' : 'text-neutral-500'
            }`}
          >
            {stats.lowStockCount > 0
              ? `${stats.lowStockCount}টি ভ্যারিয়েন্টে কম স্টক (≤১০)`
              : 'সব ভ্যারিয়েন্ট পর্যাপ্ত স্টকে'}
          </div>
        </button>
      </div>

      {/* Interactive Trend Chart + Status & Payment Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Sales Bar Chart */}
        <div className="lg:col-span-2 bg-white border border-neutral-200 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-neutral-500">
                <BarChart3 className="w-4 h-4 text-emerald-600" />
                <span>বিক্রয় ও অর্ডার গ্রাফ</span>
              </div>
              <h2 className="text-base font-bold text-neutral-900 mt-0.5">
                {chartData.title}
              </h2>
              <p className="text-xs text-neutral-500">{chartData.subtitle}</p>
            </div>

            {activeHoverBucket ? (
              <div className="rounded-xl bg-slate-900 text-white px-3 py-2 text-xs space-y-0.5 tabular-nums">
                <div className="font-bold text-emerald-300">
                  {activeHoverBucket.fullLabel}
                </div>
                <div>
                  কার্যকর: {activeHoverBucket.activeOrders}টি (
                  {activeHoverBucket.activeUnits} পিস) ·{' '}
                  {formatTaka(activeHoverBucket.netRevenue)}
                </div>
                {activeHoverBucket.cancelledOrders > 0 && (
                  <div className="text-rose-300">
                    ক্যানসেল/রিটার্ন: {activeHoverBucket.cancelledOrders}টি (
                    {formatTaka(activeHoverBucket.cancelledValue)})
                  </div>
                )}
              </div>
            ) : (
              <div className="text-right text-xs text-neutral-500 tabular-nums">
                <div className="font-semibold text-emerald-800">
                  কার্যকর বিক্রয়: {formatTaka(stats.netRevenue)} ({stats.activeUnits} পিস)
                </div>
                {stats.cancelledOrders + stats.returnedOrders > 0 ? (
                  <div className="text-rose-700">
                    ক্যানসেল/রিটার্ন বাদ: {formatTaka(stats.cancelledValue + stats.returnedValue)}
                  </div>
                ) : (
                  <div>কাস্টমার সেভিংস: {formatTaka(stats.totalCustomerSavings)}</div>
                )}
              </div>
            )}
          </div>

          {chartData.buckets.length === 0 || stats.totalOrders === 0 ? (
            <div className="h-52 rounded-xl border border-dashed border-neutral-200 bg-neutral-50/70 flex flex-col items-center justify-center text-center p-6 space-y-2.5">
              <p className="text-sm font-semibold text-neutral-700">
                {hasActiveFilters
                  ? `নির্বাচিত সময়কালে (${summary.timeLabel}) কোনো অর্ডার পাওয়া যায়নি`
                  : 'এখনো কোনো অর্ডার নেই'}
              </p>
              {hasActiveFilters && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFilterPopupOpen(true)}
                    className="px-3.5 py-1.5 rounded-lg border border-neutral-300 bg-white text-neutral-800 text-xs font-semibold cursor-pointer"
                  >
                    ফিল্টার পরিবর্তন করুন
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerTransition({
                        durationMs: 150,
                        onSwitch: () => onFilterChange(createDefaultAdminFilter()),
                      })
                    }
                    className="px-3.5 py-1.5 rounded-lg bg-neutral-900 text-white text-xs font-semibold cursor-pointer"
                  >
                    সব সময়ের হিসাব দেখুন
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="h-52 flex items-end gap-1 sm:gap-1.5 pt-4 border-b border-neutral-200 pb-1">
                {chartData.buckets.map((bucket, idx) => {
                  const pct =
                    bucket.netRevenue > 0
                      ? Math.max(
                          6,
                          Math.round((bucket.netRevenue / chartData.maxRevenue) * 100)
                        )
                      : 0;
                  const isHovered = hoveredBucketIndex === idx;
                  return (
                    <div
                      key={`${bucket.label}-${idx}`}
                      onMouseEnter={() => setHoveredBucketIndex(idx)}
                      onMouseLeave={() => setHoveredBucketIndex(null)}
                      className="flex-1 h-full flex flex-col justify-end items-center group cursor-pointer"
                    >
                      <div className="w-full h-full flex flex-col justify-end items-center px-0.5">
                        {bucket.cancelledOrders > 0 && (
                          <div
                            title={`ক্যানসেল/রিটার্ন: ${bucket.cancelledOrders}টি (${formatTaka(bucket.cancelledValue)})`}
                            className="w-full max-w-[24px] h-1.5 rounded-t-sm bg-rose-500 mb-0.5 shrink-0"
                          />
                        )}
                        <div
                          style={{ height: `${pct}%` }}
                          className={`w-full max-w-[24px] rounded-t-md transition-all ${
                            pct === 0
                              ? 'h-[3px] bg-neutral-200'
                              : isHovered
                                ? 'bg-emerald-600'
                                : 'bg-gradient-to-t from-emerald-600 to-teal-400'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] font-semibold text-neutral-500 tabular-nums">
                {chartData.buckets.map((bucket, idx) => {
                  const showLabel =
                    chartData.buckets.length <= 15 ||
                    idx === 0 ||
                    idx === chartData.buckets.length - 1 ||
                    (idx + 1) % 3 === 0;
                  return (
                    <div key={`${bucket.label}-${idx}`} className="flex-1 text-center truncate">
                      {showLabel ? bucket.label : ''}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Status Distribution & Payment Split */}
        <div className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <h2 className="text-base font-bold text-neutral-900">
            অর্ডার স্ট্যাটাস
          </h2>

          <div className="space-y-2.5">
            {STATUS_META.map((item) => {
              const bucket = stats.statusBuckets[item.key];
              const sharePct =
                stats.totalOrders > 0
                  ? Math.round((bucket.count / stats.totalOrders) * 100)
                  : 0;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onOpenOrders({ status: item.key })}
                  className={`w-full text-left rounded-xl border px-3 py-2 space-y-1.5 cursor-pointer hover:opacity-90 transition-opacity ${item.surfaceClass}`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-bold ${item.textClass}`}>
                      {item.label}
                    </span>
                    <span className="font-bold text-neutral-900 tabular-nums">
                      {bucket.count}টি · {bucket.units} পিস ·{' '}
                      {formatTaka(bucket.amount)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/80 overflow-hidden">
                    <div
                      style={{ width: `${sharePct}%` }}
                      className={`h-full rounded-full ${item.barClass}`}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Payment Method Reconciliation */}
          <div className="pt-3 border-t border-neutral-200 space-y-2">
            <div className="text-xs font-bold text-neutral-700">
              পেমেন্ট মেথড (কার্যকর অর্ডার)
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
              <button
                type="button"
                onClick={() => onOpenOrders({ payment: 'cod' })}
                className="text-left rounded-xl bg-neutral-50 border border-neutral-200 hover:border-neutral-300 p-2.5 cursor-pointer"
              >
                <div className="text-neutral-500 font-medium">ক্যাশ অন ডেলিভারি</div>
                <div className="font-extrabold text-neutral-900 mt-0.5">
                  {stats.codCount}টি · {formatTaka(stats.codValue)}
                </div>
              </button>
              <button
                type="button"
                onClick={() => onOpenOrders({ payment: 'bkash' })}
                className="text-left rounded-xl bg-pink-50/70 border border-pink-200/80 hover:border-pink-300 p-2.5 cursor-pointer"
              >
                <div className="text-pink-800 font-medium">বিকাশ পেমেন্ট</div>
                <div className="font-extrabold text-pink-950 mt-0.5">
                  {stats.bkashCount}টি · {formatTaka(stats.bkashValue)}
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Product / Landing Page Financial Table */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-neutral-900">
            পণ্য ও পেজ ভিত্তিক হিসাব ({pageBreakdown.length}টি)
          </h2>
          <button
            type="button"
            onClick={onOpenPages}
            className="text-xs font-semibold text-neutral-700 hover:text-neutral-900 inline-flex items-center gap-1 cursor-pointer"
          >
            <span>সব পেজ দেখুন</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {pageBreakdown.length === 0 ? (
          <div className="p-8 text-center text-sm text-neutral-500">
            কোনো ল্যান্ডিং পেজ পাওয়া যায়নি।
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-bold text-neutral-600">
                  <th className="py-3 px-4 sm:px-5">পণ্য ও পেজ</th>
                  <th className="py-3 px-3 text-right">ভিউ</th>
                  <th className="py-3 px-3 text-right">স্টক</th>
                  <th className="py-3 px-3 text-right">সক্রিয় অর্ডার</th>
                  <th className="py-3 px-3 text-right">পিস বিক্রি</th>
                  <th className="py-3 px-3 text-right">ক্যানসেল</th>
                  <th className="py-3 px-4 text-right">কার্যকর সেলস</th>
                  <th className="py-3 px-4 sm:px-5 text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 tabular-nums">
                {pageBreakdown.map((row) => {
                  const p = row.page;
                  const theme = getThemeMeta(p.theme);
                  return (
                    <tr key={p.id} className="hover:bg-neutral-50/80 transition-colors">
                      <td className="py-3.5 px-4 sm:px-5 min-w-[220px]">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-neutral-900">
                            {p.brandName}
                          </span>
                          {p.isDefault && (
                            <span className="text-[11px] font-semibold text-emerald-700">
                              · মেইন
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-neutral-500 truncate max-w-[260px]">
                          {p.headline || theme.name}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right text-neutral-700 font-medium">
                        {p.viewsCount.toLocaleString('en-US')}
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <span
                          className={`font-semibold ${
                            row.lowStockVariants > 0
                              ? 'text-rose-600'
                              : 'text-neutral-700'
                          }`}
                        >
                          {row.totalStock} পিস
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right font-semibold text-neutral-900">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenOrders({ pageId: p.id, status: 'all' })
                          }
                          className="hover:underline cursor-pointer"
                        >
                          {row.activeOrders}টি
                        </button>
                        {row.pendingOrders > 0 && (
                          <span className="block text-[10px] text-amber-700 font-medium">
                            ({row.pendingOrders} পেন্ডিং)
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-right font-bold text-sky-800">
                        {row.activeUnits} পিস
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        {row.cancelledOrders > 0 ? (
                          <span className="text-rose-700 font-semibold">
                            {row.cancelledOrders}টি
                            <span className="block text-[10px] text-rose-500">
                              ({formatTaka(row.cancelledValue)})
                            </span>
                          </span>
                        ) : (
                          <span className="text-neutral-400">০</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-extrabold text-emerald-800">
                        {formatTaka(row.netRevenue)}
                      </td>
                      <td className="py-3.5 px-4 sm:px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onCopyAdLink(p.slug)}
                            className="px-2.5 py-1.5 rounded-lg border border-neutral-300 hover:bg-neutral-100 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            {copiedSlug === p.slug ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedSlug === p.slug ? 'কপি' : 'লিংক'}</span>
                          </button>
                          {canEditPages && (
                            <button
                              type="button"
                              onClick={() => onEditPage(p)}
                              className="px-2.5 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold cursor-pointer"
                            >
                              এডিট
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Top Selling Variants Breakdown */}
      {variantBreakdown.length > 0 && (
        <div className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-bold text-neutral-900">
            শীর্ষ ভ্যারিয়েন্ট ({variantBreakdown.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {variantBreakdown.map((item) => (
              <div
                key={item.key}
                className="rounded-xl border border-neutral-200 bg-neutral-50/60 p-3.5 space-y-1.5"
              >
                <div className="font-bold text-sm text-neutral-900 truncate">
                  {item.variantName}
                </div>
                <div className="text-[11px] text-neutral-500 truncate">
                  {item.pageBrand} · মোট অর্ডার: {item.orderCount}টি
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-neutral-200/80 text-xs tabular-nums">
                  <span className="font-bold text-sky-800">
                    {item.activeUnits} পিস কার্যকর
                    {item.cancelledUnits > 0
                      ? ` (${item.cancelledUnits} বাতিল)`
                      : ''}
                  </span>
                  <span className="font-extrabold text-emerald-800">
                    {formatTaka(item.netRevenue)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <FilterPopupModal
        open={filterPopupOpen}
        value={filter}
        orders={orders}
        pages={pages}
        onClose={() => setFilterPopupOpen(false)}
        onApply={(next) =>
          triggerTransition({
            durationMs: 150,
            onSwitch: () => onFilterChange(next),
          })
        }
      />

      <TransitionOverlay visible={transitionActive} accentColor={transitionAccent} />
    </div>
  );
};
