import { describe, expect, it } from "vitest";
import { hasBoth, numberProblem, showCard } from "../src/cardShow";
import type { Card } from "../src/cardsNote";

const c = (o: Partial<Card>): Card => ({ name: "K", number: "", type: "", photo: "", ...o });

describe("showCard", () => {
  it("makes a barcode of a good number, with the number as text", () => {
    const r = showCard(c({ type: "ean13", number: "4006381333931" }));
    expect(r.kind).toBe("barcode");
    if (r.kind === "barcode") expect(r.number).toBe("4006381333931");
    expect(showCard(c({ type: "ean8", number: "73513537" })).kind).toBe("barcode");
    expect(showCard(c({ type: "code128", number: "AB-12 34" })).kind).toBe("barcode");
  });

  it("shows a number that does not fit the type at once, with the reason", () => {
    expect(showCard(c({ type: "ean13", number: "4006381333932" }))).toEqual({
      kind: "invalid",
      reason: "check-digit",
      number: "4006381333932",
    });
    expect(showCard(c({ type: "ean13", number: "123" }))).toEqual({ kind: "invalid", reason: "length", number: "123" });
  });

  it("shows the photo of a card without a number, or on request; the app text for an app", () => {
    expect(showCard(c({ photo: "a.png" }))).toEqual({ kind: "photo", photo: "a.png" });
    const both = c({ type: "code128", number: "1234", photo: "a.png" });
    expect(showCard(both).kind).toBe("barcode");
    expect(showCard(both, { photo: true }).kind).toBe("photo");
    expect(hasBoth(both)).toBe(true);
    expect(showCard(c({ type: "app", number: "1", photo: "a.png" }))).toEqual({ kind: "app" });
    expect(hasBoth(c({ type: "app", number: "1", photo: "a.png" }))).toBe(false);
  });

  it("shows a number without a type as text, and nothing for an empty card", () => {
    expect(showCard(c({ number: " 55 " }))).toEqual({ kind: "number", number: "55" });
    expect(showCard(c({}))).toEqual({ kind: "empty" });
  });
});

describe("numberProblem", () => {
  it("is null where nothing can be checked", () => {
    expect(numberProblem("app", "x")).toBeNull();
    expect(numberProblem("", "x")).toBeNull();
    expect(numberProblem("ean13", "")).toBeNull();
    expect(numberProblem("ean13", "4006381333931")).toBeNull();
    expect(numberProblem("ean13", "4006381333930")).toBe("check-digit");
  });
});

describe("QR cards (#413)", () => {
  it("makes a QR code of the content, and shows a text too long for one with the reason", () => {
    const r = showCard(c({ type: "qr", number: " LP-0000-1111-2222 " }));
    expect(r.kind).toBe("qr");
    if (r.kind === "qr") expect(r.text).toBe("LP-0000-1111-2222");
    const long = "x".repeat(5000);
    expect(showCard(c({ type: "qr", number: long }))).toEqual({ kind: "invalid", reason: "qr-long", number: long });
    expect(numberProblem("qr", long)).toBe("qr-long");
    expect(numberProblem("qr", "LP-1")).toBeNull();
  });
});
