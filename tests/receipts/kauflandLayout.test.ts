import { describe, expect, it } from "vitest";
import { readKaufland } from "../../src/receipts/kauflandLayout";
import { readReceiptText } from "../../src/receipts/readReceipt";
import { linesFromItems, linesFromText } from "../../src/receipts/textLines";
import { checkValue, difference, vatMismatches } from "../../src/receipts/sumCheck";
import type { TextItem } from "../../src/chains/types";
import type { Receipt } from "../../src/receipts/types";
import { KAUFLAND_BON, KAUFLAND_BON_MISSING_LINE, KAUFLAND_BON_PLAIN, PENNY_BON, REWE_BON } from "./fixtures";

function read(text: string): Receipt {
  const r = readKaufland(linesFromText(text));
  if (!r.ok) throw new Error(`not read: ${r.reason}`);
  return r.receipt;
}

describe("Kaufland layout", () => {
  it("reads chain, date with a two-digit year, time, total and payment", () => {
    const r = read(KAUFLAND_BON);
    expect([r.chain, r.date, r.time, r.totalCents, r.payment]).toEqual([
      "Kaufland",
      "2026-12-04",
      "12:34",
      634,
      ["card"],
    ]);
    expect(r.parser).toBe("kaufland@2");
  });

  it("reads the total with and without EUR, the labelled date, the time and cash, and never the change", () => {
    const r = read(KAUFLAND_BON_PLAIN);
    expect([r.date, r.time, r.totalCents, r.payment]).toEqual(["2026-12-05", "08:15", 358, ["cash"]]);
    expect(r.lines.map((l) => [l.name, l.totalCents, l.vat])).toEqual([
      ["Milch 1,5%", 109, undefined],
      ["Brot", 249, undefined],
    ]);
  });

  it("attaches Mengenrabatt below an item to it: the total is the printed amount less the discount, the kind is offer", () => {
    const oat = read(KAUFLAND_BON).lines[0];
    expect(oat).toMatchObject({ name: "Haferdrink", qty: 2, unit: "Stk", unitCents: 129, discountCents: -40 });
    expect(oat.totalCents).toBe(258 - 40);
    expect(oat.kind).toBe("offer");
  });

  it("reads a weight line onto the item above, and keeps a deposit and a returned deposit as rows of their own", () => {
    const lines = read(KAUFLAND_BON).lines;
    expect(lines[1]).toMatchObject({
      name: "Bananen",
      qty: 0.792,
      unit: "kg",
      unitCents: 249,
      totalCents: 197,
      vat: "B",
    });
    expect(lines.filter((l) => l.depositCents !== undefined).map((l) => [l.name, l.depositCents])).toEqual([
      ["Pfand", 25],
      ["Leergutbon", -25],
    ]);
  });

  it("adds up to the printed total and the tax table with the definition of the sum check", () => {
    const r = read(KAUFLAND_BON);
    expect(difference(r)).toBe(0);
    expect(checkValue(r)).toBe("ok");
    expect(vatMismatches(r)).toEqual([]);
  });

  it("shows the difference when a line is missing", () => {
    const r = read(KAUFLAND_BON_MISSING_LINE);
    expect(checkValue(r)).toBe("-2.19");
    expect(vatMismatches(r)).toEqual(["B"]);
  });

  it("never takes the card number, the TSE data or the address", () => {
    const text = JSON.stringify(read(KAUFLAND_BON));
    for (const secret of [
      "0000000000000",
      "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
      "Beispielstadt",
      "Musterweg",
      "Kasse",
      "Kartenzahlung",
    ])
      expect(text).not.toContain(secret);
  });

  it("refuses the bon of another chain, a bon without a total and no lines", () => {
    expect(readKaufland(linesFromText(REWE_BON))).toEqual({ ok: false, reason: "layout" });
    expect(readKaufland(linesFromText(KAUFLAND_BON.replace(/Summe.*\n/, "")))).toEqual({ ok: false, reason: "total" });
    expect(readKaufland([])).toEqual({ ok: false, reason: "empty" });
  });

  it("is found by the import next to REWE and Penny, and does not take their bons", () => {
    const k = readReceiptText(KAUFLAND_BON);
    expect(k.ok && k.receipt.chain).toBe("Kaufland");
    const p = readReceiptText(PENNY_BON);
    expect(p.ok && p.receipt.chain).toBe("Penny");
  });

  const bon = (body: string, total: string) =>
    `Kaufland\nMusterweg 5\n${body}\nSumme EUR ${total}\nKartenzahlung EUR ${total}\n04.12.26 12:34 Bon-Nr 0000\n`;

  it("reads the quantity line under a deposit or a returned deposit onto it, never as an item of its own", () => {
    const r = read(
      bon("Mineralwasser 6 x 0,69 4,14 B\nPfand 1,50 A\n  6 x 0,25\nLeergut -1,00 A\n  4 x -0,25", "4,64"),
    );
    expect(r.lines.map((l) => l.name)).toEqual(["Mineralwasser 6 x 0,69", "Pfand", "Leergut"]);
    expect(r.lines[1]).toMatchObject({ depositCents: 150, qty: 6, unitCents: 25 });
    expect(r.lines[2]).toMatchObject({ depositCents: -100, qty: 4, unitCents: -25 });
    expect(difference(r)).toBe(0);
  });

  it("does not read a quantity or weight line without an item above it as an item", () => {
    const r = read(bon("  3 x 0,50\n  0,500 kg x 2,00 EUR/kg\nBrot 2,00 B", "2,00"));
    expect(r.lines.map((l) => l.name)).toEqual(["Brot"]);
  });

  it("attaches a percent discount below an item to it (Kaufland prints it per item), a staff discount stays a row of its own", () => {
    const r = read(bon("Joghurt 2,00 B\n30% Rabatt -0,60\nMitarbeiterrabatt 5% -0,10", "1,30"));
    expect(r.lines[0]).toMatchObject({ name: "Joghurt", discountCents: -60, totalCents: 140, kind: "offer" });
    expect(r.lines[1]).toMatchObject({ name: "Mitarbeiterrabatt 5%", totalCents: -10, kind: "" });
    expect(difference(r)).toBe(0);
  });

  it("keeps an unknown negative line right before Summe as a row of its own, not the last item's discount", () => {
    const r = read(bon("Brot 2,00 B\nKaufland Card Coupon -0,50", "1,50"));
    expect(r.lines[0]).toMatchObject({ name: "Brot", totalCents: 200, kind: "" });
    expect(r.lines[0].discountCents).toBeUndefined();
    expect(r.lines[1]).toMatchObject({ name: "Kaufland Card Coupon", totalCents: -50, kind: "" });
    expect(difference(r)).toBe(0);
  });

  it("takes the line with date and time as the purchase date, not a validity date before it", () => {
    const text = bon("Brot 2,00 B", "2,00").replace(
      "04.12.26 12:34 Bon-Nr 0000",
      "Coupon gueltig bis 31.12.26\n04.12.26 12:34 Bon-Nr 0000",
    );
    expect(read(text).date).toBe("2026-12-04");
  });

  it("ignores a date with an impossible day or month", () => {
    const text = bon("Brot 2,00 B", "2,00").replace("04.12.26 12:34", "Nr 45.13.26\n04.12.26 12:34");
    expect(read(text).date).toBe("2026-12-04");
  });

  it.each(["5% Mitarbeiterrabatt -0,10", "10 % Bonrabatt -0,10", "Rabatt Kaufland Card -0,10", "Rabattcoupon -0,10"])(
    "keeps %s as a row of its own, even right below an item",
    (negative) => {
      const r = read(bon(`Brot 2,00 B\n${negative}`, "1,90"));
      expect(r.lines).toHaveLength(2);
      expect(r.lines[0].discountCents).toBeUndefined();
      expect(r.lines[1]).toMatchObject({ totalCents: -10, kind: "" });
      expect(difference(r)).toBe(0);
    },
  );

  it("does not take a Ablaufdatum line after Summe for the date of the bon", () => {
    const text = `${bon("Brot 2,00 B", "2,00")}Coupon Ablaufdatum 31.12.26\n`;
    expect(read(text)).toMatchObject({ date: "2026-12-04", time: "12:34" });
  });

  it("does not make a card number line or a 0,00 line before Summe an item", () => {
    const r = read(
      bon("Brot 2,00 B\nKaufland Card 0000000000000 0,00\nK-Card Nr 1234567890123 -1,20\nGutschein 0,00", "2,00"),
    );
    expect(r.lines.map((l) => l.name)).toEqual(["Brot"]);
    expect(JSON.stringify(r)).not.toMatch(/\d{8}/);
    expect(difference(r)).toBe(0);
  });

  it.each(["Summe € 2,00", "SUMME EUR 2,00", "Summe 2,00"])("reads %s as the total", (total) => {
    const text = bon("Brot 2,00 B", "2,00").replace(/Summe EUR 2,00/, total);
    expect(read(text).totalCents).toBe(200);
  });

  it.each([
    ["Geg. Girocard EUR 2,00", ["card"]],
    ["Geg. Bar € 2,00", ["cash"]],
    ["Kreditkarte EUR 2,00", ["card"]],
    ["EC-Cash EUR 2,00", ["card"]],
    ["Bar EUR 2,00", ["cash"]],
  ])("reads the payment line %s", (line, payment) => {
    const text = bon("Brot 2,00 B", "2,00").replace("Kartenzahlung EUR 2,00", line);
    expect(read(text).payment).toEqual(payment);
  });

  it.each([
    "Rückgeld BAR EUR 1,00",
    "Ihr Bonus-Guthaben EUR 1,50",
    "Geg. Bonus-Punkte EUR 1,50",
    "Gutschein für Sie EUR 5,00",
  ])("reads %s as no payment", (line) => {
    const text = bon("Brot 2,00 B", "2,00").replace("Kartenzahlung EUR 2,00", `Kartenzahlung EUR 2,00\n${line}`);
    expect(read(text).payment).toEqual(["card"]);
  });

  it("reads the gross amount of a tax row whatever the column order, with its sign", () => {
    const text = bon("Brot 2,00 B", "2,00").replace(
      "04.12.26 12:34",
      "B = 7,0% 2,00 1,87 0,13\nA = 19,0% -2,52 -0,48 -3,00\n04.12.26 12:34",
    );
    expect(read(text).vatTable).toEqual([
      { vat: "B", grossCents: 200 },
      { vat: "A", grossCents: -300 },
    ]);
  });
});

/** One printed row of a monospace PDF as text items: [text, x, width] per item, at height y. */
const row = (y: number, ...cells: [string, number, number][]): TextItem[] =>
  cells.map(([str, x, width]) => ({ str, x, y, width, height: 8, fontName: "mono", page: 1 }));

/** An invented bon of the shapes of a real digital Kaufland bon (words of a name are separate items). */
const realShape = (): TextItem[][] => [
  [
    ...row(10, ["Kaufland", 17, 60]),
    ...row(20, ["Preis", 286, 30], ["EUR", 338, 20]),
    ...row(30, ["Butter", 17, 36], ["Kerrygold", 62, 54], ["2,29", 300, 24], ["A", 355, 6]),
    ...row(
      40,
      ["Apfelsaft", 17, 54],
      ["2", 164, 6],
      ["*", 182, 6],
      ["1,49", 199, 24],
      ["2,98", 303, 24],
      ["A", 355, 6],
    ),
    ...row(50, ["Sprudel", 17, 42], ["klar", 68, 24]),
    ...row(60, ["6", 26, 6], ["*", 44, 6], ["0,59", 62, 24], ["3,54", 303, 24], ["A", 355, 6]),
    ...row(
      70,
      ["Möhren", 17, 36],
      ["kg", 87, 12],
      ["0,512", 164, 30],
      ["kg", 216, 12],
      ["0,61", 306, 24],
      ["B", 355, 6],
    ),
    ...row(80, ["Mengenrabatt", 17, 72], ["-0,20", 300, 30], ["B", 355, 6]),
    ...row(90, ["Summe", 17, 30], ["9,22", 300, 24]),
    ...row(100, ["Kartenzahlung", 17, 78], ["9,22", 300, 24]),
    ...row(110, ["09.12.26", 17, 48], ["12:34", 80, 30]),
  ],
];

describe("Kaufland layout, shapes of a real bon", () => {
  const lines = (): Receipt["lines"] => {
    const r = readKaufland(linesFromItems(realShape()));
    if (!r.ok) throw new Error(r.reason);
    return r.receipt.lines;
  };

  it("keeps a plain item and reads single spaces in names", () => {
    expect(lines()[0]).toMatchObject({ name: "Butter Kerrygold", totalCents: 229, vat: "A" });
  });

  it("reads the quantity of an item line `Apfelsaft 2 * 1,49 2,98 A`", () => {
    expect(lines()[1]).toMatchObject({ name: "Apfelsaft", qty: 2, unit: "Stk", unitCents: 149, totalCents: 298 });
  });

  it("joins a name-only line with the quantity line under it", () => {
    expect(lines()[2]).toMatchObject({ name: "Sprudel klar", qty: 6, unit: "Stk", unitCents: 59, totalCents: 354 });
  });

  it("reads a weight line `Möhren kg 0,512 kg 0,61 B` with no unit price, and attaches the discount below", () => {
    const l = lines()[3];
    expect(l).toMatchObject({ name: "Möhren", qty: 0.512, unit: "kg", vat: "B", discountCents: -20, totalCents: 41 });
    expect(l.unitCents).toBeUndefined();
  });

  it("has four items and adds up to the total", () => {
    const r = readKaufland(linesFromItems(realShape()));
    expect(r.ok && r.receipt.lines).toHaveLength(4);
    expect(r.ok && difference(r.receipt)).toBe(0);
  });

  it("leaves a name-only line that no quantity line follows unread", () => {
    const r = read(
      ["KAUFLAND", "Sprudel klar", "Brot 2,00 B", "Summe 2,00", "Kartenzahlung EUR 2,00", "09.12.26 12:34"].join("\n"),
    );
    expect(r.lines.map((l) => l.name)).toEqual(["Brot"]);
  });
});

describe("Kaufland layout, quantity shapes that must not be read", () => {
  const bonOf = (...body: string[]) =>
    read(["KAUFLAND", ...body, "Summe 9,00", "Kartenzahlung EUR 9,00", "09.12.26 12:34"].join("\n"));

  it.each([
    ["the column header", "Preis EUR"],
    ["a separator", "-----"],
    ["an old weight line", "0,500 kg x 2,00 EUR/kg"],
    ["an old quantity line", "3 x 0,50"],
    ["a tax table heading", "Steuer % Brutto Netto Steuer"],
  ])("does not take %s as the name of a quantity line", (_what, above) => {
    const r = bonOf("Brot 5,46 B", above, "6 * 0,59 3,54 A");
    expect(r.lines.map((l) => l.name)).not.toContain(above);
    expect(r.lines.some((l) => l.qty === 6)).toBe(false);
  });

  it("does not take a line that was an item as the name of a quantity line", () => {
    const r = bonOf("Brot 5,46 B", "6 * 0,59 3,54 A");
    expect(r.lines.map((l) => l.name)).toEqual(["Brot", "6 * 0,59"]);
  });

  it("keeps the name when quantity times unit price is not the printed amount", () => {
    expect(bonOf("Wasser 6 * 1,50 3,49 A").lines[0]).toMatchObject({ name: "Wasser 6 * 1,50", totalCents: 349 });
    const r = bonOf("Sprudel klar", "6 * 0,59 3,55 A");
    expect(r.lines.map((l) => l.name)).toEqual(["6 * 0,59"]);
  });

  it("does not accept a lower case tax class letter in a quantity shape", () => {
    expect(bonOf("Brot 2,00 B", "Apfelsaft 2 * 1,49 2,98 a").lines.some((l) => l.qty === 2)).toBe(false);
  });

  it("reads a weight with a capital K, and no weight of 0", () => {
    expect(bonOf("Möhren Kg 0,512 Kg 0,61 B").lines[0]).toMatchObject({ name: "Möhren", qty: 0.512, unit: "kg" });
    expect(bonOf("Möhren kg 0,000 kg 0,61 B").lines[0].qty).toBeUndefined();
  });

  it("keeps quantity and unit on a deposit read from the item line, as the quantity line under a deposit does", () => {
    const l = bonOf("Pfand 6 * 0,25 1,50 A").lines[0];
    expect(l).toMatchObject({ name: "Pfand", depositCents: 150, qty: 6, unit: "Stk", unitCents: 25 });
    expect(l.totalCents).toBeUndefined();
  });
});
