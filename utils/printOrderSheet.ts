import { UnifiedOrder } from '../types';
import { code128Modules, code128Svg } from './code128';
import { lineItemDecoStatusLabel } from './lineItemDecoStatus';
import { getNotesForOrder } from '../services/notesService';
import {
  isEligibleForMapping,
  isPersonalizationAddonLine,
  isShopifyLineFullyShipped,
  isShopifyLineItemActiveForOps,
  isShopifyLinePickable,
  shopifyLineRemainingQuantity,
} from '../services/shopifyLineItems';

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

/** Room for the barcode up the side of the 2.4in (230px) label, with a little left clear at each end. */
const LABEL_BARCODE_MAX_LENGTH = 218;
const LABEL_BARCODE_MODULE = 2;
/** Any thinner than this and a printed bar stops scanning reliably. */
const LABEL_BARCODE_MIN_MODULE = 1.3;

/** The order barcode turned on its side for the peel-off label, or '' when it can't be printed big enough to scan. */
function labelBarcodeSvg(value: string): string {
  const modules = code128Modules(value).length;
  if (!modules) return '';
  const moduleWidth = Math.min(LABEL_BARCODE_MODULE, LABEL_BARCODE_MAX_LENGTH / (modules + 20));
  if (moduleWidth < LABEL_BARCODE_MIN_MODULE) return '';
  return code128Svg(value, { moduleWidth, height: 46, vertical: true, className: 'label-barcode' });
}

/** Smallest the label text goes to: 17px address lines end up about 10px. */
const LABEL_MIN_SCALE = 0.6;

/**
 * Shrinks the text on any label where it runs past the bottom, a little at a
 * time, until it all fits. Labels that already fit are left at full size.
 */
export function fitStickers(doc: Document): void {
  doc.querySelectorAll<HTMLElement>('.sticker').forEach((sticker) => {
    const text = sticker.querySelector<HTMLElement>('.sticker-text');
    if (!text) return;
    const view = doc.defaultView;
    if (!view) return;
    const pad = view.getComputedStyle(sticker);
    const room = sticker.clientHeight - (parseFloat(pad.paddingTop) || 0) - (parseFloat(pad.paddingBottom) || 0);
    for (let scale = 100; text.offsetHeight > room && scale > LABEL_MIN_SCALE * 100; scale -= 4) {
      text.style.fontSize = (17 * (scale - 4)) / 100 + 'px';
    }
  });
}

function renderItemRow(
  i: UnifiedOrder['shopify']['items'][0],
  mode: 'unfulfilled' | 'fulfilled' = 'unfulfilled',
): string {
  const props = (i.properties || []).filter(p => p.value && !String(p.name).startsWith('_') && !String(p.name).toLowerCase().includes('dispatch'));
  const propsHtml = props.length > 0
    ? props.map(p => '<br><span style="color:#555;font-size:14px;">' + escapeHtml(String(p.name)) + ': <strong>' + escapeHtml(String(p.value)) + '</strong></span>').join('')
    : '';
  const skuHtml = i.sku ? '<br><span style="color:#888;font-size:11px;">SKU: ' + escapeHtml(i.sku) + '</span>' : '';
  const eanHtml = i.ean && i.ean !== '-' ? '<br><span style="color:#888;font-size:11px;">EAN: ' + escapeHtml(i.ean) + '</span>' : '';
  const itemJobHtml = i.itemDecoJobId
    ? '<br><span style="color:#555;font-size:11px;font-weight:600;">' +
      'Deco Job: ' + escapeHtml(i.itemDecoJobId) + '</span>'
    : '';
  // Where this line has got to in Deco, at the moment the sheet is printed.
  const decoStatusLabel = mode === 'unfulfilled' ? lineItemDecoStatusLabel(i) : null;
  const itemStatusHtml = decoStatusLabel
    ? '<br><span class="item-deco-status" style="color:#111;font-size:11px;font-weight:700;">' +
      'Status: ' + escapeHtml(decoStatusLabel) + '</span>'
    : '';
  // Already-shipped rows are intentionally desaturated (greyscale image,
  // dimmer typography) so the warehouse eye snaps to the unfulfilled rows
  // they actually need to pick.
  const imgStyle = mode === 'fulfilled'
    ? 'width:80px;height:80px;object-fit:cover;border-radius:4px;filter:grayscale(1) opacity(0.55);'
    : 'width:80px;height:80px;object-fit:cover;border-radius:4px;';
  const imgHtml = i.imageUrl
    ? '<img src="' + i.imageUrl + '" crossorigin="anonymous" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\'" style="' + imgStyle + '" /><div style="display:none;width:80px;height:80px;background:#f3f4f6;border:1px solid #ddd;align-items:center;justify-content:center;font-size:10px;color:#999;">No img</div>'
    : '<div style="width:80px;height:80px;background:#f3f4f6;border:1px solid #ddd;display:flex;align-items:center;justify-content:center;font-size:10px;color:#999;">No img</div>';

  const unitPrice = i.price ? parseFloat(i.price) : 0;
  const originalQty = i.quantity || 0;
  const fulfilledQty = Math.max(0, Number(i.fulfilledQuantity) || 0);
  const remainingQty = shopifyLineRemainingQuantity(i);
  const isPartial = mode === 'unfulfilled' && fulfilledQty > 0 && remainingQty > 0;

  // Production team picks the remaining qty; show "(X of Y)" when partial so the gap is obvious.
  const qty = mode === 'unfulfilled' ? remainingQty : originalQty;
  const lineTotal = unitPrice * qty;
  const qtyBase = qty > 1 ? '<strong style="font-size:16px;">' + qty + '</strong>' : '' + qty;
  const partialNote = isPartial
    ? '<br><span style="color:#dc2626;font-size:10px;font-weight:bold;text-transform:uppercase;letter-spacing:0.5px;">' + fulfilledQty + ' of ' + originalQty + ' shipped</span>'
    : '';
  const shippedBadge = mode === 'fulfilled'
    ? '<br><span style="display:inline-block;margin-top:3px;padding:2px 6px;background:#16a34a;color:#fff;font-size:10px;font-weight:900;text-transform:uppercase;letter-spacing:0.5px;border-radius:3px;">\u2713 SHIPPED</span>'
    : '';
  const qtyHtml = qtyBase + partialNote + shippedBadge;

  // Whole-row treatment for fulfilled lines: muted background + strikethrough
  // typography so they read as "done, FYI only" at a glance.
  const rowStyle = mode === 'fulfilled'
    ? ' style="background:#f3f4f6;color:#6b7280;"'
    : '';
  const nameStyle = mode === 'fulfilled'
    ? 'font-size:16px;font-weight:700;padding:6px;color:#6b7280;text-decoration:line-through;text-decoration-color:#9ca3af;'
    : 'font-size:16px;font-weight:700;padding:6px;';
  const numCellStyle = mode === 'fulfilled'
    ? 'text-align:right;color:#9ca3af;text-decoration:line-through;'
    : 'text-align:right;';
  const qtyCellStyle = mode === 'fulfilled'
    ? 'text-align:center;color:#6b7280;'
    : 'text-align:center;';
  const packedCellHtml = mode === 'fulfilled'
    ? '<td style="width:60px;text-align:center;font-size:18px;color:#16a34a;font-weight:900;">\u2713</td>'
    : '<td style="width:60px;"></td>';

  return '<tr' + rowStyle + '>' +
    '<td style="width:85px;text-align:center;vertical-align:middle;padding:4px;">' + imgHtml + '</td>' +
    '<td style="' + nameStyle + '">' + escapeHtml(i.name) + propsHtml + skuHtml + eanHtml + itemJobHtml + itemStatusHtml + '</td>' +
    '<td style="' + qtyCellStyle + '">' + qtyHtml + '</td>' +
    '<td style="' + numCellStyle + '">\u00A3' + unitPrice.toFixed(2) + '</td>' +
    '<td style="' + numCellStyle + '">\u00A3' + lineTotal.toFixed(2) + '</td>' +
    packedCellHtml +
    '</tr>';
}

export function buildOrderSheetHtml(order: UnifiedOrder): { css: string; bodyHtml: string; orderNumber: string } {
  const items = order.shopify.items;
  const isRush = order.shopify.tags.some(t => ['rush', 'urgent', 'priority', 'express'].includes(t.toLowerCase()));
  const notes = getNotesForOrder(order.shopify.id);
  const daysLeft = order.daysRemaining;
  const isOverdue = daysLeft < 0;
  const unfulfilledItems = items.filter((i) => isShopifyLinePickable(i));
  const fulfilledItems = items.filter(
    (i) => isShopifyLineFullyShipped(i) && isEligibleForMapping(i.name, i.productType),
  );
  const addonOnlyOpen = items.filter(
    (i) => isPersonalizationAddonLine(i) && isShopifyLineItemActiveForOps(i),
  );

  const css = [
    '* { margin: 0; padding: 0; box-sizing: border-box; }',
    '@page { margin: 10mm; size: A4; }',
    'body { font-family: Arial, sans-serif; padding: 0; color: #111; font-size: 10px; }',
    '.rush { background: #dc2626; color: white; font-size: 11px; font-weight: 900; text-transform: uppercase; letter-spacing: 3px; text-align: center; padding: 3px 10px; margin-bottom: 4px; }',
    '.items-table { width: 100%; border-collapse: collapse; margin-bottom: 6px; font-size: 14px; }',
    '.items-table th, .items-table td { border: 1px solid #999; padding: 6px 8px; text-align: left; vertical-align: middle; }',
    '.items-table th { background: #e5e5e5; text-transform: uppercase; font-size: 12px; letter-spacing: 0.5px; font-weight: bold; }',
    '.section-title { font-size: 10px; font-weight: bold; margin: 6px 0 2px 0; padding-bottom: 2px; border-bottom: 1.5px solid #111; text-transform: uppercase; }',
    '.section-title.pick-title { background:#fef3c7; color:#92400e; border:1.5px solid #f59e0b; padding:4px 8px; font-size:11px; letter-spacing:1px; }',
    '.section-title.shipped-title { background:#dcfce7; color:#166534; border:1.5px solid #16a34a; padding:4px 8px; font-size:11px; letter-spacing:1px; margin-top:10px; }',
    '.items-table.shipped-table { opacity: 0.9; }',
    '.items-table.shipped-table th { background:#e7f5ec; color:#166534; }',
    '.payment-table { margin-left: auto; width: 50%; margin-top: 4px; border-collapse: collapse; }',
    '.payment-table td { padding: 1px 6px; font-size: 10px; }',
    '.payment-table .total td { font-weight: bold; font-size: 11px; border-top: 2px solid #111; }',
    '.countdown { font-size: 11px; font-weight: 900; text-align: center; padding: 3px; border: 2px solid; margin: 4px 0; }',
    '.overdue { color: #dc2626; font-weight: 900; }',
    '.ok { color: #16a34a; font-weight: bold; }',

    '.notes-section { border: 1px dashed #999; padding: 4px; min-height: 20px; font-size: 8px; color: #666; margin-top: 4px; }',
    '.saved-notes { background: #fefce8; border: 1px solid #fde047; padding: 4px; font-size: 8px; margin-top: 4px; }',
    '.saved-notes .note { border-bottom: 1px dotted #ddd; padding: 1px 0; }',
    '.saved-notes .note:last-child { border: none; }',
    '.sticker { width: 3.5in; height: 2.4in; border: none; padding: 16px 14px 12px 14px; overflow: hidden; font-size: 17px; line-height: 1.4; box-sizing: border-box; display: inline-block; word-wrap: break-word; overflow-wrap: break-word; position: relative; }',
    // Room down the left for the barcode; the text keeps to the right of it.
    '.sticker.has-barcode { padding-left: 66px; }',
    '.sticker .label-barcode { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); display: block; }',
    // Sizes inside are in em so fitStickers can shrink the lot together.
    '.sticker-text { font-size: 17px; }',
    '.sticker p { margin: 0; }',
    '.sticker .note-text { font-size: 0.765em; white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }',
    '@media print { .rush, .items-table th, .section-title.pick-title, .section-title.shipped-title, .items-table.shipped-table th, .items-table.shipped-table tr { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }',
  ].join('\n');

  // Line items can sit on different deco jobs. Prefer those ids (insertion
  // order, unfulfilled then fulfilled) and only fall back to the order-level
  // job when no line carries one.
  const uniqueJobIds: string[] = [];
  for (const item of [...unfulfilledItems, ...fulfilledItems]) {
    const jobId = item.itemDecoJobId;
    if (jobId && !uniqueJobIds.includes(jobId)) uniqueJobIds.push(jobId);
  }
  const headerDecoJobIds = uniqueJobIds.length > 0
    ? uniqueJobIds
    : order.decoJobId
      ? [order.decoJobId]
      : [];
  const decoJobLabel = headerDecoJobIds.length > 1 ? 'Deco Jobs' : 'Deco Job';
  const decoJobValueHtml = headerDecoJobIds.map((id) => escapeHtml(id)).join(', ');

  const orderDate = escapeHtml(new Date(order.shopify.date).toLocaleDateString('en-GB'));
  const shippingMethod = escapeHtml(order.shopify.shippingMethod || '-');
  const shippingCost = order.shopify.shippingCost ? '\u00A3' + escapeHtml(parseFloat(order.shopify.shippingCost).toFixed(2)) : '\u00A30.00';

  // Order note
  const orderNote = order.shopify.timelineComments && order.shopify.timelineComments[0] ? escapeHtml(order.shopify.timelineComments[0]) : '';

  // Two-column header: logo+barcode+details LEFT, shipping address RIGHT
  const addr = order.shopify.shippingAddress;
  const addrLines = addr
    ? [addr.name, addr.address1, addr.address2, addr.city, addr.zip, addr.country].filter((l): l is string => Boolean(l)).map(l => escapeHtml(l))
    : [];
  const noAddressWarning = addrLines.length === 0
    ? '<div style="background:#fef2f2;border:2px solid #dc2626;color:#dc2626;padding:6px 10px;font-weight:bold;font-size:12px;text-align:center;margin:4px 0;">\u26A0 NO SHIPPING ADDRESS ON FILE \u2014 Check Shopify / ShipStation</div>'
    : '';

  // Barcode of the order number exactly as ShipStation shows it (digits, no #),
  // so dispatch can scan the sheet to pull the order up.
  const barcodeValue = String(order.shopify.orderNumber ?? '').replace(/^#/, '');
  const orderBarcodeHtml = code128Svg(barcodeValue, { moduleWidth: 2, height: 44 });
  // The same barcode on the peel-off label, so the parcel can be scanned once it's off the sheet.
  const labelBarcodeHtml = labelBarcodeSvg(barcodeValue);

  const headerHtml =
    '<table style="width:100%;margin-bottom:6px;border-collapse:collapse;"><tr>' +
    '<td style="vertical-align:top;">' +
      '<img src="https://stashshop.co.uk/cdn/shop/files/stash_shop_text_only_2025_outline_1.svg?v=1753488880" style="max-width:200px;margin-bottom:4px;" />' +
      '<div style="display:flex;align-items:center;gap:14px;margin:2px 0 8px 0;">' +
        '<p style="font-size:28px;font-weight:900;line-height:1;margin:0;">#' + order.shopify.orderNumber + '</p>' +
        orderBarcodeHtml +
      '</div>' +
      '<table style="font-size:10px;border-collapse:collapse;">' +
        '<tr><td style="padding:1px 8px 1px 0;font-weight:bold;">Date</td><td>' + orderDate + '</td></tr>' +
        '<tr><td style="padding:1px 8px 1px 0;font-weight:bold;">Shipping Method</td><td>' + shippingMethod + '</td></tr>' +
        '<tr><td style="padding:1px 8px 1px 0;font-weight:bold;">Shipping Cost</td><td>' + shippingCost + '</td></tr>' +
        '<tr><td style="padding:1px 8px 1px 0;font-weight:bold;">Order Total</td><td>\u00A3' + parseFloat(order.shopify.totalPrice).toFixed(2) + '</td></tr>' +
      '</table>' +
      ((uniqueJobIds.length > 0 || order.decoJobId) ? '<div style="margin-top:6px;padding:5px 8px;background:#f0f0f0;border:1.5px solid #333;">' +
        '<div style="font-size:11px;font-weight:900;text-transform:uppercase;letter-spacing:1px;margin-bottom:3px;border-bottom:1.5px solid #333;padding-bottom:2px;">Production Details</div>' +
        '<table style="font-size:10px;border-collapse:collapse;">' +
          '<tr><td style="padding:1px 8px 1px 0;font-weight:bold;">' + decoJobLabel + '</td><td>' + decoJobValueHtml + '</td></tr>' +
          (order.productionDueDate ? '<tr><td style="padding:1px 8px 1px 0;font-weight:bold;">Est. Production</td><td>' + new Date(order.productionDueDate).toLocaleDateString('en-GB') + '</td></tr>' : '') +
          (order.deco ? '<tr><td style="padding:1px 8px 1px 0;font-weight:bold;">Produced</td><td>' + (order.deco.itemsProduced || 0) + ' / ' + (order.deco.totalItems || 0) + '</td></tr>' : '') +
          (order.completionPercentage !== undefined ? '<tr><td style="padding:1px 8px 1px 0;font-weight:bold;">Completion</td><td>' + order.completionPercentage + '%</td></tr>' : '') +
        '</table>' +
      '</div>' : '') +
    '</td>' +
    '<td style="vertical-align:top;text-align:right;padding:10mm 10mm 0 0;">' +
      '<div class="sticker' + (labelBarcodeHtml ? ' has-barcode' : '') + '">' + labelBarcodeHtml + '<div class="sticker-text">' +
      '<p style="font-weight:bold;font-size:1.118em;margin-bottom:4px;">#' + escapeHtml(order.shopify.orderNumber) + ' ' + escapeHtml(order.shopify.customerName) + '</p>' +
      addrLines.map(function(l) { return '<p>' + l + '</p>'; }).join('') +
      (addr && addr.phone ? '<p style="font-size:0.882em;">' + escapeHtml(addr.phone || '') + '</p>' : '') +
      (orderNote ? '<p style="margin-top:3px;font-weight:bold;font-size:0.824em;">Note:</p><p class="note-text">' + orderNote + '</p>' : '') +
      '<p style="margin-top:4px;font-size:0.882em;">Shipping Paid: <strong>' + shippingCost + '</strong></p>' +
      '</div></div>' +
    '</td>' +
    '</tr></table>';

  // Order heading with separator
  const orderHeadingHtml =
    '<table style="width:100%;border-top:2px solid #000;border-collapse:collapse;margin-bottom:2px;"><tr>' +
    '<td><h2 style="margin:4px 0;font-size:13px;">Order #' + escapeHtml(order.shopify.orderNumber) + '</h2></td>' +
    '<td style="text-align:right;"><h3 style="margin:4px 0;font-size:12px;">' + escapeHtml(order.shopify.customerName) + '</h3></td>' +
    '</tr></table>';

  // SLA Countdown
  let countdownHtml = '';
  if (order.slaTargetDate) {
    const txt = isOverdue
      ? '\u26A0 ' + Math.abs(daysLeft) + ' DAYS OVERDUE \u2014 Target: ' + (order.slaTargetDate?.split('-').reverse().join('/') || '')
      : daysLeft + ' DAYS REMAINING \u2014 Target: ' + (order.slaTargetDate?.split('-').reverse().join('/') || '');
    const cls = isOverdue ? 'overdue' : 'ok';
    const col = isOverdue ? '#dc2626' : '#16a34a';
    countdownHtml = '<div class="countdown ' + cls + '" style="border-color:' + col + '">' + txt + '</div>';
  }

  // Items table header
  const itemTableHead = '<thead><tr><th style="width:85px">Image</th><th>Item</th><th style="width:60px;text-align:center">Qty</th><th style="width:70px;text-align:right">Price</th><th style="width:70px;text-align:right">Total</th><th style="width:70px;text-align:center">Packed By</th></tr></thead>';

  // Unfulfilled items section — the things staff actually need to pick.
  // We call this out with an amber banner so the eye lands on it first
  // when a partially-shipped order is reprinted.
  let unfulfilledSection = '';
  if (unfulfilledItems.length > 0) {
    const unfulfilledTotal = unfulfilledItems.reduce((s, i) => s + shopifyLineRemainingQuantity(i), 0);
    const heading = fulfilledItems.length > 0
      ? '<div class="section-title pick-title">\u25B6 To Pick &amp; Pack \u2014 ' + unfulfilledItems.length + ' line' + (unfulfilledItems.length === 1 ? '' : 's') + ', ' + unfulfilledTotal + ' unit' + (unfulfilledTotal === 1 ? '' : 's') + ' remaining</div>'
      : '<div class="section-title">Unfulfilled Items</div>';
    unfulfilledSection = heading + '<table class="items-table">' +
      itemTableHead + '<tbody>' + unfulfilledItems.map(i => renderItemRow(i, 'unfulfilled')).join('') + '</tbody></table>';
  }

  // Already-shipped section — listed so warehouse staff can confirm at a
  // glance which items have already gone out on a previous fulfillment,
  // without bouncing to Shopify or Deco.
  let fulfilledSection = '';
  if (fulfilledItems.length > 0) {
    const shippedUnits = fulfilledItems.reduce((s, i) => s + (Number(i.fulfilledQuantity) || i.quantity || 0), 0);
    fulfilledSection = '<div class="section-title shipped-title">\u2713 Already Shipped \u2014 ' + fulfilledItems.length + ' line' + (fulfilledItems.length === 1 ? '' : 's') + ', ' + shippedUnits + ' unit' + (shippedUnits === 1 ? '' : 's') + ' (do not pick)</div>' +
      '<table class="items-table shipped-table">' +
      itemTableHead + '<tbody>' + fulfilledItems.map(i => renderItemRow(i, 'fulfilled')).join('') + '</tbody></table>';
  }

  let addonNote = '';
  if (unfulfilledItems.length === 0 && addonOnlyOpen.length > 0) {
    addonNote =
      '<div class="section-title" style="color:#64748b;border-color:#94a3b8;">Personalization add-on open in Shopify only (do not pick) — ' +
      addonOnlyOpen.map((i) => escapeHtml(i.name)).join(', ') +
      '. Mark fulfilled in Shopify with the garment.</div>';
  }

  // Fallback: show all pickable items if none matched either filter
  if (unfulfilledItems.length === 0 && fulfilledItems.length === 0 && addonOnlyOpen.length === 0) {
    const pickable = items.filter((i) => isEligibleForMapping(i.name, i.productType));
    unfulfilledSection = '<div class="section-title">Line Items</div><table class="items-table">' +
      itemTableHead + '<tbody>' + pickable.map((i) => renderItemRow(i, 'unfulfilled')).join('') + '</tbody></table>';
  }

  // Payment Details
  const subtotal = order.shopify.subtotalPrice ? '\u00A3' + parseFloat(order.shopify.subtotalPrice).toFixed(2) : '-';
  const tax = order.shopify.taxPrice ? '\u00A3' + parseFloat(order.shopify.taxPrice).toFixed(2) : '\u00A30.00';
  const paymentHtml =
    '<div class="section-title">Payment Details</div>' +
    '<table class="payment-table">' +
      '<tr><td>Subtotal</td><td style="text-align:right">' + subtotal + '</td></tr>' +
      '<tr><td>Tax</td><td style="text-align:right">' + tax + '</td></tr>' +
      '<tr><td>' + shippingMethod + '</td><td style="text-align:right">' + shippingCost + '</td></tr>' +
      '<tr class="total"><td>Total</td><td style="text-align:right">\u00A3' + parseFloat(order.shopify.totalPrice).toFixed(2) + '</td></tr>' +
    '</table>';

  const noteHtml = orderNote ? '<div class="section-title">Order Note</div><p>' + orderNote + '</p>' : '';





  // Saved internal notes
  let savedNotesHtml = '';
  if (notes.length > 0) {
    savedNotesHtml = '<div class="section-title" style="margin-top:16px">Internal Notes</div><div class="saved-notes">' +
      notes.map(function(n) {
        const author = escapeHtml((n.author || 'Unknown').split('@')[0]);
        const date = new Date(n.createdAt).toLocaleDateString('en-GB');
        return '<div class="note"><strong>' + author + '</strong> (' + date + '): ' + escapeHtml(n.text) + '</div>';
      }).join('') + '</div>';
  }

  const bodyHtml =
    (isRush ? '<div class="rush">\u26A1 RUSH ORDER \u26A1</div>' : '') +
    noAddressWarning +
    headerHtml +
    orderHeadingHtml +
    countdownHtml +
    unfulfilledSection +
    fulfilledSection +
    addonNote +
    paymentHtml +
    noteHtml +
    savedNotesHtml +
    '<div class="notes-section">Production Notes (write here):</div>';

  return { css, bodyHtml, orderNumber: order.shopify.orderNumber };
}

function waitForImagesAndPrint(w: Window): void {
  fitStickers(w.document);
  const images = w.document.querySelectorAll('img');
  if (images.length === 0) {
    w.print();
    return;
  }
  let loaded = 0;
  const total = images.length;
  const done = () => {
    loaded++;
    if (loaded >= total) w.print();
  };
  images.forEach(img => {
    if (img.complete) {
      done();
    } else {
      img.addEventListener('load', done);
      img.addEventListener('error', done);
    }
  });
  // Safety fallback — print after 3s even if some images fail
  setTimeout(() => { if (loaded < total) w.print(); }, 3000);
}

export function printOrderSheet(order: UnifiedOrder): void {
  const { css, bodyHtml, orderNumber } = buildOrderSheetHtml(order);

  const html = '<!DOCTYPE html><html><head><title>Order #' + orderNumber + '</title>' +
    '<link href="https://fonts.googleapis.com/css2?family=Libre+Barcode+39+Text&display=swap" rel="stylesheet">' +
    '<style>' + css + '</style></head><body>' +
    bodyHtml +
    '</body></html>';

  const w = window.open('', '_blank', 'width=800,height=1100');
  if (!w) return;
  w.document.write(html);
  w.document.close();
  waitForImagesAndPrint(w);
}

/**
 * Print multiple order sheets in a single print window with page breaks between them.
 */
export function printOrderSheets(ordersToPrint: UnifiedOrder[]): void {
  if (ordersToPrint.length === 0) return;
  if (ordersToPrint.length === 1) {
    printOrderSheet(ordersToPrint[0]);
    return;
  }

  // Build all sheets and combine into one window with page breaks
  const sheets = ordersToPrint.map(order => buildOrderSheetHtml(order));
  const css = sheets[0].css + '\n.page-break { page-break-after: always; }';

  const combinedBody = sheets.map(function(s, idx) {
    const isLast = idx === sheets.length - 1;
    return '<div' + (isLast ? '' : ' class="page-break"') + '>' + s.bodyHtml + '</div>';
  }).join('');

  const html = '<!DOCTYPE html><html><head><title>Print ' + sheets.length + ' Order Sheets</title>' +
    '<link href="https://fonts.googleapis.com/css2?family=Libre+Barcode+39+Text&display=swap" rel="stylesheet">' +
    '<style>' + css + '</style></head><body>' +
    combinedBody +
    '</body></html>';

  const w = window.open('', '_blank', 'width=800,height=1100');
  if (!w) return;
  w.document.write(html);
  w.document.close();
  waitForImagesAndPrint(w);
}
