import React, { useMemo, useState } from 'react';
import {
  Ban,
  CalendarClock,
  Download,
  Eye,
  Filter,
  Loader2,
  MessageCircle,
  Printer,
  RotateCcw,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type {
  LandingPage,
  Order,
  OrderStatus,
  PluginSettings,
  TrashItem,
} from '../../types';
import {
  type AdminFilterState,
  createDefaultAdminFilter,
  filterOrdersByState,
  formatFilterSummary,
  formatTaka,
  getOrderFinancials,
  isDefaultAdminFilter,
} from '../../utils/adminFilters';
import { downloadOrderVoucherPdf } from '../../utils/voucherPdf';
import { TransitionOverlay, useTransitionFeedback } from '../TransitionLoader';
import { ConfirmActionModal } from './ConfirmActionModal';
import { FilterPopupModal } from './FilterPopupModal';

interface OrdersTabProps {
  orders: Order[];
  pages: LandingPage[];
  plugins: PluginSettings;
  authToken: string;
  filter: AdminFilterState;
  onFilterChange: (next: AdminFilterState) => void;
  onOrderUpdated: (updated: Order, updatedPages?: LandingPage[]) => void;
  onOrderDeleted: (
    id: string,
    trashItem?: TrashItem,
    updatedPages?: LandingPage[]
  ) => void;
}

const STATUS_OPTIONS: { value: OrderStatus; label: string; color: string }[] = [
  { value: 'pending', label: 'Pending (নতুন)', color: 'text-amber-700 bg-amber-50 border-amber-200' },
  { value: 'confirmed', label: 'Confirmed', color: 'text-blue-700 bg-blue-50 border-blue-200' },
  { value: 'processing', label: 'Processing', color: 'text-indigo-700 bg-indigo-50 border-indigo-200' },
  { value: 'shipped', label: 'Shipped', color: 'text-sky-700 bg-sky-50 border-sky-200' },
  { value: 'delivered', label: 'Delivered', color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  { value: 'cancelled', label: 'Cancelled / ডিক্লাইন', color: 'text-red-700 bg-red-50 border-red-200' },
  { value: 'returned', label: 'Returned (রিটার্ন)', color: 'text-neutral-700 bg-neutral-100 border-neutral-300' },
];

export const OrdersTab: React.FC<OrdersTabProps> = ({
  orders,
  pages,
  plugins,
  authToken,
  filter,
  onFilterChange,
  onOrderUpdated,
  onOrderDeleted,
}) => {
  const [search, setSearch] = useState('');
  const [filterPopupOpen, setFilterPopupOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [resendingOrderId, setResendingOrderId] = useState<string | null>(null);
  const [tgNotice, setTgNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmCancelOrder, setConfirmCancelOrder] = useState<Order | null>(null);
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [confirmDeleteOrder, setConfirmDeleteOrder] = useState<Order | null>(null);
  const [deletingOrder, setDeletingOrder] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [downloadingVoucherId, setDownloadingVoucherId] = useState<string | null>(null);
  const {
    transitionActive,
    transitionAccent,
    triggerTransition,
  } = useTransitionFeedback('#111827');

  const baseFiltered = useMemo(
    () => filterOrdersByState(orders, filter),
    [orders, filter]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return baseFiltered;
    return baseFiltered.filter(
      (o) =>
        o.id.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q) ||
        o.streetAddress.toLowerCase().includes(q) ||
        o.variantName.toLowerCase().includes(q) ||
        (Array.isArray(o.addonItems) &&
          o.addonItems.some((a) => a.title.toLowerCase().includes(q)))
    );
  }, [baseFiltered, search]);

  const orderListSummary = useMemo(() => {
    let activeCount = 0;
    let activeUnits = 0;
    let netSales = 0;
    let cancelledCount = 0;
    let cancelledUnits = 0;
    let cancelledValue = 0;
    for (const o of filtered) {
      const f = getOrderFinancials(o);
      if (o.status === 'cancelled' || o.status === 'returned') {
        cancelledCount += 1;
        cancelledUnits += f.qty;
        cancelledValue += f.grandTotal;
      } else {
        activeCount += 1;
        activeUnits += f.qty;
        netSales += f.grandTotal;
      }
    }
    return {
      activeCount,
      activeUnits,
      netSales,
      cancelledCount,
      cancelledUnits,
      cancelledValue,
    };
  }, [filtered]);

  const filterSummary = useMemo(
    () => formatFilterSummary(filter, pages),
    [filter, pages]
  );

  const handleStatusChange = async (orderId: string, status: OrderStatus) => {
    setTgNotice(null);
    setUpdatingOrderId(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}`, {
        method: 'PATCH',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTgNotice({
          type: 'error',
          text: data.error || 'অর্ডার স্ট্যাটাস পরিবর্তন করা যায়নি।',
        });
        return false;
      }
      onOrderUpdated(data.order, data.pages as LandingPage[] | undefined);
      if (selectedOrder?.id === orderId) {
        setSelectedOrder(data.order);
      }
      if (status === 'cancelled') {
        setTgNotice({
          type: 'success',
          text: `অর্ডার #${orderId} ক্যানসেল/ডিক্লাইন করা হয়েছে — বিক্রয়ের হিসাব থেকে বাদ দিয়ে ক্যানসেলডে যুক্ত ও স্টক ফেরত দেওয়া হয়েছে।`,
        });
      }
      return true;
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleConfirmCancelOrder = async () => {
    if (!confirmCancelOrder) return;
    setCancellingOrder(true);
    try {
      const ok = await handleStatusChange(confirmCancelOrder.id, 'cancelled');
      if (ok) {
        setConfirmCancelOrder(null);
      }
    } finally {
      setCancellingOrder(false);
    }
  };

  const handleSaveNote = async () => {
    if (!selectedOrder) return;
    setSavingNote(true);
    try {
      const res = await fetch(`/api/admin/orders/${selectedOrder.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ adminNote: noteInput }),
      });
      if (res.ok) {
        const data = await res.json();
        onOrderUpdated(data.order);
        setSelectedOrder(data.order);
      }
    } finally {
      setSavingNote(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteOrder) return;
    const orderId = confirmDeleteOrder.id;
    setDeletingOrder(true);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        onOrderDeleted(
          orderId,
          data.trashItem as TrashItem | undefined,
          data.pages as LandingPage[] | undefined
        );
        if (selectedOrder?.id === orderId) {
          setSelectedOrder(null);
        }
        setConfirmDeleteOrder(null);
        setTgNotice({
          type: 'success',
          text: `অর্ডার #${orderId} ডিলিট বক্সে পাঠানো হয়েছে এবং পণ্যের স্টক সমন্বয় হয়েছে।`,
        });
      }
    } finally {
      setDeletingOrder(false);
    }
  };

  const handleResendTelegram = async (orderId: string) => {
    setResendingOrderId(orderId);
    setTgNotice(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/telegram`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (data.order) {
        onOrderUpdated(data.order);
        if (selectedOrder?.id === orderId) {
          setSelectedOrder(data.order);
        }
      }
      if (!res.ok) {
        setTgNotice({
          type: 'error',
          text: data.error || `Failed to send #${orderId} to Telegram.`,
        });
      } else {
        setTgNotice({
          type: 'success',
          text: `Order #${orderId} packing summary sent to Telegram!`,
        });
      }
    } catch {
      setTgNotice({
        type: 'error',
        text: `Network error sending #${orderId} to Telegram.`,
      });
    } finally {
      setResendingOrderId(null);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Order ID',
      'Date',
      'Brand',
      'Customer',
      'Phone',
      'Address',
      'Product',
      'Qty',
      'Shipping',
      'Total',
      'Payment',
      'Status',
    ];
    const rows = filtered.map((o) => {
      const addonLabels =
        Array.isArray(o.addonItems) && o.addonItems.length > 0
          ? ` + ${o.addonItems.map((a) => `${a.title} (x${a.quantity})`).join(' + ')}`
          : '';
      const totalQty =
        o.quantity +
        (Array.isArray(o.addonItems)
          ? o.addonItems.reduce((sum, a) => sum + Math.max(1, a.quantity || 1), 0)
          : 0);
      return [
        o.id,
        new Date(o.createdAt).toLocaleString('en-GB'),
        o.brandName,
        o.customerName,
        o.customerPhone,
        o.streetAddress,
        `${o.variantName}${addonLabels}`,
        totalQty,
        o.shippingFee,
        o.grandTotal,
        o.paymentMethod.toUpperCase(),
        o.status,
      ];
    });
    const csv = [headers, ...rows]
      .map((r) =>
        r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
      )
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const buildWhatsappConfirmHref = (order: Order) => {
    const cleanPhone = order.customerPhone.replace(/[^\d]/g, '');
    const bdIntl = cleanPhone.startsWith('0')
      ? `88${cleanPhone}`
      : cleanPhone;
    const addonNames =
      Array.isArray(order.addonItems) && order.addonItems.length > 0
        ? ` + ${order.addonItems.map((a) => `${a.title} × ${a.quantity}`).join(' + ')}`
        : '';
    const msg = plugins.whatsappConfirm.confirmTemplate
      .replaceAll('{customerName}', order.customerName)
      .replaceAll('{brandName}', order.brandName)
      .replaceAll('{orderId}', order.id)
      .replaceAll('{product}', `${order.variantName}${addonNames}`)
      .replaceAll('{unitPrice}', String(order.unitOfferPrice))
      .replaceAll('{quantity}', String(order.quantity))
      .replaceAll('{total}', String(order.grandTotal));
    return `https://wa.me/${bdIntl}?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-xl font-bold text-neutral-900">
            অর্ডার তালিকা
          </h2>
          <span className="text-xs font-semibold text-neutral-500 tabular-nums">
            {filtered.length}টি
          </span>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="px-4 py-2 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-800 inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>CSV এক্সপোর্ট</span>
        </button>
      </div>

      {/* Live Reconciled Summary Matching Overview */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
        <div className="rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5">
          <div className="text-neutral-500 font-medium">কার্যকর অর্ডার</div>
          <div className="text-base font-extrabold text-neutral-900 mt-0.5">
            {orderListSummary.activeCount} টি
          </div>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5">
          <div className="text-neutral-500 font-medium">কার্যকর পণ্য (পিস)</div>
          <div className="text-base font-extrabold text-sky-800 mt-0.5">
            {orderListSummary.activeUnits} পিস
          </div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5">
          <div className="text-emerald-800 font-medium">কার্যকর বিক্রয় (বাদ ক্যানসেল)</div>
          <div className="text-base font-extrabold text-emerald-900 mt-0.5">
            {formatTaka(orderListSummary.netSales)}
          </div>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/60 px-3.5 py-2.5">
          <div className="text-rose-800 font-medium">ক্যানসেল ও রিটার্ন</div>
          <div className="text-base font-extrabold text-rose-900 mt-0.5">
            {orderListSummary.cancelledCount}টি · {formatTaka(orderListSummary.cancelledValue)}
          </div>
        </div>
      </div>

      {tgNotice && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
            tgNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {tgNotice.text}
        </div>
      )}

      {/* Filters Row */}
      <div className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="অর্ডার আইডি, নাম বা ফোন খুঁজুন..."
              className="w-full pl-9 pr-3.5 py-2 rounded-lg border border-neutral-300 text-sm"
            />
          </div>

          <select
            value={filter.pageId}
            onChange={(e) => {
              const val = e.target.value;
              triggerTransition({
                durationMs: 150,
                onSwitch: () => onFilterChange({ ...filter, pageId: val }),
              });
            }}
            className="rounded-lg border border-neutral-300 px-3 py-2 text-sm bg-white"
          >
            <option value="all">সব ল্যান্ডিং পেজ</option>
            {pages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.brandName}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setFilterPopupOpen(true)}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <CalendarClock className="w-3.5 h-3.5 text-sky-300" />
            <span>ফিল্টার করুন</span>
            <Filter className="w-3 h-3 opacity-80" />
          </button>

          {!isDefaultAdminFilter(filter) && (
            <button
              type="button"
              onClick={() =>
                triggerTransition({
                  durationMs: 150,
                  onSwitch: () => onFilterChange(createDefaultAdminFilter()),
                })
              }
              className="px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>ফিল্টার রিসেট</span>
            </button>
          )}
        </div>

        {(filter.mode !== 'all' ||
          filter.payment !== 'all' ||
          filter.status === 'active-only') && (
          <div className="text-xs font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <span>
              সক্রিয় ফিল্টার: <strong>{filterSummary.timeLabel}</strong>
              {filter.status === 'active-only' && ' · শুধু কার্যকর অর্ডার'}
              {filter.payment !== 'all' && ` · পেমেন্ট: ${filter.payment.toUpperCase()}`}
            </span>
            <button
              type="button"
              onClick={() => setFilterPopupOpen(true)}
              className="underline font-bold cursor-pointer"
            >
              পরিবর্তন করুন
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-100 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => {
              if (filter.status === 'all') return;
              triggerTransition({
                durationMs: 150,
                onSwitch: () => onFilterChange({ ...filter, status: 'all' }),
              });
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              filter.status === 'all'
                ? 'bg-white text-neutral-900 shadow-sm'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            সব ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => {
              if (filter.status === 'active-only') return;
              triggerTransition({
                durationMs: 150,
                onSwitch: () =>
                  onFilterChange({ ...filter, status: 'active-only' }),
              });
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              filter.status === 'active-only'
                ? 'bg-white text-emerald-800 shadow-sm'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            কার্যকর ({orders.filter((o) => o.status !== 'cancelled' && o.status !== 'returned').length})
          </button>
          {STATUS_OPTIONS.map((st) => {
            const count = orders.filter((o) => o.status === st.value).length;
            return (
              <button
                key={st.value}
                type="button"
                onClick={() => {
                  if (filter.status === st.value) return;
                  triggerTransition({
                    durationMs: 150,
                    onSwitch: () =>
                      onFilterChange({ ...filter, status: st.value }),
                  });
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  filter.status === st.value
                    ? 'bg-white text-neutral-900 shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {st.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-1.5">
            <p className="text-base font-semibold text-neutral-800">
              কোনো অর্ডার পাওয়া যায়নি
            </p>
            <p className="text-xs text-neutral-500">
              ফিল্টার পরিবর্তন করে দেখতে পারেন।
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600">
                  <th className="py-3 px-4">অর্ডার</th>
                  <th className="py-3 px-4">ক্রেতা</th>
                  <th className="py-3 px-4">পণ্য ও পরিমাণ</th>
                  <th className="py-3 px-4 text-right">মোট</th>
                  <th className="py-3 px-4">স্ট্যাটাস</th>
                  <th className="py-3 px-4">টেলিগ্রাম</th>
                  <th className="py-3 px-4 text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {filtered.map((order) => {
                  const statusMeta =
                    STATUS_OPTIONS.find((s) => s.value === order.status) ||
                    STATUS_OPTIONS[0];
                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-neutral-50/70 transition-colors"
                    >
                      <td className="py-3 px-4 align-top">
                        <div className="font-mono-tabular font-bold text-neutral-900">
                          {order.id}
                        </div>
                        <div className="text-xs text-neutral-500 tabular-nums">
                          {new Date(order.createdAt).toLocaleDateString('en-GB', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                        <div className="text-[11px] text-neutral-400">
                          {order.brandName}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top">
                        <div className="font-semibold text-neutral-900">
                          {order.customerName}
                        </div>
                        <div className="text-xs font-mono-tabular text-neutral-700">
                          {order.customerPhone}
                        </div>
                        <div className="text-xs text-neutral-500 max-w-[210px] truncate">
                          {order.streetAddress}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top">
                        <div className="font-medium text-neutral-900 max-w-[200px] truncate">
                          {order.variantName}
                        </div>
                        <div className="text-xs text-neutral-500 tabular-nums">
                          Qty: {order.quantity} ·{' '}
                          {order.paymentMethod === 'bkash' ? 'bKash' : 'COD'}
                        </div>
                        {Array.isArray(order.addonItems) &&
                          order.addonItems.length > 0 && (
                            <div className="mt-1 space-y-0.5">
                              {order.addonItems.map((addon) => (
                                <div
                                  key={addon.id}
                                  title={`${addon.title} (${addon.offerPrice.toLocaleString()}৳)`}
                                  className="text-[11px] font-semibold text-emerald-700 max-w-[215px] truncate tabular-nums"
                                >
                                  + {addon.title} ({addon.offerPrice.toLocaleString()}৳) × {addon.quantity}
                                </div>
                              ))}
                            </div>
                          )}
                      </td>

                      <td className="py-3 px-4 align-top text-right tabular-nums">
                        <div className="font-bold text-neutral-900">
                          {order.grandTotal.toLocaleString()}৳
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          Ship: {order.shippingFee}৳
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top">
                        <select
                          value={order.status}
                          onChange={(e) => {
                            const nextStatus = e.target.value as OrderStatus;
                            void handleStatusChange(order.id, nextStatus);
                          }}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${statusMeta.color}`}
                        >
                          {STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-3 px-4 align-top text-xs">
                        <div className="flex items-center gap-1.5">
                          {order.telegramStatus === 'sent' ? (
                            <span className="text-emerald-700 font-medium">পাঠানো</span>
                          ) : order.telegramStatus === 'failed' ? (
                            <span
                              title={order.telegramError || 'ব্যর্থ'}
                              className="text-red-600 font-medium underline decoration-dotted"
                            >
                              ব্যর্থ
                            </span>
                          ) : (
                            <span className="text-neutral-400">বন্ধ</span>
                          )}
                          <button
                            type="button"
                            disabled={resendingOrderId === order.id}
                            onClick={() => handleResendTelegram(order.id)}
                            title="Send / Resend full order receipt to Telegram"
                            className="p-1 rounded-md text-sky-700 hover:bg-sky-50 disabled:opacity-40 cursor-pointer"
                          >
                            {resendingOrderId === order.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        {order.telegramStatus === 'failed' && order.telegramError && (
                          <div className="text-[10px] text-red-500 max-w-[140px] truncate mt-0.5">
                            {order.telegramError}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top text-right">
                        <div className="inline-flex items-center gap-1">
                          {plugins.whatsappConfirm.enabled && (
                            <a
                              href={buildWhatsappConfirmHref(order)}
                              target="_blank"
                              rel="noreferrer"
                              title="Send WhatsApp confirmation"
                              className="p-2 rounded-lg text-emerald-700 hover:bg-emerald-50"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedOrder(order);
                              setNoteInput(order.adminNote || '');
                            }}
                            title="রিসিট দেখুন"
                            className="p-2 rounded-lg text-neutral-700 hover:bg-neutral-100 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {order.status !== 'cancelled' && order.status !== 'returned' && (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelOrder(order)}
                              title="অর্ডার ক্যানসেল / ডিক্লাইন করুন (হিসাব থেকে বাদ যাবে)"
                              className="px-2 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <Ban className="w-3 h-3" />
                              <span>ডিক্লাইন</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteOrder(order)}
                            title="ডিলিট বক্সে পাঠান"
                            className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

      {/* Order Receipt & Notes Modal */}
      {selectedOrder && (
        <div
          onClick={() => setSelectedOrder(null)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl border border-neutral-200"
          >
            <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
              <div>
                <h3 className="text-lg font-bold text-neutral-900 font-mono-tabular">
                  রিসিট #{selectedOrder.id}
                </h3>
                <p className="text-xs text-neutral-500">
                  {selectedOrder.brandName} ·{' '}
                  {new Date(selectedOrder.createdAt).toLocaleString('en-GB')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="p-2 rounded-lg hover:bg-neutral-100 text-neutral-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-neutral-500">ক্রেতা:</span>
                <span className="font-semibold">{selectedOrder.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">ফোন:</span>
                <span className="font-mono-tabular font-semibold">
                  {selectedOrder.customerPhone}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-neutral-500 shrink-0">ঠিকানা:</span>
                <span className="text-right">
                  {selectedOrder.streetAddress}, {selectedOrder.countryRegion}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">পণ্য:</span>
                <span className="font-semibold text-right">
                  {selectedOrder.variantName} × {selectedOrder.quantity}
                </span>
              </div>
              {Array.isArray(selectedOrder.addonItems) &&
                selectedOrder.addonItems.length > 0 && (
                  <div className="rounded-xl bg-emerald-50/75 border border-emerald-200 px-3 py-2 space-y-1">
                    <div className="text-[11px] font-bold text-emerald-800">
                      অ্যাড-অন / হাইলাইট অফার:
                    </div>
                    {selectedOrder.addonItems.map((addon) => (
                      <div
                        key={addon.id}
                        className="flex justify-between text-xs text-emerald-950 font-semibold tabular-nums gap-3"
                      >
                        <span className="truncate">
                          + {addon.title} × {addon.quantity}
                        </span>
                        <span className="shrink-0">
                          {(addon.offerPrice * addon.quantity).toLocaleString()}৳
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              <div className="flex justify-between tabular-nums">
                <span className="text-neutral-500">ডেলিভারি ({selectedOrder.shippingLabel}):</span>
                <span>{selectedOrder.shippingFee}৳</span>
              </div>
              <div className="flex justify-between tabular-nums font-bold text-base pt-2 border-t border-neutral-200">
                <span>সর্বমোট ({selectedOrder.paymentMethod.toUpperCase()}):</span>
                <span>{selectedOrder.grandTotal.toLocaleString()}৳</span>
              </div>
              {selectedOrder.bkashTrxId && (
                <div className="flex justify-between text-xs font-mono-tabular text-[#E2136E]">
                  <span>bKash TrxID:</span>
                  <span>{selectedOrder.bkashTrxId}</span>
                </div>
              )}
            </div>

            <div className="space-y-2 pt-2 border-t border-neutral-200 no-print">
              <label className="block text-xs font-semibold text-neutral-700">
                অ্যাডমিন নোট
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="কুরিয়ার আইডি বা কলের তথ্য..."
                  className="flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={savingNote}
                  onClick={handleSaveNote}
                  className="px-4 py-2 rounded-lg bg-neutral-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {savingNote && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{savingNote ? 'সেভ হচ্ছে...' : 'নোট সেভ'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 no-print">
              {selectedOrder.status !== 'cancelled' &&
                selectedOrder.status !== 'returned' && (
                  <button
                    type="button"
                    onClick={() => setConfirmCancelOrder(selectedOrder)}
                    className="mr-auto px-3.5 py-2 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>ডিক্লাইন</span>
                  </button>
                )}
              <button
                type="button"
                disabled={resendingOrderId === selectedOrder.id}
                onClick={() => handleResendTelegram(selectedOrder.id)}
                className="px-4 py-2 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {resendingOrderId === selectedOrder.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>
                  {resendingOrderId === selectedOrder.id
                    ? 'পাঠানো হচ্ছে...'
                    : 'টেলিগ্রাম'}
                </span>
              </button>
              <button
                type="button"
                disabled={downloadingVoucherId === selectedOrder.id}
                onClick={async () => {
                  const orderToDownload = selectedOrder;
                  const matchedPage = pages.find((p) => p.id === orderToDownload.pageId);
                  setDownloadingVoucherId(orderToDownload.id);
                  try {
                    await downloadOrderVoucherPdf(orderToDownload, matchedPage);
                  } finally {
                    setDownloadingVoucherId(null);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                {downloadingVoucherId === selectedOrder.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>
                  {downloadingVoucherId === selectedOrder.id
                    ? 'তৈরি হচ্ছে...'
                    : 'ভাউচার (PDF)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-lg border border-neutral-300 hover:bg-neutral-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>প্রিন্ট</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(confirmCancelOrder)}
        title="অর্ডারটি ডিক্লাইন করবেন?"
        itemLabel={
          confirmCancelOrder
            ? `#${confirmCancelOrder.id} · ${confirmCancelOrder.customerName} (${confirmCancelOrder.grandTotal.toLocaleString()}৳)`
            : undefined
        }
        description="অর্ডারটি বিক্রয় হিসাব থেকে বাদ যাবে এবং স্টক ফেরত আসবে।"
        confirmLabel="হ্যাঁ, ডিক্লাইন করুন"
        busy={cancellingOrder}
        onCancel={() => setConfirmCancelOrder(null)}
        onConfirm={handleConfirmCancelOrder}
      />

      <ConfirmActionModal
        open={Boolean(confirmDeleteOrder)}
        title="অর্ডারটি ডিলিট বক্সে পাঠাবেন?"
        itemLabel={
          confirmDeleteOrder
            ? `#${confirmDeleteOrder.id} · ${confirmDeleteOrder.customerName} (${confirmDeleteOrder.grandTotal.toLocaleString()}৳)`
            : undefined
        }
        description="অর্ডারটি ডিলিট বক্সে জমা থাকবে এবং চাইলে পরে ফিরিয়ে আনতে পারবেন।"
        busy={deletingOrder}
        onCancel={() => setConfirmDeleteOrder(null)}
        onConfirm={handleConfirmDelete}
      />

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

      <TransitionOverlay
        visible={
          transitionActive ||
          Boolean(updatingOrderId) ||
          cancellingOrder ||
          deletingOrder ||
          savingNote ||
          Boolean(resendingOrderId) ||
          Boolean(downloadingVoucherId)
        }
        accentColor={transitionAccent}
      />
    </div>
  );
};
