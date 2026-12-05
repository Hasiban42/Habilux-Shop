import type { LandingPage, Order, OrderStatus } from '../types';

export interface ConsolidatedCustomerOrder {
  key: string;
  customerName: string;
  customerPhone: string;
  streetAddress: string;
  countryRegion: string;
  orderIds: string[];
  orderCount: number;
  itemsSummary: string[];
  totalUnits: number;
  totalProductValue: number;
  totalShipping: number;
  totalDiscount: number;
  combinedGrandTotal: number;
  latestStatus: OrderStatus;
  latestCreatedAt: string;
  paymentMethods: string[];
}

export interface PickingSummaryItem {
  key: string;
  productLabel: string;
  brandName: string;
  kind: 'main' | 'addon';
  totalUnits: number;
  orderCount: number;
  estimatedRevenue: number;
}

export interface ConsolidationResult {
  mergedCustomers: ConsolidatedCustomerOrder[];
  pickingItems: PickingSummaryItem[];
  sourceOrderCount: number;
  uniqueCustomerCount: number;
  repeatCustomerCount: number;
  totalUnits: number;
  totalRevenue: number;
}

const ACTIVE_ORDER_STATUSES = new Set<OrderStatus>([
  'pending',
  'confirmed',
  'processing',
  'shipped',
]);

export function normalizeExportPhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.startsWith('8801') && digits.length === 13) {
    return digits.slice(2);
  }
  return digits || phone.trim();
}

export function consolidateOrders(
  orders: Order[],
  options?: {
    scope?: 'pending-confirmed' | 'active' | 'all';
    mergeSamePhone?: boolean;
    includeAddonItems?: boolean;
  }
): ConsolidationResult {
  const scope = options?.scope || 'active';
  const mergeSamePhone = options?.mergeSamePhone ?? true;
  const includeAddonItems = options?.includeAddonItems ?? true;

  const filtered =
    scope === 'pending-confirmed'
      ? orders.filter((o) => o.status === 'pending' || o.status === 'confirmed')
      : scope === 'active'
        ? orders.filter((o) => ACTIVE_ORDER_STATUSES.has(o.status))
        : orders.filter((o) => o.status !== 'cancelled' && o.status !== 'returned');

  const customerMap = new Map<string, ConsolidatedCustomerOrder>();
  const pickingMap = new Map<string, PickingSummaryItem>();

  let totalUnitsAll = 0;
  let totalRevenueAll = 0;

  for (const order of filtered) {
    const addonItems = Array.isArray(order.addonItems) ? order.addonItems : [];
    const addonUnits = includeAddonItems
      ? addonItems.reduce((s, a) => s + Math.max(1, Number(a.quantity) || 1), 0)
      : 0;
    const orderUnits = order.quantity + addonUnits;
    const addonValue = addonItems.reduce(
      (s, a) => s + (Number(a.offerPrice) || 0) * Math.max(1, Number(a.quantity) || 1),
      0
    );

    totalUnitsAll += orderUnits;
    totalRevenueAll += order.grandTotal;

    const itemLines = [`${order.variantName} ×${order.quantity}`];
    if (includeAddonItems) {
      for (const a of addonItems) {
        itemLines.push(`${a.title} ×${a.quantity} (Addon)`);
      }
    }

    const custKey = mergeSamePhone
      ? normalizeExportPhone(order.customerPhone)
      : order.id;

    const existingCust = customerMap.get(custKey);
    const payLabel =
      order.paymentMethod === 'bkash'
        ? `bKash${order.bkashTrxId ? ` (${order.bkashTrxId})` : ''}`
        : 'COD';

    if (!existingCust) {
      customerMap.set(custKey, {
        key: custKey,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        streetAddress: order.streetAddress,
        countryRegion: order.countryRegion,
        orderIds: [order.id],
        orderCount: 1,
        itemsSummary: itemLines,
        totalUnits: orderUnits,
        totalProductValue: order.unitOfferPrice * order.quantity + addonValue,
        totalShipping: order.shippingFee,
        totalDiscount: order.discountTotal,
        combinedGrandTotal: order.grandTotal,
        latestStatus: order.status,
        latestCreatedAt: order.createdAt,
        paymentMethods: [payLabel],
      });
    } else {
      existingCust.orderIds.push(order.id);
      existingCust.orderCount += 1;
      existingCust.itemsSummary.push(...itemLines);
      existingCust.totalUnits += orderUnits;
      existingCust.totalProductValue +=
        order.unitOfferPrice * order.quantity + addonValue;
      existingCust.totalShipping += order.shippingFee;
      existingCust.totalDiscount += order.discountTotal;
      existingCust.combinedGrandTotal += order.grandTotal;
      if (!existingCust.paymentMethods.includes(payLabel)) {
        existingCust.paymentMethods.push(payLabel);
      }
      if (
        new Date(order.createdAt).getTime() >
        new Date(existingCust.latestCreatedAt).getTime()
      ) {
        existingCust.latestCreatedAt = order.createdAt;
        existingCust.latestStatus = order.status;
        existingCust.streetAddress = order.streetAddress;
      }
    }

    // Picking summary aggregation
    const mainKey = `main::${order.pageId}::${order.variantName.trim().toLowerCase()}`;
    const existingMain = pickingMap.get(mainKey);
    if (!existingMain) {
      pickingMap.set(mainKey, {
        key: mainKey,
        productLabel: order.variantName,
        brandName: order.brandName,
        kind: 'main',
        totalUnits: order.quantity,
        orderCount: 1,
        estimatedRevenue: order.unitOfferPrice * order.quantity,
      });
    } else {
      existingMain.totalUnits += order.quantity;
      existingMain.orderCount += 1;
      existingMain.estimatedRevenue += order.unitOfferPrice * order.quantity;
    }

    if (includeAddonItems) {
      for (const a of addonItems) {
        const q = Math.max(1, Number(a.quantity) || 1);
        const addonKey = `addon::${a.title.trim().toLowerCase()}`;
        const existingAddon = pickingMap.get(addonKey);
        if (!existingAddon) {
          pickingMap.set(addonKey, {
            key: addonKey,
            productLabel: `${a.title} (অ্যাড-অন)`,
            brandName: order.brandName,
            kind: 'addon',
            totalUnits: q,
            orderCount: 1,
            estimatedRevenue: (Number(a.offerPrice) || 0) * q,
          });
        } else {
          existingAddon.totalUnits += q;
          existingAddon.orderCount += 1;
          existingAddon.estimatedRevenue += (Number(a.offerPrice) || 0) * q;
        }
      }
    }
  }

  const mergedCustomers = Array.from(customerMap.values()).sort(
    (a, b) =>
      b.orderCount - a.orderCount ||
      new Date(b.latestCreatedAt).getTime() - new Date(a.latestCreatedAt).getTime()
  );
  const pickingItems = Array.from(pickingMap.values()).sort(
    (a, b) => b.totalUnits - a.totalUnits
  );

  return {
    mergedCustomers,
    pickingItems,
    sourceOrderCount: filtered.length,
    uniqueCustomerCount: mergedCustomers.length,
    repeatCustomerCount: mergedCustomers.filter((c) => c.orderCount > 1).length,
    totalUnits: totalUnitsAll,
    totalRevenue: totalRevenueAll,
  };
}

export function formatOrderItemsCell(order: Order): string {
  const addons = Array.isArray(order.addonItems) ? order.addonItems : [];
  if (addons.length === 0) {
    return `${order.variantName} × ${order.quantity}`;
  }
  const addonStr = addons.map((a) => `${a.title} × ${a.quantity}`).join(', ');
  return `${order.variantName} × ${order.quantity} + ${addonStr}`;
}

export function downloadOrdersCsv(orders: Order[]): void {
  const headers = [
    'Order ID',
    'Date',
    'Store',
    'Customer',
    'Phone',
    'Address',
    'Variant & Addons',
    'Total Qty',
    'Coupon',
    'Discount',
    'Shipping Fee',
    'Grand Total',
    'Payment',
    'TrxID',
    'Status',
    'Admin Note',
  ];

  const rows = orders.map((o) => {
    const addons = Array.isArray(o.addonItems) ? o.addonItems : [];
    const totalQty =
      o.quantity +
      addons.reduce((s, a) => s + Math.max(1, Number(a.quantity) || 1), 0);
    return [
      o.id,
      new Date(o.createdAt).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }),
      o.brandName,
      o.customerName,
      o.customerPhone,
      `${o.streetAddress}, ${o.countryRegion}`,
      formatOrderItemsCell(o),
      String(totalQty),
      o.couponCode || '',
      String(o.discountTotal),
      String(o.shippingFee),
      String(o.grandTotal),
      o.paymentMethod === 'bkash' ? 'bKash' : 'COD',
      o.bkashTrxId || '',
      o.status,
      o.adminNote || '',
    ];
  });

  const csv = [headers, ...rows]
    .map((r) =>
      r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
    )
    .join('\n');

  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `orders-report-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeHtml(val: string): string {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const STATUS_STYLE_MAP: Record<
  OrderStatus,
  { bg: string; fg: string; label: string }
> = {
  pending: { bg: '#FEF3C7', fg: '#92400E', label: 'Pending' },
  confirmed: { bg: '#DBEAFE', fg: '#1E40AF', label: 'Confirmed' },
  processing: { bg: '#EDE9FE', fg: '#5B21B6', label: 'Processing' },
  shipped: { bg: '#E0F2FE', fg: '#0369A1', label: 'Shipped' },
  delivered: { bg: '#DCFCE7', fg: '#166534', label: 'Delivered' },
  cancelled: { bg: '#FEE2E2', fg: '#991B1B', label: 'Cancelled' },
  returned: { bg: '#F1F5F9', fg: '#475569', label: 'Returned' },
};

export function downloadOrdersExcelWorkbook(
  orders: Order[],
  _pages?: LandingPage[]
): void {
  const dateStr = new Date().toISOString().slice(0, 10);
  const totalRevenue = orders
    .filter((o) => o.status !== 'cancelled' && o.status !== 'returned')
    .reduce((sum, o) => sum + o.grandTotal, 0);
  const totalShipping = orders.reduce((sum, o) => sum + o.shippingFee, 0);
  const totalDiscount = orders.reduce((sum, o) => sum + o.discountTotal, 0);

  const consolidated = consolidateOrders(orders, {
    scope: 'active',
    mergeSamePhone: true,
    includeAddonItems: true,
  });

  const orderRowsHtml = orders
    .map((o, idx) => {
      const rowBg = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
      const st = STATUS_STYLE_MAP[o.status] || STATUS_STYLE_MAP.pending;
      const addons = Array.isArray(o.addonItems) ? o.addonItems : [];
      const qty =
        o.quantity +
        addons.reduce((s, a) => s + Math.max(1, Number(a.quantity) || 1), 0);
      return `<tr style="background-color:${rowBg};">
        <td style="border:1px solid #CBD5E1;padding:6px 8px;font-weight:bold;">${escapeHtml(o.id)}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;">${escapeHtml(new Date(o.createdAt).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }))}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;">${escapeHtml(o.brandName)}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;">${escapeHtml(o.customerName)}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;mso-number-format:'\\@';">${escapeHtml(o.customerPhone)}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;">${escapeHtml(`${o.streetAddress}, ${o.countryRegion}`)}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;">${escapeHtml(formatOrderItemsCell(o))}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;text-align:center;">${qty}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;text-align:right;mso-number-format:'#,##0';">${o.discountTotal}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;text-align:right;mso-number-format:'#,##0';">${o.shippingFee}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;text-align:right;font-weight:bold;mso-number-format:'#,##0';">${o.grandTotal}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;">${escapeHtml(o.paymentMethod === 'bkash' ? `bKash ${o.bkashTrxId || ''}`.trim() : 'COD')}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;background-color:${st.bg};color:${st.fg};font-weight:bold;text-align:center;">${st.label}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;">${escapeHtml(o.adminNote || '')}</td>
      </tr>`;
    })
    .join('');

  const pickingRowsHtml = consolidated.pickingItems
    .map(
      (item, idx) => `<tr style="background-color:${idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC'};">
        <td style="border:1px solid #CBD5E1;padding:6px 8px;font-weight:bold;">${escapeHtml(item.productLabel)}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;">${escapeHtml(item.brandName)}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;text-align:center;font-weight:bold;">${item.totalUnits}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;text-align:center;">${item.orderCount}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;text-align:right;mso-number-format:'#,##0';">${item.estimatedRevenue}</td>
      </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="UTF-8" />
<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Orders Report</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
</head>
<body style="font-family:Calibri,Arial,sans-serif;font-size:11pt;">
  <table cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
    <tr>
      <td colspan="14" style="background-color:#0F172A;color:#FFFFFF;font-size:15pt;font-weight:bold;padding:12px 10px;">
        Orders Management &amp; Courier Export Report — ${dateStr} (${orders.length} Orders)
      </td>
    </tr>
    <tr>
      <th style="background-color:#1E293B;color:#FFFFFF;border:1px solid #334155;padding:8px;">Order ID</th>
      <th style="background-color:#1E293B;color:#FFFFFF;border:1px solid #334155;padding:8px;">Date (BD)</th>
      <th style="background-color:#1E293B;color:#FFFFFF;border:1px solid #334155;padding:8px;">Store</th>
      <th style="background-color:#1E293B;color:#FFFFFF;border:1px solid #334155;padding:8px;">Customer Name</th>
      <th style="background-color:#1E293B;color:#FFFFFF;border:1px solid #334155;padding:8px;">Phone</th>
      <th style="background-color:#1E293B;color:#FFFFFF;border:1px solid #334155;padding:8px;">Delivery Address</th>
      <th style="background-color:#1E293B;color:#FFFFFF;border:1px solid #334155;padding:8px;">Product &amp; Addons</th>
      <th style="background-color:#1E293B;color:#FFFFFF;border:1px solid #334155;padding:8px;">Qty</th>
      <th style="background-color:#1E293B;color:#FFFFFF;border:1px solid #334155;padding:8px;">Discount (৳)</th>
      <th style="background-color:#1E293B;color:#FFFFFF;border:1px solid #334155;padding:8px;">Shipping (৳)</th>
      <th style="background-color:#1E293B;color:#FFFFFF;border:1px solid #334155;padding:8px;">Grand Total (৳)</th>
      <th style="background-color:#1E293B;color:#FFFFFF;border:1px solid #334155;padding:8px;">Payment</th>
      <th style="background-color:#1E293B;color:#FFFFFF;border:1px solid #334155;padding:8px;">Status</th>
      <th style="background-color:#1E293B;color:#FFFFFF;border:1px solid #334155;padding:8px;">Note</th>
    </tr>
    ${orderRowsHtml}
    <tr style="background-color:#E2E8F0;font-weight:bold;">
      <td colspan="8" style="border:1px solid #94A3B8;padding:8px;text-align:right;">Total Active Revenue / Discount / Shipping:</td>
      <td style="border:1px solid #94A3B8;padding:8px;text-align:right;mso-number-format:'#,##0';">${totalDiscount}</td>
      <td style="border:1px solid #94A3B8;padding:8px;text-align:right;mso-number-format:'#,##0';">${totalShipping}</td>
      <td style="border:1px solid #94A3B8;padding:8px;text-align:right;mso-number-format:'#,##0';">${totalRevenue}</td>
      <td colspan="3" style="border:1px solid #94A3B8;padding:8px;"></td>
    </tr>
  </table>
  <br />
  <table cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
    <tr>
      <td colspan="5" style="background-color:#065F46;color:#FFFFFF;font-size:13pt;font-weight:bold;padding:10px;">
        Active Warehouse Picking Summary (${consolidated.sourceOrderCount} Active Orders)
      </td>
    </tr>
    <tr>
      <th style="background-color:#047857;color:#FFFFFF;border:1px solid #065F46;padding:8px;">Product / Variant</th>
      <th style="background-color:#047857;color:#FFFFFF;border:1px solid #065F46;padding:8px;">Store</th>
      <th style="background-color:#047857;color:#FFFFFF;border:1px solid #065F46;padding:8px;">Total Units</th>
      <th style="background-color:#047857;color:#FFFFFF;border:1px solid #065F46;padding:8px;">Orders</th>
      <th style="background-color:#047857;color:#FFFFFF;border:1px solid #065F46;padding:8px;">Subtotal (৳)</th>
    </tr>
    ${pickingRowsHtml}
  </table>
</body>
</html>`;

  const blob = new Blob(['\uFEFF' + html], {
    type: 'application/vnd.ms-excel;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `orders-styled-report-${dateStr}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
