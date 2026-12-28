// How large a barcode or QR code is drawn on the full screen of a card (#715). On a phone in landscape one module is a whole
// number of CSS px where that is not smaller than before, so the bar edges are crisp; elsewhere the code fills the space as
// before. The quiet zones are part of the module count. No DOM; src/ui/useCardSize.ts measures. Tested in tests/cardSize.test.ts.

/** A phone in landscape: the height is scarce. */
export const PHONE_LANDSCAPE = "(orientation: landscape) and (max-height: 500px)";
/** Height of the bars in modules: tall bars scan better than the usual proportion. */
export const BAR_MODULES = 60;
/** The bar height that wider modules must not cost. */
const BAR_MIN_MODULES = 40;
/** A whole number below this would give away too much width. */
const MIN_PX = 2;
/** The widest module on a phone in landscape, unless it was wider before. */
const PHONE_PX = 4;
/** The bars stay at least this high (px), also where the number leaves no room: at the till a small code beats none. */
const BAR_MIN_PX = 48;
const BAR_MAX_WIDTH = 640;
const QR_MAX_SIDE = 560;
/** As in src/plugin.css: the header and the switch above and below the code, the number with its gap, and the column beside. */
const HEAD_PX = 48;
const FOOT_PX = 48;
const UNDER_PX = 80;
const COLUMN_PX = 112;
const COLUMN_GAP_PX = 12;

export interface Box {
  width: number;
  height: number;
}
/** The content box of the full screen, which does not depend on where the header stands. */
export interface Screen extends Box {
  /** Whether the switch between code and photo is there. */
  footer: boolean;
}
export interface Code {
  /** Free px for the code (without the number under it). */
  room: Box;
  screen: Screen;
  /** Modules across, quiet zones included. */
  modules: number;
  phone: boolean;
}

/** The height between header and switch when both stand above and below the code, as before #715. */
const stacked = (s: Screen) => s.height - HEAD_PX - (s.footer ? FOOT_PX : 0);

/** px per module of the barcode before #715: no size here falls below it. */
function barBefore(s: Screen, modules: number): number {
  const width = Math.min(s.width, BAR_MAX_WIDTH) / modules;
  return Math.max(0, Math.min(width, (stacked(s) - UNDER_PX) / BAR_MODULES));
}

/** Whether the header of a phone in landscape may stand beside the code: its column must not make a barcode smaller. */
export function headerBeside(screen: Screen, modules: number | null): boolean {
  if (modules === null) return true;
  const beside = Math.min(screen.width - COLUMN_PX - COLUMN_GAP_PX, BAR_MAX_WIDTH) / modules;
  return beside >= barBefore(screen, modules);
}

/** A whole number of px where that is not smaller than `floor`, else `size` as it is. */
const snap = (size: number, floor: number): number => {
  const whole = Math.floor(size);
  return whole >= MIN_PX && whole >= floor ? whole : size;
};

/** px per module and height of the bars in px. */
export function barSize(c: Code): { module: number; bar: number } {
  const fit = Math.min(c.room.width, BAR_MAX_WIDTH) / c.modules;
  const height = Math.max(c.room.height, BAR_MIN_PX);
  const floor = Math.min(barBefore(c.screen, c.modules), fit);
  let size = Math.max(Math.min(fit, height / BAR_MIN_MODULES), floor);
  if (c.phone) size = Math.min(size, Math.max(PHONE_PX, floor));
  const module = snap(size, floor);
  return { module, bar: Math.floor(Math.min(BAR_MODULES * module, height)) };
}

/** px per module of a QR code, which is square; at least 1 px, so it never disappears. */
export function qrSize(c: Code): number {
  const fit = Math.min(c.room.width, Math.max(c.room.height, c.modules), QR_MAX_SIDE) / c.modules;
  const before = Math.min(c.screen.width, stacked(c.screen), QR_MAX_SIDE) / c.modules;
  return snap(fit, Math.min(Math.max(0, before), fit));
}
