// How large a barcode or QR code is drawn on the full screen of a card (#715), and whether the name and the cross may
// stand beside it. On a phone in landscape one module is a whole number of device pixels where that is not smaller than
// before, so the bar edges are crisp; elsewhere the code fills the space as before. The quiet zones are part of the module
// count. It also fits the photo of a card, turned on a phone in landscape (#731).
// No DOM; src/ui/useCardSize.ts measures. Tested in tests/cardSize.test.ts and tests/cardZoom.test.ts.

/** A phone in landscape: the height is scarce. */
export const PHONE_LANDSCAPE = "(orientation: landscape) and (max-height: 500px)";
/** Height of the bars in modules: tall bars scan better than the usual proportion. */
export const BAR_MODULES = 60;
/** The bar height that wider modules must not cost. */
const BAR_MIN_MODULES = 40;
/** A snapped module of fewer device pixels would give away too much width. */
const MIN_DEVICE_PX = 2;
/** The widest module (CSS px) on a phone in landscape, unless it was wider before. */
const PHONE_PX = 4;
/** The bars stay at least this high (px) as far as the middle of the screen has the room: a small code beats none. */
const BAR_MIN_PX = 48;
const BAR_MAX_WIDTH = 640;
const QR_MAX_SIDE = 560;
/** The height of the close cross and of the switch, the number with its gap, and the column beside the code. */
const HEAD_PX = 48;
const FOOT_PX = 48;
const UNDER_PX = 80;
const COLUMN_PX = 112;
const COLUMN_GAP_PX = 12;

/** The sizes src/plugin.css lays the full screen out with: they exist here only, the screen hands them to the style sheet. */
export const LAYOUT_VARS = {
  "--rz-kk-kopf": `${HEAD_PX}px`,
  "--rz-kk-fuss": `${FOOT_PX}px`,
  "--rz-kk-unter": `${UNDER_PX}px`,
  "--rz-kk-spalte": `${COLUMN_PX}px`,
  "--rz-kk-luecke": `${COLUMN_GAP_PX}px`,
  "--rz-kk-strich-max": `${BAR_MAX_WIDTH}px`,
  "--rz-kk-qr-max": `${QR_MAX_SIDE}px`,
};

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
  /** Height of the whole middle of the screen, number included: no minimum size goes beyond it. */
  middle: number;
  screen: Screen;
  /** Modules across, quiet zones included. */
  modules: number;
  phone: boolean;
  /** Device pixels per CSS px. */
  dpr: number;
}
/** What stands in the middle of the screen; `photo` with its own size in px, `text` for everything that is words. */
export type Content =
  { kind: "barcode" | "qr"; modules: number } | { kind: "photo"; width: number; height: number } | { kind: "text" };

/** The height between header and switch when both stand above and below the code, as before #715. */
const stacked = (s: Screen) => s.height - HEAD_PX - (s.footer ? FOOT_PX : 0);
/** The width left of the column. */
const narrowed = (s: Screen) => s.width - COLUMN_PX - COLUMN_GAP_PX;

/** px per module of the barcode before #715: no size here falls below it. */
function barBefore(s: Screen, modules: number): number {
  const width = Math.min(s.width, BAR_MAX_WIDTH) / modules;
  return Math.max(0, Math.min(width, (stacked(s) - UNDER_PX) / BAR_MODULES));
}

/**
 * Whether the header of a phone in landscape may stand beside the code: only where its column makes nothing smaller than
 * it is with the header above. Words stay below the header: they would only wrap more.
 */
export function headerBeside(screen: Screen, content: Content): boolean {
  switch (content.kind) {
    case "barcode":
      return Math.min(narrowed(screen), BAR_MAX_WIDTH) / content.modules >= barBefore(screen, content.modules);
    case "qr": {
      const side = (width: number, height: number) => Math.min(width, height, QR_MAX_SIDE);
      return side(narrowed(screen), screen.height) >= side(screen.width, stacked(screen));
    }
    case "photo": {
      // As the style sheet shows it: inside the box, never larger than the picture itself.
      const scale = (width: number, height: number) => Math.min(1, width / content.width, height / content.height);
      return scale(narrowed(screen), screen.height) >= scale(screen.width, stacked(screen));
    }
    case "text":
      return false;
  }
}

/**
 * The size the photo of a card takes on the screen (#731): on a phone in landscape a portrait photo is turned by 90 degrees so
 * it uses the long side. Inside the box, never larger than the photo itself.
 */
export function pictureFit(picture: Box, box: Box, phoneLandscape: boolean): Box & { turned: boolean } {
  const turned = phoneLandscape && picture.height > picture.width;
  const shown = turned ? { width: picture.height, height: picture.width } : picture;
  const scale = Math.min(1, box.width / shown.width, box.height / shown.height);
  return { turned, width: shown.width * scale, height: shown.height * scale };
}

/** Down to whole device pixels where that is not smaller than `floor`, else `size` as it is. */
const snap = (size: number, floor: number, dpr: number): number => {
  const device = Math.floor(size * dpr + 1e-6);
  return device >= MIN_DEVICE_PX && device / dpr >= floor - 1e-6 ? device / dpr : size;
};

/** The height for the code: the room, or `min` as far as the middle of the screen has it. */
const atLeast = (c: Code, min: number): number => Math.max(c.room.height, Math.min(min, c.middle), 0);

/** px per module and height of the bars in px. */
export function barSize(c: Code): { module: number; bar: number } {
  const fit = Math.min(c.room.width, BAR_MAX_WIDTH) / c.modules;
  const height = atLeast(c, BAR_MIN_PX);
  const floor = Math.min(barBefore(c.screen, c.modules), fit);
  let size = Math.max(Math.min(fit, height / BAR_MIN_MODULES), floor);
  if (c.phone) size = Math.min(size, Math.max(PHONE_PX, floor));
  const module = snap(size, floor, c.dpr);
  return { module, bar: Math.floor(Math.min(BAR_MODULES * module, height)) };
}

/** px per module of a QR code, which is square; 1 px at least as far as the screen has the room. */
export function qrSize(c: Code): number {
  const fit = Math.min(c.room.width, atLeast(c, c.modules), QR_MAX_SIDE) / c.modules;
  const before = Math.min(c.screen.width, stacked(c.screen), QR_MAX_SIDE) / c.modules;
  return snap(fit, Math.min(Math.max(0, before), fit), c.dpr);
}
