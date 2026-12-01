import { describe, expect, it } from "vitest";
import { barcodeSvg, checkDigit, encodeCode128, encodeEan13, encodeEan8, withCheckDigit } from "../src/barcode";
import type { BarcodeModel } from "../src/barcode";

/** Modules of a model as a bit string ("1" = bar). */
const bitsOf = (m: BarcodeModel): string => {
  const bits = Array<string>(m.width).fill("0");
  for (const [x, w] of m.bars) for (let i = x; i < x + w; i++) bits[i] = "1";
  return bits.join("");
};
const ok = (r: ReturnType<typeof encodeEan13>): BarcodeModel => {
  if (!r.ok) throw new Error(r.message);
  return r.model;
};

// Reference patterns of Code 128 symbols 0..105 as module bit strings (ISO/IEC 15417 table), kept independent of the source's width table.
const C128_BITS =
  `11011001100 11001101100 11001100110 10010011000 10010001100 10001001100 10011001000 10011000100 10001100100 11001001000
11001000100 11000100100 10110011100 10011011100 10011001110 10111001100 10011101100 10011100110 11001110010 11001011100
11001001110 11011100100 11001110100 11101101110 11101001100 11100101100 11100100110 11101100100 11100110100 11100110010
11011011000 11011000110 11000110110 10100011000 10001011000 10001000110 10110001000 10001101000 10001100010 11010001000
11000101000 11000100010 10110111000 10110001110 10001101110 10111011000 10111000110 10001110110 11101110110 11010001110
11000101110 11011101000 11011100010 11011101110 11101011000 11101000110 11100010110 11101101000 11101100010 11100011010
11101111010 11001000010 11110001010 10100110000 10100001100 10010110000 10010000110 10000101100 10000100110 10110010000
10110000100 10011010000 10011000010 10000110100 10000110010 11000010010 11001010000 11110111010 11000010100 10001111010
10100111100 10010111100 10010011110 10111100100 10011110100 10011110010 11110100100 11110010100 11110010010 11011011110
11011110110 11110110110 10101111000 10100011110 10001011110 10111101000 10111100010 11110101000 11110100010 10111011110
10111101110 11101011110 11110101110 11010000100 11010010000 11010011100`
    .trim()
    .split(/\s+/);
const STOP = "1100011101011";

/** Decodes a Code 128 model back to symbol values; throws on a chunk that is not a symbol. */
function decode128(m: BarcodeModel): number[] {
  const bits = bitsOf(m);
  expect(bits.endsWith(STOP)).toBe(true);
  const body = bits.slice(0, -STOP.length);
  const out: number[] = [];
  for (let i = 0; i < body.length; i += 11) {
    const v = C128_BITS.indexOf(body.slice(i, i + 11));
    if (v < 0) throw new Error(`no symbol at module ${i}`);
    out.push(v);
  }
  return [...out, 106];
}

/** Reads a Code 128 symbol sequence back to text (sets B and C), checking start, switches and the check symbol. */
function text128(syms: number[]): string {
  const [start, ...rest] = syms;
  let set: "B" | "C" = start === 105 ? "C" : "B";
  expect([104, 105]).toContain(start);
  const stop = rest.pop();
  const check = rest.pop() as number;
  expect(stop).toBe(106);
  expect(syms.slice(0, -2).reduce((sum, v, i) => sum + (i === 0 ? v : v * i), 0) % 103).toBe(check);
  let out = "";
  for (const v of rest) {
    if (set === "B" && v === 99) set = "C";
    else if (set === "C" && v === 100) set = "B";
    else out += set === "B" ? String.fromCharCode(v + 32) : String(v).padStart(2, "0");
  }
  return out;
}

describe("Code 128 round trip", () => {
  it("every printable ASCII character, alone and in a run", () => {
    const all = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
    for (const c of all) expect(text128(decode128(ok(encodeCode128(c))))).toBe(c);
    const text = all.join("");
    expect(text128(decode128(ok(encodeCode128(text))))).toBe(text);
  });

  it("every digit pair 00 to 99, as a run and mixed with text", () => {
    const pairs = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, "0"));
    for (const p of pairs) {
      expect(text128(decode128(ok(encodeCode128(p + p))))).toBe(p + p);
      expect(text128(decode128(ok(encodeCode128("x" + p + p + "y"))))).toBe("x" + p + p + "y");
    }
    const all = pairs.join("");
    expect(text128(decode128(ok(encodeCode128(all))))).toBe(all);
    expect(text128(decode128(ok(encodeCode128(all + "7"))))).toBe(all + "7");
  });
});

describe("check digits", () => {
  it("computes and appends", () => {
    expect(checkDigit("400638133393")).toBe("1");
    expect(checkDigit("5512345")).toBe("7");
    expect(withCheckDigit("400638133393")).toBe("4006381333931");
    expect(withCheckDigit("5512345")).toBe("55123457");
    expect(withCheckDigit("123")).toBeNull();
    expect(withCheckDigit("40063813339x")).toBeNull();
    expect(checkDigit("")).toBeNull();
  });
});

describe("EAN-13", () => {
  it("encodes 4006381333931 like the standard tables", () => {
    const bits = bitsOf(ok(encodeEan13("4006381333931")));
    expect(bits).toBe(
      "10100011010100111010111101111010001001011001101010100001010000101000010111010010000101100110101",
    );
    expect(bits).toHaveLength(95);
  });

  it("encodes 5901234123457 (parity 'LGGLLG')", () => {
    expect(bitsOf(ok(encodeEan13("5901234123457")))).toBe(
      "10100010110100111011001100100110111101001110101010110011011011001000010101110010011101000100101",
    );
  });

  it("has bars as run lengths", () => {
    const m = ok(encodeEan13("4006381333931"));
    expect(m.width).toBe(95);
    expect(m.bars.slice(0, 2)).toEqual([
      [0, 1],
      [2, 1],
    ]);
    expect(m.bars.at(-1)).toEqual([94, 1]);
  });

  it("takes UPC-A (12 digits) as EAN-13 with a leading 0", () => {
    const upc = ok(encodeEan13("036000291452"));
    expect(bitsOf(upc)).toBe(bitsOf(ok(encodeEan13("0036000291452"))));
    expect(upc.text).toBe("0036000291452");
    expect(encodeEan13("036000291453")).toMatchObject({ ok: false, reason: "check-digit" });
  });

  it("ignores spaces and rejects invalid input without throwing", () => {
    expect(encodeEan13("4006381 333931").ok).toBe(true);
    expect(encodeEan13("")).toMatchObject({ ok: false, reason: "empty" });
    expect(encodeEan13("40063813339x1")).toMatchObject({ ok: false, reason: "digits" });
    expect(encodeEan13("40063813339")).toMatchObject({ ok: false, reason: "length" });
    expect(encodeEan13("400638133392")).toMatchObject({ ok: false, reason: "check-digit" });
    expect(encodeEan13("4006381333932")).toMatchObject({ ok: false, reason: "check-digit" });
    expect(encodeEan13("55123457")).toMatchObject({ ok: false, reason: "length" });
  });
});

describe("EAN-8", () => {
  it("encodes 55123457", () => {
    const bits = bitsOf(ok(encodeEan8("55123457")));
    expect(bits).toBe("1010110001011000100110010010011010101000010101110010011101000100101");
    expect(bits).toHaveLength(67);
  });

  it("rejects invalid input", () => {
    expect(encodeEan8("55123458")).toMatchObject({ ok: false, reason: "check-digit" });
    expect(encodeEan8("5512345")).toMatchObject({ ok: false, reason: "length" });
    expect(encodeEan8("abcdefgh")).toMatchObject({ ok: false, reason: "digits" });
  });
});

describe("Code 128", () => {
  const symbols = (text: string) => decode128(ok(encodeCode128(text)));

  it("uses set B for text, checksum mod 103", () => {
    // 104 + 1x33 + 2x34 + 3x35 = 310 = 1 mod 103
    expect(symbols("ABC")).toEqual([104, 33, 34, 35, 1, 106]);
    expect(symbols("Hi")).toEqual([104, 40, 73, (104 + 40 + 2 * 73) % 103, 106]);
  });

  it("uses set C from the start for an even digit run", () => {
    // 105 + 1x12 + 2x34 + 3x56 + 4x78 = 665 = 47 mod 103
    expect(symbols("12345678")).toEqual([105, 12, 34, 56, 78, 47, 106]);
  });

  it("switches to C in the middle and back to B", () => {
    // 104 + 33 + 2x99 + 3x12 + 4x34 = 507 = 95 mod 103
    expect(symbols("A1234")).toEqual([104, 33, 99, 12, 34, 95, 106]);
    expect(symbols("1234A").slice(0, 5)).toEqual([105, 12, 34, 100, 33]);
  });

  it("starts an odd digit run with one digit in B", () => {
    expect(symbols("123456789")).toEqual([104, 17, 99, 23, 45, 67, 89, 98, 106]);
    // 104 + 33 + 2x17 + 3x99 + 4x23 + 5x45 = 785 = 64 mod 103
    expect(symbols("A12345")).toEqual([104, 33, 17, 99, 23, 45, 64, 106]);
  });

  it("keeps short digit runs in B", () => {
    expect(symbols("ab12")).toEqual([104, 65, 66, 17, 18, 12, 106]);
  });

  it("has 11 modules per symbol and 13 for the stop", () => {
    const m = ok(encodeCode128("Hello 123456"));
    expect((m.width - 13) % 11).toBe(0);
    expect(bitsOf(m).startsWith("11010010000")).toBe(true); // start B
  });

  it("rejects empty and non-ASCII text without throwing", () => {
    expect(encodeCode128("")).toMatchObject({ ok: false, reason: "empty" });
    expect(encodeCode128("Käse")).toMatchObject({ ok: false, reason: "charset" });
    expect(encodeCode128("a\tb")).toMatchObject({ ok: false, reason: "charset" });
  });
});

describe("barcodeSvg", () => {
  const attr = (svg: string, name: string) => Number(new RegExp(` ${name}="([\\d.]+)"`).exec(svg)?.[1]);
  const box = (svg: string) => /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg)!.slice(1).map(Number);

  it("renders bars, quiet zone and size", () => {
    const m = ok(encodeEan8("55123457"));
    const svg = barcodeSvg(m, { height: 40, quiet: 9, moduleWidth: 3 });
    expect(
      svg.startsWith(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 85 13.333333333333334" width="255" height="40"',
      ),
    ).toBe(true);
    expect(svg).toContain("M9 0h1v13.333333333333334h-1z");
    expect(svg.match(/M/g)).toHaveLength(m.bars.length);
    expect(svg).toContain('shape-rendering="crispEdges"');
    expect(svg.endsWith("</svg>")).toBe(true);
  });

  it("keeps the aspect ratio of viewBox and size, so moduleWidth really widens the bars", () => {
    const m = ok(encodeEan13("4006381333931"));
    for (const [moduleWidth, height] of [
      [1, 50],
      [2, 60],
      [3, 45],
      [1.5, 30],
    ]) {
      const svg = barcodeSvg(m, { moduleWidth, height });
      const [vw, vh] = box(svg);
      expect(attr(svg, "width") / attr(svg, "height")).toBeCloseTo(vw / vh, 6);
      expect(attr(svg, "width")).toBeCloseTo(vw * moduleWidth, 6);
      expect(attr(svg, "height")).toBeCloseTo(height, 6);
    }
  });

  it("uses the quiet zone of the symbology as a minimum", () => {
    const e13 = ok(encodeEan13("4006381333931"));
    expect(e13.quiet).toEqual({ left: 11, right: 7 });
    expect(box(barcodeSvg(e13, { quiet: 0 }))[0]).toBe(95 + 18);
    expect(box(barcodeSvg(e13, { quiet: 12 }))[0]).toBe(95 + 24);
    expect(ok(encodeEan8("55123457")).quiet).toEqual({ left: 7, right: 7 });
    const c128 = ok(encodeCode128("AB"));
    expect(c128.quiet).toEqual({ left: 10, right: 10 });
    expect(box(barcodeSvg(c128))[0]).toBe(c128.width + 20);
  });

  it("has sane defaults and ignores unsafe colours", () => {
    const m = { width: 3, bars: [[0, 1]] as [number, number][], quiet: { left: 1, right: 1 }, text: "x" };
    const svg = barcodeSvg(m);
    expect(svg).toContain('viewBox="0 0 5 30"');
    expect(svg).toContain('fill="#000"');
    const odd = barcodeSvg(m, { color: 'red" onload="x', background: "url(#a)" });
    expect(odd).toContain('fill="#000"');
    expect(odd).toContain('fill="#fff"');
    const themed = barcodeSvg(m, { color: "var(--text-normal)", background: "#FFFFFF" });
    expect(themed).toContain('fill="var(--text-normal)"');
    expect(themed).toContain('fill="#FFFFFF"');
  });

  it("adds an escaped title and the text below the bars", () => {
    const m = ok(encodeCode128("a<b&c"));
    const svg = barcodeSvg(m, { title: 'Code "x" <1>', showText: true });
    expect(svg).toContain("<title>Code &quot;x&quot; &lt;1&gt;</title>");
    expect(svg).toContain('aria-label="Code &quot;x&quot; &lt;1&gt;"');
    expect(svg).toContain(">a&lt;b&amp;c</text>");
    expect(box(svg)[1]).toBeGreaterThan(box(barcodeSvg(m))[1]);
    expect(barcodeSvg(m)).not.toContain("<text");
    expect(barcodeSvg(m)).not.toContain("<title>");
  });
});
