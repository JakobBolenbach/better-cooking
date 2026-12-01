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

  it("names the problem of a number that does not fit the type, and offers the number only", () => {
    expect(showCard(c({ type: "ean13", number: "4006381333932" }))).toEqual({ kind: "invalid", reason: "check-digit" });
    expect(showCard(c({ type: "ean13", number: "123" }))).toEqual({ kind: "invalid", reason: "length" });
    expect(showCard(c({ type: "ean13", number: "4006381333932" }), { numberOnly: true })).toEqual({
      kind: "number",
      number: "4006381333932",
    });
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
