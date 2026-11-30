// Barcodes as pure data (issue #238, ADR 0012: not wired into the UI yet). EAN-13, EAN-8 and Code 128 are turned into a list of
// bars (position and width in modules) and rendered as an SVG string. No DOM, no Obsidian, no dependency. Tested in tests/barcode.test.ts.
// QR code is deliberately not part of this file: it needs a library (or a few hundred lines of its own) and is decided later.
// Invalid input never throws; the encoders return { ok: false, reason, message }.

/** Bars of one barcode: [x, width] in modules, from the left edge of the first bar; width is the total module count without quiet zone. */
export interface BarcodeModel {
  width: number;
  bars: [number, number][];
}

export type BarcodeReason = "empty" | "digits" | "length" | "check-digit" | "charset";
export type BarcodeResult = { ok: true; model: BarcodeModel } | { ok: false; reason: BarcodeReason; message: string };

export interface SvgOptions {
  /** Height of the bars in px (default 60). */
  height?: number;
  /** Quiet zone left and right in modules (default 10, the minimum for EAN-13 is 11 on the left, 7 on the right; 10 is a safe common value). */
  quiet?: number;
  /** Width of one module in px (default 2). */
  moduleWidth?: number;
  color?: string;
  background?: string;
}

const fail = (reason: BarcodeReason, message: string): BarcodeResult => ({ ok: false, reason, message });

/** Bit string of modules ("1" = bar) → bars with run lengths. */
function fromBits(bits: string): BarcodeModel {
  const bars: [number, number][] = [];
  let i = 0;
  while (i < bits.length) {
    let j = i;
    while (j < bits.length && bits[j] === bits[i]) j++;
    if (bits[i] === "1") bars.push([i, j - i]);
    i = j;
  }
  return { width: bits.length, bars };
}

/** Element widths ("212222": bar, space, bar, ...) → bit string. */
const widthsToBits = (w: string) => [...w].map((n, i) => (i % 2 === 0 ? "1" : "0").repeat(Number(n))).join("");

// ---- EAN -------------------------------------------------------------------------------------------------------------------

const EAN_L = [
  "0001101",
  "0011001",
  "0010011",
  "0111101",
  "0100011",
  "0110001",
  "0101111",
  "0111011",
  "0110111",
  "0001011",
];
const flip = (s: string) => [...s].map((c) => (c === "1" ? "0" : "1")).join("");
const EAN_R = EAN_L.map(flip);
const EAN_G = EAN_R.map((s) => [...s].reverse().join(""));
/** Left half of EAN-13: L or G code per digit, chosen by the first digit. */
const EAN13_PARITY = [
  "LLLLLL",
  "LLGLGG",
  "LLGGLG",
  "LLGGGL",
  "LGLLGG",
  "LGGLLG",
  "LGGGLL",
  "LGLGLG",
  "LGLGGL",
  "LGGLGL",
];

/** Check digit for the digits before it (7 for EAN-8, 12 for EAN-13); weights 3, 1, 3, ... from the right. null for bad input. */
export function checkDigit(digits: string): string | null {
  if (!/^\d+$/.test(digits)) return null;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) sum += Number(digits[digits.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return String((10 - (sum % 10)) % 10);
}

/** Appends the check digit to 7 (EAN-8) or 12 (EAN-13) digits. null when the input is not 7 or 12 digits. */
export function withCheckDigit(digits: string): string | null {
  if (digits.length !== 7 && digits.length !== 12) return null;
  const c = checkDigit(digits);
  return c === null ? null : digits + c;
}

function checkEan(input: string, length: 8 | 13): BarcodeResult | string {
  const text = input.replace(/\s+/g, "");
  if (!text) return fail("empty", "No digits given.");
  if (!/^\d+$/.test(text)) return fail("digits", "An EAN contains digits only.");
  if (text.length !== length) return fail("length", `An EAN-${length} has ${length} digits, not ${text.length}.`);
  if (checkDigit(text.slice(0, -1)) !== text.slice(-1)) return fail("check-digit", "The check digit does not match.");
  return text;
}

const ean = (s: string, i: number, table: string[]) => table[Number(s[i])];

/** EAN-13 (13 digits with a valid check digit; spaces are ignored). 95 modules. */
export function encodeEan13(input: string): BarcodeResult {
  const text = checkEan(input, 13);
  if (typeof text !== "string") return text;
  const parity = EAN13_PARITY[Number(text[0])];
  let bits = "101";
  for (let i = 0; i < 6; i++) bits += ean(text, i + 1, parity[i] === "L" ? EAN_L : EAN_G);
  bits += "01010";
  for (let i = 7; i < 13; i++) bits += ean(text, i, EAN_R);
  return { ok: true, model: fromBits(bits + "101") };
}

/** EAN-8 (8 digits with a valid check digit; spaces are ignored). 67 modules. */
export function encodeEan8(input: string): BarcodeResult {
  const text = checkEan(input, 8);
  if (typeof text !== "string") return text;
  let bits = "101";
  for (let i = 0; i < 4; i++) bits += ean(text, i, EAN_L);
  bits += "01010";
  for (let i = 4; i < 8; i++) bits += ean(text, i, EAN_R);
  return { ok: true, model: fromBits(bits + "101") };
}

// ---- Code 128 --------------------------------------------------------------------------------------------------------------

/** Element widths of the symbols 0..105 (ISO/IEC 15417); 103 = Start A, 104 = Start B, 105 = Start C. */
const C128 =
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232".split(
    " ",
  );
const C128_STOP = "2331112";
const START_B = 104;
const START_C = 105;
const TO_B = 100;
const TO_C = 99;

/** Symbols that bring the code from the current set (null = at the start) into the wanted set. */
function toSet(want: "B" | "C", have: "B" | "C" | null): number[] {
  if (have === want) return [];
  if (have === null) return [want === "B" ? START_B : START_C];
  return [want === "B" ? TO_B : TO_C];
}

/** Symbol values for a text: set B for characters, set C for runs of at least four digits (an odd run starts with one digit in B). */
function code128Symbols(text: string): number[] {
  const syms: number[] = [];
  let set: "B" | "C" | null = null;
  let i = 0;
  while (i < text.length) {
    const run = (/^\d*/.exec(text.slice(i)) ?? [""])[0].length;
    if (run >= 4) {
      const lead = run % 2; // one digit in B in front of an odd run
      if (lead) {
        syms.push(...toSet("B", set), text.charCodeAt(i) - 32);
        i++;
        set = "B";
      }
      syms.push(...toSet("C", set));
      set = "C";
      for (let n = run - lead; n > 0; n -= 2, i += 2) syms.push(Number(text.slice(i, i + 2)));
      continue;
    }
    syms.push(...toSet("B", set), text.charCodeAt(i) - 32);
    set = "B";
    i++;
  }
  return syms;
}

/** Code 128, set B for text and set C for digit runs of four or more. Printable ASCII (space to ~) only. */
export function encodeCode128(text: string): BarcodeResult {
  if (!text) return fail("empty", "No text given.");
  if (!/^[ -~]+$/.test(text)) return fail("charset", "Code 128 (set B) takes printable ASCII characters only.");
  const syms = code128Symbols(text);
  let check = syms[0];
  for (let i = 1; i < syms.length; i++) check += i * syms[i];
  syms.push(check % 103);
  const bits = syms.map((s) => widthsToBits(C128[s])).join("") + widthsToBits(C128_STOP);
  return { ok: true, model: fromBits(bits) };
}

// ---- SVG -------------------------------------------------------------------------------------------------------------------

/** SVG string for a barcode model: one path with all bars on an opaque background (quiet zone included), scalable via viewBox. */
export function barcodeSvg(model: BarcodeModel, options: SvgOptions = {}): string {
  const { height = 60, quiet = 10, moduleWidth = 2, color = "#000", background = "#fff" } = options;
  const totalModules = model.width + 2 * quiet;
  const path = model.bars.map(([x, w]) => `M${x + quiet} 0h${w}v${height}h-${w}z`).join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalModules} ${height}" width="${totalModules * moduleWidth}" height="${height}" role="img">` +
    `<rect width="${totalModules}" height="${height}" fill="${background}"/><path d="${path}" fill="${color}"/></svg>`
  );
}
