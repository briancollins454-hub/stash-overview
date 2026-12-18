// Code 128 barcode as an inline SVG string, for the printed packing sheet.
// The bar pattern comes from JsBarcode's encoder; the SVG is drawn here so the
// sheet stays a plain HTML string with no canvas or DOM needed.
// @ts-expect-error JsBarcode ships no types for its internal encoders.
import CODE128AutoModule from 'jsbarcode/bin/barcodes/CODE128/CODE128_AUTO.js';

type Encoder = new (data: string, options: Record<string, unknown>) => {
  valid: () => boolean;
  encode: () => { data: string };
};

const CODE128Auto: Encoder = (CODE128AutoModule as { default?: Encoder }).default ?? (CODE128AutoModule as Encoder);

/** The bars as a string of 1s (black) and 0s (white), or '' when the text can't be encoded. */
export function code128Modules(text: string): string {
  const value = (text ?? '').trim();
  if (!value) return '';
  try {
    const encoder = new CODE128Auto(value, {});
    if (!encoder.valid()) return '';
    return encoder.encode().data;
  } catch {
    return '';
  }
}

export interface Code128SvgOptions {
  /** Width of the narrowest bar, in px. */
  moduleWidth?: number;
  /** Height of the bars, in px. */
  height?: number;
  /** Blank space kept either side, in modules. Scanners need at least 10. */
  quietZoneModules?: number;
}

/** An SVG barcode holding exactly `text`, or '' when there is nothing to encode. */
export function code128Svg(text: string, options: Code128SvgOptions = {}): string {
  const modules = code128Modules(text);
  if (!modules) return '';
  const moduleWidth = options.moduleWidth ?? 2;
  const height = options.height ?? 44;
  const quiet = options.quietZoneModules ?? 10;
  const width = (modules.length + quiet * 2) * moduleWidth;

  let rects = '';
  let i = 0;
  while (i < modules.length) {
    if (modules[i] !== '1') { i++; continue; }
    let run = 1;
    while (modules[i + run] === '1') run++;
    rects += '<rect x="' + (quiet + i) * moduleWidth + '" y="0" width="' + run * moduleWidth + '" height="' + height + '"/>';
    i += run;
  }

  return (
    '<svg class="order-barcode" xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
    '" viewBox="0 0 ' + width + ' ' + height + '" shape-rendering="crispEdges" role="img" aria-label="Order barcode">' +
    '<rect x="0" y="0" width="' + width + '" height="' + height + '" fill="#fff"/>' +
    '<g fill="#000">' + rects + '</g></svg>'
  );
}
