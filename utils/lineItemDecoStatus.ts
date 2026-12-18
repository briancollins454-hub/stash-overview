// One-line Deco status for a Shopify line on the packing sheet. Uses the same
// stage numbers as the Ordered / Received / Produced / Shipped ticks in the
// orders table, so the paper and the screen agree.

export interface LineItemDecoStatusInput {
  itemDecoJobId?: string;
  linkedDecoItemId?: string;
  decoStatus?: string;
  decoReceived?: boolean;
  decoProduced?: boolean;
  decoShipped?: boolean;
  procurementStatus?: number;
  productionStatus?: number;
  shippingStatus?: number;
}

export type LineItemDecoStage = 'shipped' | 'produced' | 'received' | 'ordered' | 'notOrdered';

export const LINE_ITEM_DECO_STAGE_LABEL: Record<LineItemDecoStage, string> = {
  shipped: 'Shipped',
  produced: 'Produced, awaiting shipping',
  received: 'Stock received, awaiting production',
  ordered: 'Awaiting stock',
  notOrdered: 'Not ordered yet',
};

/** The furthest stage the line has reached, or null when the line isn't linked to Deco. */
export function lineItemDecoStage(item: LineItemDecoStatusInput): LineItemDecoStage | null {
  const linked =
    !!item.itemDecoJobId || !!item.linkedDecoItemId || !!item.decoStatus ||
    !!item.procurementStatus || !!item.productionStatus || !!item.shippingStatus ||
    !!item.decoReceived || !!item.decoProduced || !!item.decoShipped;
  if (!linked) return null;

  const shipping = item.shippingStatus || (item.decoShipped ? 80 : 0);
  const production = item.productionStatus || (item.decoProduced ? 80 : 0);
  const received = item.procurementStatus || (item.decoReceived ? 60 : 0);
  const ordered = item.procurementStatus || (item.decoStatus ? 60 : 0);

  if (shipping >= 80) return 'shipped';
  if (production >= 80) return 'produced';
  if (received >= 60) return 'received';
  if (ordered >= 20) return 'ordered';
  return 'notOrdered';
}

export function lineItemDecoStatusLabel(item: LineItemDecoStatusInput): string | null {
  const stage = lineItemDecoStage(item);
  return stage ? LINE_ITEM_DECO_STAGE_LABEL[stage] : null;
}
