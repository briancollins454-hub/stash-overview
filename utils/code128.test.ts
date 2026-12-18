import { describe, expect, it } from 'vitest';
import { code128Modules, code128Svg } from './code128';

describe('code128', () => {
  it('encodes an order number with the Code 128 stop pattern and no stray characters', () => {
    const bars = code128Modules('58647');
    expect(bars).toMatch(/^[01]+$/);
    // Every Code 128 symbol ends with the 13-module stop pattern.
    expect(bars.endsWith('1100011101011')).toBe(true);
  });

  it('gives different bars for different order numbers', () => {
    expect(code128Modules('58647')).not.toBe(code128Modules('58648'));
  });

  it('draws an SVG with a blank margin either side of the bars', () => {
    const bars = code128Modules('58647');
    const svg = code128Svg('58647', { moduleWidth: 2, height: 44, quietZoneModules: 10 });
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('width="' + (bars.length + 20) * 2 + '"');
    // First bar starts after the 10-module margin.
    expect(svg).toContain('<rect x="20" y="0"');
  });

  it('returns nothing for an empty value', () => {
    expect(code128Svg('')).toBe('');
    expect(code128Svg('   ')).toBe('');
  });
});
