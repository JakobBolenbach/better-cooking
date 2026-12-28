// How large a barcode or QR code is drawn on the full screen of a card (#715): a whole number of CSS px per module, so
// every bar edge is crisp. The quiet zones are part of the module count. No DOM; src/ui/useCardSize.ts measures the space.
// Tested in tests/cardSize.test.ts.

/** Height of the bars in modules: tall bars scan better than the usual proportion. */
export const BAR_MODULES = 60;
/** The bar height that wider modules must not cost. */
const BAR_MIN_MODULES = 40;
/** Below this many px per module a whole number would give away too much width: the code fills the space instead. */
const MIN_PX = 2;
/** The widest module on a phone in landscape. */
const PHONE_PX = 4;
const BAR_MAX_WIDTH = 640;
const QR_MAX_SIDE = 560;

export interface Space {
  /** Free px for the code (without the number under it). */
  width: number;
  height: number;
  /** Modules across, quiet zones included. */
  modules: number;
}

/** px per module and height of the bars in px. `side`: the header stands beside the code (a phone in landscape). */
export function barSize(s: Space & { side: boolean }): { module: number; bar: number } {
  const fit = Math.min(s.width, BAR_MAX_WIDTH) / s.modules;
  const cap = s.side ? PHONE_PX : Math.max(PHONE_PX, Math.floor(fit));
  const whole = Math.min(Math.floor(fit), cap, Math.floor(s.height / BAR_MIN_MODULES));
  const module = whole >= MIN_PX ? whole : Math.min(fit, s.height / BAR_MIN_MODULES);
  return { module, bar: Math.floor(Math.min(BAR_MODULES * module, s.height)) };
}

/** px per module of a QR code, which is square. */
export function qrSize(s: Space): number {
  const fit = Math.min(s.width, s.height, QR_MAX_SIDE) / s.modules;
  return fit >= MIN_PX ? Math.floor(fit) : fit;
}
