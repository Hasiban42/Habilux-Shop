import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Check, RotateCcw, X } from 'lucide-react';
import {
  type AdminFilterState,
  BN_MONTHS,
  createDefaultAdminFilter,
  type FilterPaymentMode,
  type FilterPeriodMode,
  type FilterStatusMode,
  getAllSelectableYears,
  getDhakaDateParts,
  shiftDhakaDate,
} from '../../utils/adminFilters';
import type { LandingPage, Order } from '../../types';

interface FilterPopupModalProps {
  open: boolean;
  value: AdminFilterState;
  orders: Order[];
  pages: LandingPage[];
  onClose: () => void;
  onApply: (next: AdminFilterState) => void;
}

const STATUS_CHOICES: { value: FilterStatusMode; label: string }[] = [
  { value: 'all', label: 'সব স্ট্যাটাস' },
  { value: 'active-only', label: 'শুধু কার্যকর' },
  { value: 'pending', label: 'Pending' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'processing', label: 'Processing' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'returned', label: 'Returned' },
];

export const FilterPopupModal: React.FC<FilterPopupModalProps> = ({
  open,
  value,
  orders,
  pages,
  onClose,
  onApply,
}) => {
  const [draft, setDraft] = useState<AdminFilterState>(value);

  useEffect(() => {
    if (open) {
      setDraft({ ...value });
    }
  }, [open, value]);

  const allYears = useMemo(() => getAllSelectableYears(orders), [orders]);

  const yearOrderCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const order of orders) {
      const y = getDhakaDateParts(order.createdAt).year;
      counts.set(y, (counts.get(y) || 0) + 1);
    }
    return counts;
  }, [orders]);

  const monthOrderCountsForSelectedYear = useMemo(() => {
    const counts = new Map<number, number>();
    for (const order of orders) {
      const parts = getDhakaDateParts(order.createdAt);
      if (parts.year === draft.year) {
        counts.set(parts.month, (counts.get(parts.month) || 0) + 1);
      }
    }
    return counts;
  }, [orders, draft.year]);

  if (!open) return null;

  const todayStr = getDhakaDateParts(new Date().toISOString()).dateStr;

  const applyQuickDatetimePreset = (
    preset: 'today' | 'yesterday' | '7d' | '30d' | 'this-month'
  ) => {
    const nowParts = getDhakaDateParts(new Date().toISOString());
    if (preset === 'today') {
      setDraft((prev) => ({
        ...prev,
        mode: 'datetime',
        startDate: nowParts.dateStr,
        startTime: '00:00',
        endDate: nowParts.dateStr,
        endTime: '23:59',
      }));
    } else if (preset === 'yesterday') {
      const yest = shiftDhakaDate(nowParts.dateStr, -1);
      setDraft((prev) => ({
        ...prev,
        mode: 'datetime',
        startDate: yest,
        startTime: '00:00',
        endDate: yest,
        endTime: '23:59',
      }));
    } else if (preset === '7d') {
      setDraft((prev) => ({
        ...prev,
        mode: 'datetime',
        startDate: shiftDhakaDate(nowParts.dateStr, -6),
        startTime: '00:00',
        endDate: nowParts.dateStr,
        endTime: '23:59',
      }));
    } else if (preset === '30d') {
      setDraft((prev) => ({
        ...prev,
        mode: 'datetime',
        startDate: shiftDhakaDate(nowParts.dateStr, -29),
        startTime: '00:00',
        endDate: nowParts.dateStr,
        endTime: '23:59',
      }));
    } else {
      const monthFirst = `${nowParts.year}-${String(nowParts.month).padStart(2, '0')}-01`;
      setDraft((prev) => ({
        ...prev,
        mode: 'datetime',
        startDate: monthFirst,
        startTime: '00:00',
        endDate: nowParts.dateStr,
        endTime: '23:59',
      }));
    }
  };

  const modeTabs: { id: FilterPeriodMode; label: string }[] = [
    { id: 'all', label: 'সব সময়' },
    { id: 'month', label: 'মাস ও বছর' },
    { id: 'year', label: 'শুধু বছর' },
    { id: 'datetime', label: 'তারিখ ও সময়' },
  ];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[75] bg-slate-950/45 backdrop-blur-[2px] flex items-center justify-center p-3 font-bengali"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white border border-neutral-200 rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        {/* Compact Header */}
        <div className="px-4 py-3 border-b border-neutral-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-emerald-600 shrink-0" />
            <h3 className="text-sm font-bold text-neutral-900">
              হিসাব ও অর্ডার ফিল্টার
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 cursor-pointer"
            aria-label="Close filter"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Compact Body */}
        <div className="p-4 overflow-y-auto space-y-4">
          {/* Mode Segmented Control */}
          <div className="grid grid-cols-4 gap-1 p-1 bg-neutral-100 rounded-xl">
            {modeTabs.map((tab) => {
              const active = draft.mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, mode: tab.id }))
                  }
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-neutral-900 shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* All Years Grid */}
          {(draft.mode === 'year' || draft.mode === 'month') && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-600">
                <span>বছর সিলেক্ট করুন</span>
                <span className="tabular-nums text-neutral-900 font-bold">
                  {draft.year}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {allYears.map((yr) => {
                  const selected = draft.year === yr;
                  const count = yearOrderCounts.get(yr) || 0;
                  return (
                    <button
                      key={yr}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({ ...prev, year: yr }))
                      }
                      className={`py-1.5 px-1.5 rounded-lg border text-xs font-bold tabular-nums transition-colors cursor-pointer text-center ${
                        selected
                          ? 'bg-neutral-900 text-white border-neutral-900'
                          : 'bg-white text-neutral-800 border-neutral-200 hover:bg-neutral-50'
                      }`}
                    >
                      <span>{yr}</span>
                      {count > 0 && (
                        <span
                          className={`ml-1 text-[10px] font-medium ${
                            selected ? 'text-emerald-300' : 'text-neutral-400'
                          }`}
                        >
                          ({count})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* All 12 Months Grid */}
          {draft.mode === 'month' && (
            <div className="space-y-1.5 pt-2 border-t border-neutral-100">
              <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-600">
                <span>মাস সিলেক্ট করুন ({draft.year})</span>
                <span className="text-emerald-700 font-bold">
                  {BN_MONTHS[draft.month - 1]}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {BN_MONTHS.map((label, idx) => {
                  const monthNum = idx + 1;
                  const selected = draft.month === monthNum;
                  const count =
                    monthOrderCountsForSelectedYear.get(monthNum) || 0;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({ ...prev, month: monthNum }))
                      }
                      className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer flex items-center justify-between gap-1 ${
                        selected
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-neutral-800 border-neutral-200 hover:bg-neutral-50'
                      }`}
                    >
                      <span className="truncate">{label}</span>
                      {count > 0 && (
                        <span
                          className={`text-[10px] tabular-nums shrink-0 ${
                            selected ? 'text-emerald-100' : 'text-neutral-400'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Date & Time Range */}
          {draft.mode === 'datetime' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'today', label: 'আজ' },
                    { id: 'yesterday', label: 'গতকাল' },
                    { id: '7d', label: '৭ দিন' },
                    { id: '30d', label: '৩০ দিন' },
                    { id: 'this-month', label: 'এই মাস' },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyQuickDatetimePreset(preset.id)}
                    className="px-2.5 py-1 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-[11px] font-semibold text-neutral-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                <div className="grid grid-cols-12 items-center gap-2">
                  <span className="col-span-2 text-[11px] font-semibold text-neutral-600">
                    শুরু
                  </span>
                  <input
                    type="date"
                    max={todayStr}
                    value={draft.startDate}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        startDate: e.target.value,
                      }))
                    }
                    className="col-span-6 rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs font-mono-tabular"
                  />
                  <input
                    type="time"
                    value={draft.startTime}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        startTime: e.target.value,
                      }))
                    }
                    className="col-span-4 rounded-lg border border-neutral-300 px-2 py-1.5 text-xs font-mono-tabular"
                  />
                </div>

                <div className="grid grid-cols-12 items-center gap-2">
                  <span className="col-span-2 text-[11px] font-semibold text-neutral-600">
                    শেষ
                  </span>
                  <input
                    type="date"
                    value={draft.endDate}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        endDate: e.target.value,
                      }))
                    }
                    className="col-span-6 rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs font-mono-tabular"
                  />
                  <input
                    type="time"
                    value={draft.endTime}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        endTime: e.target.value,
                      }))
                    }
                    className="col-span-4 rounded-lg border border-neutral-300 px-2 py-1.5 text-xs font-mono-tabular"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Compact Product, Status & Payment Selects */}
          <div className="pt-3 border-t border-neutral-100 space-y-2.5">
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-neutral-600">
                প্রোডাক্ট / ল্যান্ডিং পেজ
              </label>
              <select
                value={draft.pageId}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, pageId: e.target.value }))
                }
                className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs font-medium"
              >
                <option value="all">সব পণ্য ({pages.length}টি)</option>
                {pages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.brandName} (/p/{p.slug})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-neutral-600">
                  অর্ডার স্ট্যাটাস
                </label>
                <select
                  value={draft.status}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      status: e.target.value as FilterStatusMode,
                    }))
                  }
                  className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs font-medium"
                >
                  {STATUS_CHOICES.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-neutral-600">
                  পেমেন্ট মেথড
                </label>
                <select
                  value={draft.payment}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      payment: e.target.value as FilterPaymentMode,
                    }))
                  }
                  className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs font-medium"
                >
                  <option value="all">সব পেমেন্ট</option>
                  <option value="cod">ক্যাশ অন ডেলিভারি (COD)</option>
                  <option value="bkash">বিকাশ (bKash)</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Compact Footer */}
        <div className="px-4 py-3 border-t border-neutral-200 bg-neutral-50 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDraft(createDefaultAdminFilter())}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>রিসেট</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-100 text-xs font-semibold text-neutral-700 cursor-pointer whitespace-nowrap shrink-0"
            >
              বাতিল
            </button>
            <button
              type="button"
              onClick={() => {
                onApply(draft);
                onClose();
              }}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
              <span>ফিল্টার করুন</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
