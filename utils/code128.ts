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
  /** Turn it on its side, to run up the edge of a label. Same bars, same size. */
  vertical?: boolean;
  className?: string;
}

/** An SVG barcode holding exactly `text`, or '' when there is nothing to encode. */
export function code128Svg(text: string, options: Code128SvgOptions = {}): string {
  const modules = code128Modules(text);
  if (!modules) return '';
  const moduleWidth = options.moduleWidth ?? 2;
  const height = options.height ?? 44;
  const quiet = options.quietZoneModules ?? 10;
  const vertical = options.vertical === true;
  const length = (modules.length + quiet * 2) * moduleWidth;
  const width = vertical ? height : length;
  const tall = vertical ? length : height;

  let rects = '';
  let i = 0;
  while (i < modules.length) {
    if (modules[i] !== '1') { i++; continue; }
    let run = 1;
    while (modules[i + run] === '1') run++;
    const at = (quiet + i) * moduleWidth;
    const thick = run * moduleWidth;
    rects += vertical
      ? '<rect x="0" y="' + at + '" width="' + width + '" height="' + thick + '"/>'
      : '<rect x="' + at + '" y="0" width="' + thick + '" height="' + height + '"/>';
    i += run;
  }

  return (
    '<svg class="' + (options.className ?? 'order-barcode') + '" xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + tall +
    '" viewBox="0 0 ' + width + ' ' + tall + '" shape-rendering="crispEdges" role="img" aria-label="Order barcode">' +
    '<rect x="0" y="0" width="' + width + '" height="' + tall + '" fill="#fff"/>' +
    '<g fill="#000">' + rects + '</g></svg>'
  );
}
