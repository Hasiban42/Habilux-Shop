import type { Order, OrderStatus } from '../types';
import { consolidateOrders, formatOrderItemsCell } from './orderExports';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export interface GoogleSheetsExportParams {
  accessToken: string;
  orders: Order[];
  spreadsheetId?: string;
  titlePrefix?: string;
  includeSummaryTab?: boolean;
  includeCourierTab?: boolean;
}

export interface GoogleSheetsExportResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  rowsExported: number;
  createdNew: boolean;
}

interface SpreadsheetMetadataResponse {
  spreadsheetId: string;
  spreadsheetUrl: string;
  sheets?: Array<{
    properties?: {
      sheetId?: number;
      title?: string;
    };
  }>;
}

function hexToRgb(hex: string): { red: number; green: number; blue: number } {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return { red: r, green: g, blue: b };
}

const STATUS_COLORS: Record<OrderStatus, { bg: string; fg: string }> = {
  pending: { bg: '#FEF3C7', fg: '#92400E' },
  confirmed: { bg: '#DBEAFE', fg: '#1E40AF' },
  processing: { bg: '#EDE9FE', fg: '#5B21B6' },
  shipped: { bg: '#E0F2FE', fg: '#0369A1' },
  delivered: { bg: '#DCFCE7', fg: '#166534' },
  cancelled: { bg: '#FEE2E2', fg: '#991B1B' },
  returned: { bg: '#F1F5F9', fg: '#475569' },
};

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = (await response.json().catch(() => ({}))) as {
    error?: { message?: string; status?: string };
  } & T;
  if (!response.ok || data.error) {
    throw new Error(
      data.error?.message || `Google Sheets API Error (HTTP ${response.status})`
    );
  }
  return data;
}

function escapeSheetTitleForA1(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

export async function exportOrdersToGoogleSheets(
  params: GoogleSheetsExportParams
): Promise<GoogleSheetsExportResult> {
  const {
    accessToken,
    orders,
    spreadsheetId: inputSpreadsheetId,
    titlePrefix = 'Orders Report',
    includeSummaryTab = true,
    includeCourierTab = true,
  } = params;

  const ORDERS_TAB = 'Orders';
  const SUMMARY_TAB = 'Order Summary';
  const COURIER_TAB = 'Courier Packing';

  const targetTitles = [ORDERS_TAB];
  if (includeSummaryTab) targetTitles.push(SUMMARY_TAB);
  if (includeCourierTab) targetTitles.push(COURIER_TAB);

  const trimmedId = (inputSpreadsheetId || '').trim();
  let spreadsheetId = trimmedId;
  let spreadsheetUrl = '';
  let createdNew = false;
  const sheetIdMap = new Map<string, number>();

  if (!spreadsheetId) {
    createdNew = true;
    const today = new Date().toISOString().slice(0, 10);
    const created = await sheetsFetch<SpreadsheetMetadataResponse>(
      SHEETS_API_BASE,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          properties: {
            title: `${titlePrefix} (${today})`,
            locale: 'en_US',
            timeZone: 'Asia/Dhaka',
          },
          sheets: targetTitles.map((title) => ({
            properties: {
              title,
              gridProperties: { frozenRowCount: title === ORDERS_TAB ? 2 : 2 },
            },
          })),
        }),
      }
    );
    spreadsheetId = created.spreadsheetId;
    spreadsheetUrl =
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
    for (const s of created.sheets || []) {
      if (s.properties?.title && typeof s.properties.sheetId === 'number') {
        sheetIdMap.set(s.properties.title, s.properties.sheetId);
      }
    }
  } else {
    // Always fetch spreadsheet metadata first instead of guessing sheet names
    const meta = await sheetsFetch<SpreadsheetMetadataResponse>(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,sheets.properties(sheetId,title)`,
      accessToken
    );
    spreadsheetUrl =
      meta.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
    for (const s of meta.sheets || []) {
      if (s.properties?.title && typeof s.properties.sheetId === 'number') {
        sheetIdMap.set(s.properties.title, s.properties.sheetId);
      }
    }

    const missingTitles = targetTitles.filter((t) => !sheetIdMap.has(t));
    if (missingTitles.length > 0) {
      const addRes = await sheetsFetch<{
        replies?: Array<{ addSheet?: { properties?: { sheetId?: number; title?: string } } }>;
      }>(
        `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({
            requests: missingTitles.map((title) => ({
              addSheet: {
                properties: {
                  title,
                  gridProperties: { frozenRowCount: 2 },
                },
              },
            })),
          }),
        }
      );
      for (const reply of addRes.replies || []) {
        const props = reply.addSheet?.properties;
        if (props?.title && typeof props.sheetId === 'number') {
          sheetIdMap.set(props.title, props.sheetId);
        }
      }
    }

    // Clear existing ranges on target tabs before rewriting
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          ranges: targetTitles.map((t) => `${escapeSheetTitleForA1(t)}!A1:Z2000`),
        }),
      }
    );
  }

  const nowDisplay = new Date().toLocaleString('en-GB', {
    timeZone: 'Asia/Dhaka',
  });

  // 1. Prepare Orders Tab Data
  const ordersHeaders = [
    'Order ID',
    'Date (BD)',
    'Store',
    'Customer',
    'Phone',
    'Delivery Address',
    'Product & Addons',
    'Qty',
    'Coupon',
    'Discount (৳)',
    'Shipping (৳)',
    'Grand Total (৳)',
    'Payment',
    'Status',
    'Admin Note',
  ];

  const orderDataRows = orders.map((o) => {
    const addons = Array.isArray(o.addonItems) ? o.addonItems : [];
    const totalQty =
      o.quantity +
      addons.reduce((s, a) => s + Math.max(1, Number(a.quantity) || 1), 0);
    return [
      o.id,
      new Date(o.createdAt).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }),
      o.brandName,
      o.customerName,
      `'${o.customerPhone}`,
      `${o.streetAddress}, ${o.countryRegion}`,
      formatOrderItemsCell(o),
      totalQty,
      o.couponCode || '-',
      o.discountTotal,
      o.shippingFee,
      o.grandTotal,
      o.paymentMethod === 'bkash'
        ? `bKash${o.bkashTrxId ? ` (${o.bkashTrxId})` : ''}`
        : 'COD',
      o.status.toUpperCase(),
      o.adminNote || '',
    ];
  });

  const lastOrderRowIdx = 2 + orderDataRows.length; // 1-indexed header at row 2
  const totalsRow =
    orderDataRows.length > 0
      ? [
          'TOTAL',
          `${orders.length} Orders`,
          '',
          '',
          '',
          '',
          '',
          `=SUM(H3:H${lastOrderRowIdx})`,
          '',
          `=SUM(J3:J${lastOrderRowIdx})`,
          `=SUM(K3:K${lastOrderRowIdx})`,
          `=SUM(L3:L${lastOrderRowIdx})`,
          '',
          '',
          '',
        ]
      : ['TOTAL', '0 Orders', '', '', '', '', '', 0, '', 0, 0, 0, '', '', ''];

  const ordersValues: Array<Array<string | number>> = [
    [
      `${titlePrefix} — Updated ${nowDisplay} (${orders.length} Orders)`,
      ...Array(ordersHeaders.length - 1).fill(''),
    ],
    ordersHeaders,
    ...orderDataRows,
    totalsRow,
  ];

  const consolidated = consolidateOrders(orders, {
    scope: 'active',
    mergeSamePhone: true,
    includeAddonItems: true,
  });

  const valueUpdates: Array<{
    range: string;
    values: Array<Array<string | number>>;
  }> = [
    {
      range: `${escapeSheetTitleForA1(ORDERS_TAB)}!A1`,
      values: ordersValues,
    },
  ];

  // 2. Prepare Summary Tab Data
  const statusEntries = (
    [
      'pending',
      'confirmed',
      'processing',
      'shipped',
      'delivered',
      'cancelled',
      'returned',
    ] as OrderStatus[]
  ).map((st) => {
    const matched = orders.filter((o) => o.status === st);
    return [
      st.toUpperCase(),
      matched.length,
      matched.reduce((s, o) => s + o.grandTotal, 0),
    ];
  });

  const summaryValues: Array<Array<string | number>> = [
    [`Order & Stock Picking Summary (${nowDisplay})`, '', '', '', ''],
    ['Status Breakdown', 'Orders Count', 'Total Value (৳)', '', ''],
    ...statusEntries,
    ['', '', '', '', ''],
    ['Product / Variant Picking', 'Store', 'Total Units', 'Orders', 'Est. Revenue (৳)'],
    ...consolidated.pickingItems.map((p) => [
      p.productLabel,
      p.brandName,
      p.totalUnits,
      p.orderCount,
      p.estimatedRevenue,
    ]),
  ];

  if (includeSummaryTab) {
    valueUpdates.push({
      range: `${escapeSheetTitleForA1(SUMMARY_TAB)}!A1`,
      values: summaryValues,
    });
  }

  // 3. Prepare Courier Packing Tab Data (Merged by Phone)
  const courierHeaders = [
    'Customer',
    'Phone',
    'Delivery Address',
    'Merged Order IDs',
    'Orders',
    'Total Qty',
    'Items to Pack',
    'Collectable COD / Total (৳)',
    'Payment',
    'Latest Status',
  ];
  const courierValues: Array<Array<string | number>> = [
    [
      `Courier & Consolidated Packing Sheet — ${consolidated.uniqueCustomerCount} Customers (${consolidated.repeatCustomerCount} Repeat Merged)`,
      ...Array(courierHeaders.length - 1).fill(''),
    ],
    courierHeaders,
    ...consolidated.mergedCustomers.map((c) => [
      c.customerName,
      `'${c.customerPhone}`,
      `${c.streetAddress}, ${c.countryRegion}`,
      c.orderIds.join(', '),
      c.orderCount,
      c.totalUnits,
      c.itemsSummary.join(' | '),
      c.combinedGrandTotal,
      c.paymentMethods.join(', '),
      c.latestStatus.toUpperCase(),
    ]),
  ];

  if (includeCourierTab) {
    valueUpdates.push({
      range: `${escapeSheetTitleForA1(COURIER_TAB)}!A1`,
      values: courierValues,
    });
  }

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: valueUpdates,
      }),
    }
  );

  // 4. Apply Professional Styling via spreadsheets.batchUpdate
  const formatRequests: Array<Record<string, unknown>> = [];
  const ordersSheetId = sheetIdMap.get(ORDERS_TAB);

  if (typeof ordersSheetId === 'number') {
    const colCount = ordersHeaders.length;
    const totalRowIndex0 = 2 + orderDataRows.length; // 0-indexed totals row

    // Reset merges & set frozen rows + title banner merge
    formatRequests.push({
      unmergeCells: {
        range: { sheetId: ordersSheetId, startRowIndex: 0, endRowIndex: 2, startColumnIndex: 0, endColumnIndex: colCount },
      },
    });
    formatRequests.push({
      mergeCells: {
        range: { sheetId: ordersSheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: colCount },
        mergeType: 'MERGE_ALL',
      },
    });
    formatRequests.push({
      updateSheetProperties: {
        properties: { sheetId: ordersSheetId, gridProperties: { frozenRowCount: 2 } },
        fields: 'gridProperties.frozenRowCount',
      },
    });
    // Title row style
    formatRequests.push({
      repeatCell: {
        range: { sheetId: ordersSheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: colCount },
        cell: {
          userEnteredFormat: {
            backgroundColor: hexToRgb('#0F172A'),
            textFormat: { foregroundColor: hexToRgb('#FFFFFF'), bold: true, fontSize: 13 },
            verticalAlignment: 'MIDDLE',
            padding: { top: 8, bottom: 8, left: 10, right: 10 },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment,padding)',
      },
    });
    // Header row style
    formatRequests.push({
      repeatCell: {
        range: { sheetId: ordersSheetId, startRowIndex: 1, endRowIndex: 2, startColumnIndex: 0, endColumnIndex: colCount },
        cell: {
          userEnteredFormat: {
            backgroundColor: hexToRgb('#1E293B'),
            textFormat: { foregroundColor: hexToRgb('#FFFFFF'), bold: true, fontSize: 10 },
            horizontalAlignment: 'LEFT',
            verticalAlignment: 'MIDDLE',
            wrapStrategy: 'WRAP',
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment,wrapStrategy)',
      },
    });
    // Body alternating zebra styling
    for (let idx = 0; idx < orderDataRows.length; idx++) {
      const row0 = 2 + idx;
      const bg = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
      formatRequests.push({
        repeatCell: {
          range: { sheetId: ordersSheetId, startRowIndex: row0, endRowIndex: row0 + 1, startColumnIndex: 0, endColumnIndex: colCount },
          cell: {
            userEnteredFormat: {
              backgroundColor: hexToRgb(bg),
              textFormat: { foregroundColor: hexToRgb('#0F172A'), fontSize: 10 },
              verticalAlignment: 'MIDDLE',
              wrapStrategy: 'WRAP',
            },
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment,wrapStrategy)',
        },
      });
      // Color-code Status cell (column index 13)
      const stKey = orders[idx].status;
      const stColor = STATUS_COLORS[stKey] || STATUS_COLORS.pending;
      formatRequests.push({
        repeatCell: {
          range: { sheetId: ordersSheetId, startRowIndex: row0, endRowIndex: row0 + 1, startColumnIndex: 13, endColumnIndex: 14 },
          cell: {
            userEnteredFormat: {
              backgroundColor: hexToRgb(stColor.bg),
              textFormat: { foregroundColor: hexToRgb(stColor.fg), bold: true, fontSize: 9 },
              horizontalAlignment: 'CENTER',
            },
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment)',
        },
      });
    }

    // Currency number formatting for Discount, Shipping, Grand Total (cols J, K, L = indices 9..12)
    formatRequests.push({
      repeatCell: {
        range: { sheetId: ordersSheetId, startRowIndex: 2, endRowIndex: totalRowIndex0 + 1, startColumnIndex: 9, endColumnIndex: 12 },
        cell: {
          userEnteredFormat: {
            numberFormat: { type: 'NUMBER', pattern: '#,##0"৳"' },
            horizontalAlignment: 'RIGHT',
          },
        },
        fields: 'userEnteredFormat(numberFormat,horizontalAlignment)',
      },
    });

    // Totals row styling
    formatRequests.push({
      repeatCell: {
        range: { sheetId: ordersSheetId, startRowIndex: totalRowIndex0, endRowIndex: totalRowIndex0 + 1, startColumnIndex: 0, endColumnIndex: colCount },
        cell: {
          userEnteredFormat: {
            backgroundColor: hexToRgb('#E2E8F0'),
            textFormat: { foregroundColor: hexToRgb('#0F172A'), bold: true, fontSize: 10 },
            verticalAlignment: 'MIDDLE',
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment)',
      },
    });

    // Auto-filter on header + data rows
    formatRequests.push({
      setBasicFilter: {
        filter: {
          range: {
            sheetId: ordersSheetId,
            startRowIndex: 1,
            endRowIndex: totalRowIndex0,
            startColumnIndex: 0,
            endColumnIndex: colCount,
          },
        },
      },
    });

    // Clean column widths
    const colWidths = [95, 145, 130, 140, 120, 230, 220, 60, 85, 95, 95, 115, 120, 105, 160];
    colWidths.forEach((px, idx) => {
      formatRequests.push({
        updateDimensionProperties: {
          range: { sheetId: ordersSheetId, dimension: 'COLUMNS', startIndex: idx, endIndex: idx + 1 },
          properties: { pixelSize: px },
          fields: 'pixelSize',
        },
      });
    });
  }

  const summarySheetId = sheetIdMap.get(SUMMARY_TAB);
  if (includeSummaryTab && typeof summarySheetId === 'number') {
    formatRequests.push({
      repeatCell: {
        range: { sheetId: summarySheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 5 },
        cell: {
          userEnteredFormat: {
            backgroundColor: hexToRgb('#065F46'),
            textFormat: { foregroundColor: hexToRgb('#FFFFFF'), bold: true, fontSize: 12 },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)',
      },
    });
    formatRequests.push({
      repeatCell: {
        range: { sheetId: summarySheetId, startRowIndex: 1, endRowIndex: 2, startColumnIndex: 0, endColumnIndex: 5 },
        cell: {
          userEnteredFormat: {
            backgroundColor: hexToRgb('#047857'),
            textFormat: { foregroundColor: hexToRgb('#FFFFFF'), bold: true },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)',
      },
    });
    const pickingHeaderRow = 2 + statusEntries.length + 1;
    formatRequests.push({
      repeatCell: {
        range: { sheetId: summarySheetId, startRowIndex: pickingHeaderRow, endRowIndex: pickingHeaderRow + 1, startColumnIndex: 0, endColumnIndex: 5 },
        cell: {
          userEnteredFormat: {
            backgroundColor: hexToRgb('#1E293B'),
            textFormat: { foregroundColor: hexToRgb('#FFFFFF'), bold: true },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)',
      },
    });
    [220, 150, 110, 100, 130].forEach((px, idx) => {
      formatRequests.push({
        updateDimensionProperties: {
          range: { sheetId: summarySheetId, dimension: 'COLUMNS', startIndex: idx, endIndex: idx + 1 },
          properties: { pixelSize: px },
          fields: 'pixelSize',
        },
      });
    });
  }

  const courierSheetId = sheetIdMap.get(COURIER_TAB);
  if (includeCourierTab && typeof courierSheetId === 'number') {
    formatRequests.push({
      repeatCell: {
        range: { sheetId: courierSheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: courierHeaders.length },
        cell: {
          userEnteredFormat: {
            backgroundColor: hexToRgb('#312E81'),
            textFormat: { foregroundColor: hexToRgb('#FFFFFF'), bold: true, fontSize: 12 },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)',
      },
    });
    formatRequests.push({
      repeatCell: {
        range: { sheetId: courierSheetId, startRowIndex: 1, endRowIndex: 2, startColumnIndex: 0, endColumnIndex: courierHeaders.length },
        cell: {
          userEnteredFormat: {
            backgroundColor: hexToRgb('#4338CA'),
            textFormat: { foregroundColor: hexToRgb('#FFFFFF'), bold: true },
            wrapStrategy: 'WRAP',
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat,wrapStrategy)',
      },
    });
    [140, 120, 230, 160, 75, 80, 260, 135, 115, 105].forEach((px, idx) => {
      formatRequests.push({
        updateDimensionProperties: {
          range: { sheetId: courierSheetId, dimension: 'COLUMNS', startIndex: idx, endIndex: idx + 1 },
          properties: { pixelSize: px },
          fields: 'pixelSize',
        },
      });
    });
  }

  if (formatRequests.length > 0) {
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests: formatRequests }),
      }
    );
  }

  return {
    spreadsheetId,
    spreadsheetUrl,
    rowsExported: orders.length,
    createdNew,
  };
}
