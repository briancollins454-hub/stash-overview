import { describe, expect, it } from 'vitest';
import { lineItemDecoStage, lineItemDecoStatusLabel } from './lineItemDecoStatus';

describe('lineItemDecoStatus', () => {
  it('is blank for a line with no Deco link', () => {
    expect(lineItemDecoStage({})).toBeNull();
    expect(lineItemDecoStatusLabel({})).toBeNull();
  });

  it('says not ordered when the line is on a job but nothing has happened', () => {
    expect(lineItemDecoStatusLabel({ itemDecoJobId: '227611' })).toBe('Not ordered yet');
  });

  it('says awaiting stock once ordered but not received', () => {
    expect(lineItemDecoStatusLabel({ itemDecoJobId: '227611', procurementStatus: 20 })).toBe('Awaiting stock');
    expect(lineItemDecoStatusLabel({ itemDecoJobId: '227611', procurementStatus: 40 })).toBe('Awaiting stock');
  });

  it('says received once stock is in', () => {
    expect(lineItemDecoStatusLabel({ itemDecoJobId: '227611', procurementStatus: 60 })).toBe('Stock received, awaiting production');
    expect(lineItemDecoStatusLabel({ itemDecoJobId: '227611', decoReceived: true })).toBe('Stock received, awaiting production');
  });

  it('says produced, then shipped, taking the furthest stage', () => {
    expect(lineItemDecoStatusLabel({ itemDecoJobId: '1', procurementStatus: 60, productionStatus: 80 })).toBe('Produced, awaiting shipping');
    expect(lineItemDecoStatusLabel({ itemDecoJobId: '1', decoProduced: true })).toBe('Produced, awaiting shipping');
    expect(lineItemDecoStatusLabel({ itemDecoJobId: '1', productionStatus: 80, shippingStatus: 80 })).toBe('Shipped');
  });

  it('does not count a part-produced line as produced', () => {
    expect(lineItemDecoStatusLabel({ itemDecoJobId: '1', procurementStatus: 60, productionStatus: 60 })).toBe('Stock received, awaiting production');
  });
});
