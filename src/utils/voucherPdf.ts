import { jsPDF } from 'jspdf';
import type { LandingPage, Order } from '../types';

const CANVAS_W = 1240;
const CANVAS_H = 1754;
const FONT_STACK =
  '"Noto Sans Bengali", "Plus Jakarta Sans", "Hind Siliguri", system-ui, sans-serif';
const MONO_STACK =
  '"JetBrains Mono", "Noto Sans Bengali", monospace';

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return `rgba(234, 88, 12, ${alpha})`;
  }
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else if (!current) {
      // Break overly long single word safely
      let slice = '';
      for (const ch of word) {
        if (ctx.measureText(slice + ch).width > maxWidth && slice) {
          lines.push(slice);
          slice = ch;
        } else {
          slice += ch;
        }
      }
      current = slice;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] =
      last.length > 3 ? `${last.slice(0, last.length - 1)}…` : last;
  }
  return lines;
}

function loadSafeImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const done = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(result);
    };

    const timer = window.setTimeout(() => done(null), 1500);
    if (/^https?:\/\//i.test(src) && !src.startsWith(window.location.origin)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = src;
  });
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return iso;
  }
}

function formatStatusLabel(status: Order['status']): string {
  const map: Record<Order['status'], string> = {
    pending: 'ORDER RECEIVED (PENDING)',
    confirmed: 'CONFIRMED',
    processing: 'PROCESSING',
    shipped: 'SHIPPED / ON THE WAY',
    delivered: 'DELIVERED',
    cancelled: 'CANCELLED',
    returned: 'RETURNED',
  };
  return map[status] || status.toUpperCase();
}

async function renderVoucherCanvas(
  order: Order,
  page: Partial<LandingPage> | null | undefined,
  productImg: HTMLImageElement | null,
  addonImgs: (HTMLImageElement | null)[] = []
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas context');
  }

  const accent = page?.accentColor || '#EA580C';
  const shopName = (page?.brandName || order.brandName || 'Habilux Shop').trim();
  const shopAddress = (page?.shopAddress || 'ঢাকা, বাংলাদেশ').trim();
  const shopPhone = (page?.brandPhone || '').trim();
  const shopWhatsapp = (page?.whatsappNumber || shopPhone).trim();
  const currency = page?.currencySymbol || '৳';
  const marginX = 72;
  const contentW = CANVAS_W - marginX * 2;

  // Clean White Paper Background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Subtle decorative corner glow (top right)
  const grad = ctx.createRadialGradient(CANVAS_W - 80, 70, 20, CANVAS_W - 80, 70, 420);
  grad.addColorStop(0, hexToRgba(accent, 0.08));
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_W, 500);

  // Top Brand Accent Bar
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, CANVAS_W, 14);

  // Header Card Container
  const headerY = 48;
  const headerH = 228;
  drawRoundedRect(ctx, marginX, headerY, contentW, headerH, 20);
  ctx.fillStyle = hexToRgba(accent, 0.055);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = hexToRgba(accent, 0.25);
  ctx.stroke();

  // Shop Monogram Badge (Left inside header)
  const badgeX = marginX + 28;
  const badgeY = headerY + 32;
  drawRoundedRect(ctx, badgeX, badgeY, 68, 68, 16);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 34px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(shopName.slice(0, 1).toUpperCase(), badgeX + 34, badgeY + 36);

  // Shop Name, Address & Contacts
  const shopTextX = badgeX + 86;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#111827';
  ctx.font = `800 38px ${FONT_STACK}`;
  const shopTitleLines = wrapTextLines(ctx, shopName, 540, 1);
  ctx.fillText(shopTitleLines[0] || shopName, shopTextX, headerY + 30);

  ctx.fillStyle = '#374151';
  ctx.font = `600 20px ${FONT_STACK}`;
  const addrLines = wrapTextLines(ctx, `ঠিকানা: ${shopAddress}`, 560, 2);
  let infoY = headerY + 84;
  for (const line of addrLines) {
    ctx.fillText(line, shopTextX, infoY);
    infoY += 28;
  }

  const contactParts: string[] = [];
  if (shopPhone) contactParts.push(`হেল্পলাইন: ${shopPhone}`);
  if (shopWhatsapp && shopWhatsapp !== shopPhone) {
    contactParts.push(`WhatsApp: ${shopWhatsapp}`);
  } else if (shopWhatsapp) {
    contactParts.push(`WhatsApp: ${shopWhatsapp}`);
  }
  if (contactParts.length > 0) {
    ctx.fillStyle = '#4B5563';
    ctx.font = `600 19px ${FONT_STACK}`;
    ctx.fillText(contactParts.join('   •   '), shopTextX, infoY + 4);
  }
  ctx.fillStyle = '#6B7280';
  ctx.font = `500 17px ${MONO_STACK}`;
  ctx.fillText(`Store Page: /p/${order.pageSlug}`, shopTextX, infoY + 34);

  // Right Side Header: VOUCHER Stamp & Order ID
  const rightX = marginX + contentW - 28;
  ctx.textAlign = 'right';
  const pillW = 280;
  const pillH = 38;
  drawRoundedRect(ctx, rightX - pillW, headerY + 28, pillW, pillH, 10);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 17px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ORDER VOUCHER / ক্যাশ মেমো', rightX - pillW / 2, headerY + 48);

  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#111827';
  ctx.font = `800 34px ${MONO_STACK}`;
  ctx.fillText(`#${order.id}`, rightX, headerY + 84);

  ctx.fillStyle = '#4B5563';
  ctx.font = `500 18px ${FONT_STACK}`;
  ctx.fillText(`তারিখ: ${formatDateTime(order.createdAt)}`, rightX, headerY + 132);

  // Status Pill
  const statusStr = formatStatusLabel(order.status);
  ctx.font = `700 15px ${FONT_STACK}`;
  const statusW = Math.min(340, ctx.measureText(statusStr).width + 32);
  drawRoundedRect(ctx, rightX - statusW, headerY + 168, statusW, 34, 8);
  ctx.fillStyle = '#ECFDF5';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#A7F3D0';
  ctx.stroke();
  ctx.fillStyle = '#047857';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(statusStr, rightX - statusW / 2, headerY + 186);

  // Customer & Delivery Info Cards (2 columns)
  const cardsY = 304;
  const cardsH = 258;
  const gap = 24;
  const colW = (contentW - gap) / 2;

  // Left Card: Customer Information
  drawRoundedRect(ctx, marginX, cardsY, colW, cardsH, 16);
  ctx.fillStyle = '#F9FAFB';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#E5E7EB';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = accent;
  ctx.font = `700 18px ${FONT_STACK}`;
  ctx.fillText('ক্রেতার তথ্য (CUSTOMER DETAILS)', marginX + 24, cardsY + 22);

  ctx.strokeStyle = '#E5E7EB';
  ctx.beginPath();
  ctx.moveTo(marginX + 24, cardsY + 54);
  ctx.lineTo(marginX + colW - 24, cardsY + 54);
  ctx.stroke();

  ctx.fillStyle = '#111827';
  ctx.font = `700 24px ${FONT_STACK}`;
  const custNameLines = wrapTextLines(ctx, order.customerName, colW - 48, 1);
  ctx.fillText(custNameLines[0] || order.customerName, marginX + 24, cardsY + 70);

  ctx.fillStyle = '#374151';
  ctx.font = `600 20px ${MONO_STACK}`;
  ctx.fillText(`মোবাইল: ${order.customerPhone}`, marginX + 24, cardsY + 108);

  ctx.fillStyle = '#4B5563';
  ctx.font = `500 19px ${FONT_STACK}`;
  const fullAddr = [order.streetAddress, order.countryRegion]
    .filter(Boolean)
    .join(', ');
  const custAddrLines = wrapTextLines(ctx, `ঠিকানা: ${fullAddr}`, colW - 48, 3);
  let addrLineY = cardsY + 144;
  for (const line of custAddrLines) {
    ctx.fillText(line, marginX + 24, addrLineY);
    addrLineY += 28;
  }

  // Right Card: Order & Shipping Information
  const rightCardX = marginX + colW + gap;
  drawRoundedRect(ctx, rightCardX, cardsY, colW, cardsH, 16);
  ctx.fillStyle = '#F9FAFB';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#E5E7EB';
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.font = `700 18px ${FONT_STACK}`;
  ctx.fillText('পেমেন্ট ও ডেলিভারি (PAYMENT & SHIPPING)', rightCardX + 24, cardsY + 22);

  ctx.strokeStyle = '#E5E7EB';
  ctx.beginPath();
  ctx.moveTo(rightCardX + 24, cardsY + 54);
  ctx.lineTo(rightCardX + colW - 24, cardsY + 54);
  ctx.stroke();

  const paymentLabel =
    order.paymentMethod === 'bkash' ? 'bKash Payment' : 'Cash on Delivery (COD)';
  const metaRows: { label: string; value: string }[] = [
    { label: 'পেমেন্ট মাধ্যম:', value: paymentLabel },
    ...(order.bkashTrxId
      ? [{ label: 'bKash TrxID:', value: order.bkashTrxId }]
      : []),
    {
      label: 'ডেলিভারি এলাকা:',
      value: order.shippingLabel.replace(/:\s*$/, ''),
    },
    { label: 'শপ / ভেন্ডর:', value: shopName },
  ];

  let metaY = cardsY + 72;
  for (const row of metaRows) {
    ctx.fillStyle = '#6B7280';
    ctx.font = `600 18px ${FONT_STACK}`;
    ctx.fillText(row.label, rightCardX + 24, metaY);

    ctx.fillStyle = '#111827';
    ctx.font = `700 19px ${FONT_STACK}`;
    const valLines = wrapTextLines(ctx, row.value, colW - 210, 1);
    ctx.textAlign = 'right';
    ctx.fillText(valLines[0] || row.value, rightCardX + colW - 24, metaY);
    ctx.textAlign = 'left';
    metaY += 40;
  }

  // Itemized Product Table
  const tableY = 594;
  const tableHeaderH = 60;
  drawRoundedRect(ctx, marginX, tableY, contentW, tableHeaderH, 12);
  ctx.fillStyle = '#111827';
  ctx.fill();
  // Square off bottom corners of header
  ctx.fillRect(marginX, tableY + tableHeaderH - 12, contentW, 12);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 18px ${FONT_STACK}`;
  ctx.textBaseline = 'middle';

  ctx.textAlign = 'left';
  ctx.fillText('ক্রমিক', marginX + 24, tableY + tableHeaderH / 2);
  ctx.fillText('পণ্যের বিবরণ (PRODUCT NAME)', marginX + 108, tableY + tableHeaderH / 2);

  ctx.textAlign = 'right';
  ctx.fillText('একক মূল্য', marginX + 720, tableY + tableHeaderH / 2);
  ctx.textAlign = 'center';
  ctx.fillText('পরিমাণ', marginX + 865, tableY + tableHeaderH / 2);
  ctx.textAlign = 'right';
  ctx.fillText('মোট মূল্য', marginX + contentW - 24, tableY + tableHeaderH / 2);

  // Table Rows (Main Product + Any Highlight Offer Add-ons)
  const addons = Array.isArray(order.addonItems) ? order.addonItems : [];
  const rowY = tableY + tableHeaderH;
  const noteY = 1365;
  const summaryRowsCount = (order.discountTotal > 0 ? 4 : 2);
  const lineStep = addons.length >= 2 ? 36 : 42;
  const totalCardH = addons.length >= 2 ? 74 : 82;
  const summarySectionH = summaryRowsCount * lineStep + 12 + totalCardH + 38;
  const summaryGap = addons.length > 0 ? 28 : 40;
  const maxTableBodyH = noteY - 22 - summarySectionH - summaryGap - rowY;

  let mainRowH = addons.length === 0 ? 178 : addons.length === 1 ? 142 : 118;
  let addonRowH = addons.length === 0 ? 0 : addons.length === 1 ? 116 : 92;
  if (addons.length > 0 && mainRowH + addons.length * addonRowH > maxTableBodyH) {
    const ratio = maxTableBodyH / (mainRowH + addons.length * addonRowH);
    mainRowH = Math.max(88, Math.floor(mainRowH * ratio));
    addonRowH = Math.max(68, Math.floor((maxTableBodyH - mainRowH) / addons.length));
  }

  const drawItemRow = (opts: {
    sl: string;
    y: number;
    h: number;
    title: string;
    subtitle: string;
    img: HTMLImageElement | null;
    offerPrice: number;
    regularPrice: number;
    qty: number;
    isAddon?: boolean;
  }) => {
    ctx.fillStyle = opts.isAddon ? '#F0FDF4' : '#FFFFFF';
    ctx.fillRect(marginX, opts.y, contentW, opts.h);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#E5E7EB';
    ctx.strokeRect(marginX, opts.y, contentW, opts.h);

    const padY = Math.max(12, Math.round((opts.h - 70) * 0.28));
    const thumbSize = Math.min(98, Math.max(52, opts.h - padY * 2));
    const thumbX = marginX + 108;
    const thumbY = opts.y + Math.round((opts.h - thumbSize) / 2);

    // SL number
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = opts.isAddon ? '#047857' : '#6B7280';
    ctx.font = `700 ${opts.h < 95 ? 19 : 22}px ${MONO_STACK}`;
    ctx.fillText(opts.sl, marginX + 26, opts.y + Math.max(20, Math.round(opts.h * 0.24)));

    // Thumbnail
    drawRoundedRect(ctx, thumbX, thumbY, thumbSize, thumbSize, 12);
    ctx.fillStyle = '#F9FAFB';
    ctx.fill();
    ctx.strokeStyle = opts.isAddon ? '#A7F3D0' : '#E5E7EB';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    let drewImage = false;
    if (opts.img && opts.img.naturalWidth > 0) {
      ctx.save();
      drawRoundedRect(ctx, thumbX + 4, thumbY + 4, thumbSize - 8, thumbSize - 8, 9);
      ctx.clip();
      const scale = Math.min(
        (thumbSize - 8) / opts.img.naturalWidth,
        (thumbSize - 8) / opts.img.naturalHeight
      );
      const drawW = opts.img.naturalWidth * scale;
      const drawH = opts.img.naturalHeight * scale;
      ctx.drawImage(
        opts.img,
        thumbX + (thumbSize - drawW) / 2,
        thumbY + (thumbSize - drawH) / 2,
        drawW,
        drawH
      );
      ctx.restore();
      drewImage = true;
    }
    if (!drewImage) {
      ctx.fillStyle = opts.isAddon ? '#059669' : accent;
      ctx.font = `800 ${Math.round(thumbSize * 0.34)}px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        (opts.title.trim().slice(0, 1) || 'P').toUpperCase(),
        thumbX + thumbSize / 2,
        thumbY + thumbSize / 2
      );
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
    }

    // Product Title & Subtitle
    const prodTextX = thumbX + thumbSize + 22;
    const titleFontSize = opts.h < 95 ? 19 : opts.isAddon ? 21 : 24;
    ctx.fillStyle = '#111827';
    ctx.font = `700 ${titleFontSize}px ${FONT_STACK}`;
    const maxTitleLines = opts.h < 105 ? 2 : 3;
    const prodLines = wrapTextLines(ctx, opts.title, 340, maxTitleLines);
    const titleLineH = titleFontSize + 7;
    let prodLineY = opts.y + Math.max(14, Math.round((opts.h - (prodLines.length * titleLineH + 24)) / 2));
    for (const line of prodLines) {
      ctx.fillText(line, prodTextX, prodLineY);
      prodLineY += titleLineH;
    }
    ctx.fillStyle = opts.isAddon ? '#047857' : '#6B7280';
    ctx.font = `${opts.isAddon ? '700' : '500'} ${opts.h < 95 ? 14 : 16}px ${FONT_STACK}`;
    ctx.fillText(opts.subtitle, prodTextX, prodLineY + 2);

    // Unit Price Column
    const priceTopY = opts.y + Math.max(18, Math.round(opts.h * 0.25));
    ctx.textAlign = 'right';
    ctx.fillStyle = '#111827';
    ctx.font = `700 ${opts.h < 95 ? 19 : 22}px ${MONO_STACK}`;
    ctx.fillText(
      `${opts.offerPrice.toLocaleString()} ${currency}`,
      marginX + 720,
      priceTopY
    );
    if (opts.regularPrice > opts.offerPrice) {
      const regText = `${opts.regularPrice.toLocaleString()} ${currency}`;
      ctx.fillStyle = '#9CA3AF';
      ctx.font = `500 ${opts.h < 95 ? 14 : 16}px ${MONO_STACK}`;
      const regY = priceTopY + (opts.h < 95 ? 25 : 31);
      ctx.fillText(regText, marginX + 720, regY);
      const regW = ctx.measureText(regText).width;
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(marginX + 720 - regW - 2, regY + 9);
      ctx.lineTo(marginX + 720 + 2, regY + 9);
      ctx.stroke();
    }

    // Quantity Column
    ctx.textAlign = 'center';
    ctx.fillStyle = '#111827';
    ctx.font = `800 ${opts.h < 95 ? 20 : 24}px ${FONT_STACK}`;
    ctx.fillText(`${opts.qty} টি`, marginX + 865, priceTopY);

    // Amount Column
    const lineOfferTotal = opts.offerPrice * opts.qty;
    ctx.textAlign = 'right';
    ctx.fillStyle = opts.isAddon ? '#047857' : '#111827';
    ctx.font = `800 ${opts.h < 95 ? 20 : 24}px ${MONO_STACK}`;
    ctx.fillText(
      `${lineOfferTotal.toLocaleString()} ${currency}`,
      marginX + contentW - 24,
      priceTopY
    );
  };

  drawItemRow({
    sl: '01',
    y: rowY,
    h: mainRowH,
    title: order.variantName,
    subtitle: `ভেন্ডর: ${shopName}`,
    img: productImg,
    offerPrice: order.unitOfferPrice,
    regularPrice: order.unitRegularPrice,
    qty: order.quantity,
  });

  let currentRowY = rowY + mainRowH;
  addons.forEach((addon, idx) => {
    drawItemRow({
      sl: String(idx + 2).padStart(2, '0'),
      y: currentRowY,
      h: addonRowH,
      title: addon.title,
      subtitle: 'স্পেশাল হাইলাইট অফার অ্যাড-অন',
      img: addonImgs[idx] || null,
      offerPrice: addon.offerPrice,
      regularPrice: addon.regularPrice,
      qty: Math.max(1, Number(addon.quantity) || 1),
      isAddon: true,
    });
    currentRowY += addonRowH;
  });

  const addonOfferSubtotal = addons.reduce(
    (sum, item) =>
      sum +
      Math.max(0, Math.round(Number(item.offerPrice) || 0)) *
        Math.max(1, Math.round(Number(item.quantity) || 1)),
    0
  );
  const addonRegularSubtotal = addons.reduce(
    (sum, item) =>
      sum +
      Math.max(0, Math.round(Number(item.regularPrice) || 0)) *
        Math.max(1, Math.round(Number(item.quantity) || 1)),
    0
  );
  const regularTotal = order.unitRegularPrice * order.quantity + addonRegularSubtotal;
  const offerSubtotal = order.unitOfferPrice * order.quantity + addonOfferSubtotal;

  // Totals Summary Box (Right Half) + Verification Seal (Left Half)
  const summaryTopY = currentRowY + summaryGap;
  const summaryBoxW = 510;
  const summaryX = marginX + contentW - summaryBoxW;
  let lineY = summaryTopY;

  const drawSummaryRow = (
    label: string,
    value: string,
    color = '#374151',
    valColor = '#111827'
  ) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = color;
    ctx.font = `600 20px ${FONT_STACK}`;
    ctx.fillText(label, summaryX + 8, lineY);

    ctx.textAlign = 'right';
    ctx.fillStyle = valColor;
    ctx.font = `700 21px ${MONO_STACK}`;
    ctx.fillText(value, summaryX + summaryBoxW - 8, lineY);
    lineY += lineStep;
  };

  if (order.discountTotal > 0) {
    drawSummaryRow(
      'রেগুলার মূল্য (Regular Total)',
      `${regularTotal.toLocaleString()} ${currency}`,
      '#6B7280',
      '#6B7280'
    );
    drawSummaryRow(
      'অফার ডিসকাউন্ট (Discount)',
      `- ${order.discountTotal.toLocaleString()} ${currency}`,
      '#059669',
      '#059669'
    );
  }

  drawSummaryRow(
    'পণ্যের অফার মূল্য (Subtotal)',
    `${offerSubtotal.toLocaleString()} ${currency}`
  );
  drawSummaryRow(
    `ডেলিভারি চার্জ (${order.shippingLabel.replace(/:\s*$/, '')})`,
    order.shippingFee > 0
      ? `${order.shippingFee.toLocaleString()} ${currency}`
      : 'ফ্রি (Free)'
  );

  // Grand Total Highlight Card
  const totalCardY = lineY + 12;
  drawRoundedRect(ctx, summaryX, totalCardY, summaryBoxW, totalCardH, 14);
  ctx.fillStyle = hexToRgba(accent, 0.12);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = accent;
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#111827';
  ctx.font = `800 24px ${FONT_STACK}`;
  ctx.fillText('সর্বমোট বিল', summaryX + 24, totalCardY + totalCardH / 2);

  ctx.textAlign = 'right';
  ctx.fillStyle = accent;
  ctx.font = `800 32px ${MONO_STACK}`;
  ctx.fillText(
    `${order.grandTotal.toLocaleString()} ${currency}`,
    summaryX + summaryBoxW - 24,
    totalCardY + totalCardH / 2
  );

  ctx.textBaseline = 'top';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#6B7280';
  ctx.font = `500 17px ${FONT_STACK}`;
  ctx.fillText(
    order.paymentMethod === 'cod'
      ? 'পেমেন্ট ধরন: Cash on Delivery (পণ্য হাতে পেয়ে পরিশোধযোগ্য)'
      : `পেমেন্ট ধরন: bKash${order.bkashTrxId ? ` (${order.bkashTrxId})` : ''}`,
    summaryX + summaryBoxW - 4,
    totalCardY + totalCardH + 14
  );

  // Left Side: Official Verified Stamp Badge beside Totals
  const sealCenterX = marginX + 240;
  const sealCenterY = Math.min(noteY - 82, summaryTopY + 115);
  ctx.save();
  ctx.translate(sealCenterX, sealCenterY);
  ctx.rotate(-0.08);
  drawRoundedRect(ctx, -155, -52, 310, 104, 16);
  ctx.fillStyle = 'rgba(16, 185, 129, 0.05)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#059669';
  ctx.stroke();
  drawRoundedRect(ctx, -147, -44, 294, 88, 12);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(5, 150, 105, 0.45)';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#047857';
  ctx.font = `800 20px ${FONT_STACK}`;
  ctx.fillText('OFFICIAL VOUCHER', 0, -14);
  ctx.font = `700 15px ${MONO_STACK}`;
  ctx.fillText(`${shopName.slice(0, 20)} • #${order.id}`, 0, 16);
  ctx.restore();

  // Future Reference & Customer Policy Notes Box (Bottom Section)
  const noteH = 215;
  drawRoundedRect(ctx, marginX, noteY, contentW, noteH, 18);
  ctx.fillStyle = '#F9FAFB';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#D1D5DB';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#111827';
  ctx.font = `700 21px ${FONT_STACK}`;
  ctx.fillText('সংরক্ষণ ও ডেলিভারি নির্দেশনা:', marginX + 28, noteY + 24);

  const notes = [
    '১. ভবিষ্যতের রেফারেন্স, ওয়ারেন্টি বা কাস্টমার সাপোর্টের জন্য এই অর্ডার ভাউচারটি সংরক্ষণ করুন।',
    '২. ডেলিভারি ম্যান উপস্থিত থাকা অবস্থায় পণ্যটি খুলে ও যাচাই করে পেমেন্ট করার অনুরোধ রইল।',
    `৩. যেকোনো সহায়তার জন্য যোগাযোগ করুন: ${shopName}${shopPhone ? ` · হেল্পলাইন: ${shopPhone}` : ''}${shopWhatsapp ? ` · WhatsApp: ${shopWhatsapp}` : ''}`,
  ];
  let ny = noteY + 64;
  ctx.fillStyle = '#4B5563';
  ctx.font = `500 18px ${FONT_STACK}`;
  for (const n of notes) {
    const wrapped = wrapTextLines(ctx, n, contentW - 56, 2);
    for (const wl of wrapped) {
      ctx.fillText(wl, marginX + 28, ny);
      ny += 28;
    }
    ny += 6;
  }

  // Bottom Footer Strip
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(marginX, 1632);
  ctx.lineTo(marginX + contentW, 1632);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#111827';
  ctx.font = `700 19px ${FONT_STACK}`;
  ctx.fillText(
    `${shopName}  •  ${shopAddress}${shopPhone ? `  •  ${shopPhone}` : ''}`,
    CANVAS_W / 2,
    1656
  );

  ctx.fillStyle = '#6B7280';
  ctx.font = `500 16px ${FONT_STACK}`;
  ctx.fillText(
    `ধন্যবাদ! ${shopName}-এর সাথে থাকার জন্য কৃতজ্ঞতা।`,
    CANVAS_W / 2,
    1690
  );

  return canvas;
}

export async function downloadOrderVoucherPdf(
  order: Order,
  page?: Partial<LandingPage> | null
): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback system fonts if font readiness check fails
    }
  }

  const addons = Array.isArray(order.addonItems) ? order.addonItems : [];
  const [productImg, addonImgs] = await Promise.all([
    loadSafeImage(order.variantImage),
    Promise.all(addons.map((a) => loadSafeImage(a.image))),
  ]);
  let canvas = await renderVoucherCanvas(order, page, productImg, addonImgs);
  let imgData: string;

  try {
    imgData = canvas.toDataURL('image/png');
  } catch {
    // Fallback without external product images if browser tainted canvas
    canvas = await renderVoucherCanvas(
      order,
      page,
      null,
      addons.map(() => null)
    );
    imgData = canvas.toDataURL('image/png');
  }

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');

  const safeBrand = (page?.brandName || order.brandName || 'Shop')
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]+/gu, '')
    .replace(/\s+/g, '-')
    .slice(0, 40) || 'Shop';

  pdf.save(`${safeBrand}-Voucher-${order.id}.pdf`);
}
