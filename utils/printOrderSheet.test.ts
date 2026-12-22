import { describe, expect, it } from 'vitest';
import type { ShopifyOrder, UnifiedOrder } from '../types';
import { code128Modules } from './code128';
import { buildOrderSheetHtml, fitStickers } from './printOrderSheet';

type Line = ShopifyOrder['items'][number];

function line(partial: Partial<Line> & Pick<Line, 'id' | 'name'>): Line {
  return {
    quantity: 1,
    currentQuantity: 1,
    fulfillableQuantity: 1,
    sku: 'SKU',
    itemStatus: 'unfulfilled',
    ...partial,
  };
}

function order(partial: Partial<UnifiedOrder> & { items: Line[] }): UnifiedOrder {
  const { items, shopify, ...rest } = partial;
  return {
    matchStatus: 'linked',
    productionStatus: 'In Production',
    completionPercentage: 40,
    stockCompletionPercentage: 0,
    mtoCompletionPercentage: 0,
    daysInProduction: 3,
    daysRemaining: 10,
    slaTargetDate: '2026-09-20',
    clubName: 'Test',
    isMto: true,
    hasStockItems: false,
    isStockDispatchReady: false,
    isStockItemsComplete: false,
    ...rest,
    shopify: {
      id: 'gid://shopify/Order/1',
      orderNumber: '53489',
      customerName: 'Test Club',
      email: 'club@example.com',
      date: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
      totalPrice: '120.00',
      paymentStatus: 'paid',
      fulfillmentStatus: 'unfulfilled',
      timelineComments: [],
      tags: [],
      ...shopify,
      items,
    },
  } as UnifiedOrder;
}

function itemCell(html: string, name: string): string {
  const row = html.split('<tr').find((chunk) => chunk.includes(name));
  expect(row, `row for ${name}`).toBeTruthy();
  const cell = row!.split('</td>')[1] || '';
  return cell;
}

describe('buildOrderSheetHtml deco jobs', () => {
  it('lists every line job in the header and on each row, and skips add-ons with no job', () => {
    const { bodyHtml } = buildOrderSheetHtml(order({
      decoJobId: '226248',
      items: [
        line({ id: '1', name: 'Home Shirt', sku: 'HS', itemDecoJobId: '226248' }),
        line({ id: '2', name: 'Away Shirt', sku: 'AS', itemDecoJobId: '226169' }),
        line({ id: '3', name: 'Custom Initials - Yes', sku: 'INIT' }),
        line({ id: '4', name: 'Training Top', sku: 'TT', itemDecoJobId: '226172' }),
        line({ id: '5', name: 'Home Shirt', sku: 'HS2', itemDecoJobId: '226248' }),
      ],
    }));

    expect(bodyHtml).toContain('>Deco Jobs</td><td>226248, 226169, 226172</td>');
    expect(bodyHtml).not.toContain('>Deco Job</td>');
    expect(itemCell(bodyHtml, 'Home Shirt')).toContain('Deco Job: 226248');
    expect(itemCell(bodyHtml, 'Away Shirt')).toContain('Deco Job: 226169');
    expect(itemCell(bodyHtml, 'Training Top')).toContain('Deco Job: 226172');
    expect(itemCell(bodyHtml, 'Custom Initials - Yes')).not.toContain('Deco Job:');
  });

  it('appends a shipped line job after the open line jobs', () => {
    const { bodyHtml } = buildOrderSheetHtml(order({
      items: [
        line({ id: '1', name: 'Open Jersey', itemDecoJobId: '111111' }),
        line({
          id: '2',
          name: 'Shipped Jersey',
          itemDecoJobId: '222222',
          itemStatus: 'fulfilled',
          fulfilledQuantity: 1,
          fulfillableQuantity: 0,
        }),
      ],
    }));

    expect(bodyHtml).toContain('>Deco Jobs</td><td>111111, 222222</td>');
    expect(itemCell(bodyHtml, 'Shipped Jersey')).toContain('Deco Job: 222222');
  });

  it('falls back to the order-level job and keeps the singular label', () => {
    const { bodyHtml } = buildOrderSheetHtml(order({
      decoJobId: '100001',
      items: [line({ id: '1', name: 'Polo', sku: 'POLO' })],
    }));

    expect(bodyHtml).toContain('>Deco Job</td><td>100001</td>');
    expect(bodyHtml).not.toContain('Deco Jobs');
    expect(itemCell(bodyHtml, 'Polo')).not.toContain('Deco Job:');
  });

  it('omits the production box when neither lines nor the order have a job', () => {
    const { bodyHtml } = buildOrderSheetHtml(order({
      items: [line({ id: '1', name: 'Cap', sku: 'CAP' })],
    }));

    expect(bodyHtml).not.toContain('Production Details');
  });

  it('escapes job ids in the header and on the row', () => {
    const { bodyHtml } = buildOrderSheetHtml(order({
      items: [line({ id: '1', name: 'Jacket', sku: 'J', itemDecoJobId: '1<2&3' })],
    }));

    expect(bodyHtml).toContain('>Deco Job</td><td>1&lt;2&amp;3</td>');
    expect(itemCell(bodyHtml, 'Jacket')).toContain('Deco Job: 1&lt;2&amp;3');
    expect(bodyHtml).not.toContain('Deco Job: 1<2&3');
  });
});

describe('buildOrderSheetHtml barcode and item status', () => {
  it('prints a barcode of the order number beside it', () => {
    const { bodyHtml } = buildOrderSheetHtml(order({ items: [line({ id: '1', name: 'Classic Holdall' })] }));
    expect(bodyHtml).toContain('class="order-barcode"');
    expect(bodyHtml.indexOf('class="order-barcode"')).toBeGreaterThan(bodyHtml.indexOf('#53489'));
  });

  it('prints the same barcode on the peel-off label, on its side, and keeps the one at the top', () => {
    const { bodyHtml } = buildOrderSheetHtml(order({ items: [line({ id: '1', name: 'Classic Holdall' })] }));
    const label = bodyHtml.slice(bodyHtml.indexOf('<div class="sticker'));
    expect(label.startsWith('<div class="sticker has-barcode"><svg class="label-barcode"')).toBe(true);
    expect(bodyHtml.match(/class="order-barcode"/g)).toHaveLength(1);
    expect(bodyHtml.match(/class="label-barcode"/g)).toHaveLength(1);
    // Black/white pattern read back down the label matches the order number.
    const rects = [...label.slice(0, label.indexOf('</svg>')).matchAll(/<rect x="0" y="([\d.]+)" width="46" height="([\d.]+)"\/>/g)];
    const bars = code128Modules('53489').split('');
    const seen = bars.map(() => '0');
    for (const [, y, h] of rects) for (let m = +y / 2 - 10; m < (+y + +h) / 2 - 10; m++) seen[m] = '1';
    expect(seen.join('')).toBe(bars.join(''));
  });

  it('leaves the # off the label barcode and prints no barcode when there is no usable number', () => {
    const items = [line({ id: '1', name: 'Classic Holdall' })];
    const base = order({ items });
    const withHash = buildOrderSheetHtml({ ...base, shopify: { ...base.shopify, orderNumber: '#53489' } });
    const svg = (html: string) => html.match(/<svg class="label-barcode".*?<\/svg>/)?.[0];
    expect(svg(withHash.bodyHtml)).toBe(svg(buildOrderSheetHtml(base).bodyHtml));
    for (const bad of ['', 'AN-ORDER-NUMBER-FAR-TOO-LONG-TO-SCAN']) {
      const { bodyHtml } = buildOrderSheetHtml({ ...base, shopify: { ...base.shopify, orderNumber: bad } });
      expect(bodyHtml).toContain('<div class="sticker"><div class="sticker-text">');
      expect(bodyHtml).not.toContain('label-barcode');
    }
  });

  it('prints the Deco status under the deco job on an open line', () => {
    const { bodyHtml } = buildOrderSheetHtml(
      order({ items: [line({ id: '1', name: 'Classic Holdall', itemDecoJobId: '227611', procurementStatus: 20 })] }),
    );
    expect(bodyHtml).toContain('Deco Job: 227611');
    expect(bodyHtml).toContain('Status: Awaiting stock');
    expect(bodyHtml.indexOf('Status: Awaiting stock')).toBeGreaterThan(bodyHtml.indexOf('Deco Job: 227611'));
  });

  it('prints no status on a line with no Deco link', () => {
    const { bodyHtml } = buildOrderSheetHtml(order({ items: [line({ id: '1', name: 'Plain Socks' })] }));
    expect(bodyHtml).not.toContain('Status:');
  });
});

describe('fitStickers', () => {
  // The label has 200px of room; the text is `lines` lines tall at whatever size it is set to.
  function label(lines: number): HTMLElement {
    document.body.innerHTML = '<div class="sticker"><div class="sticker-text" style="font-size:17px"></div></div>';
    const sticker = document.querySelector<HTMLElement>('.sticker')!;
    const text = document.querySelector<HTMLElement>('.sticker-text')!;
    Object.defineProperty(sticker, 'clientHeight', { value: 200 });
    Object.defineProperty(text, 'offsetHeight', { get: () => lines * parseFloat(text.style.fontSize) * 1.4 });
    fitStickers(document);
    return text;
  }

  it('leaves a label that fits at full size', () => {
    expect(label(6).style.fontSize).toBe('17px');
  });

  it('shrinks a long one until all of it fits', () => {
    const text = label(11);
    expect(parseFloat(text.style.fontSize)).toBeLessThan(17);
    expect(text.offsetHeight).toBeLessThanOrEqual(200);
  });

  it('never goes too small to read', () => {
    expect(parseFloat(label(40).style.fontSize)).toBeCloseTo(17 * 0.6, 5);
  });
});
