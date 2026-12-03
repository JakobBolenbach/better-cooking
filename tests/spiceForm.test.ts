// Self-written product titles; no real retailer data. The form suffix of a spice compound (src/spiceForm.ts).
import { describe, expect, it } from "vitest";
import { prepareItem, prepareProduct, scoreProduct } from "../src/productMatch";
import { splitSpiceForm } from "../src/spiceForm";

const hit = (item: string, title: string): boolean =>
  scoreProduct(prepareItem(item), prepareProduct({ title })) !== null;

describe("splitSpiceForm", () => {
  it("splits the three forms behind a listed spice head", () => {
    expect(splitSpiceForm("paprikapulver")).toEqual({ head: "paprika", form: "pulver" });
    expect(splitSpiceForm("chiliflock")).toEqual({ head: "chili", form: "flock" });
    expect(splitSpiceForm("pimentkorner")).toEqual({ head: "piment", form: "korner" });
  });
  it("leaves names of their own and unlisted heads whole", () => {
    for (const w of [
      "backpulver",
      "haferflock",
      "kokosflock",
      "kakaopulver",
      "salzflock",
      "senfpulver",
      "ingwerpulver",
      "zwiebelpulver",
    ])
      expect(splitSpiceForm(w)).toBeUndefined();
  });
});

describe("spice compound with a form suffix", () => {
  it.each([
    ["Paprikapulver edelsüß", "Paprika Edelsüß 50 g"],
    ["Paprikapulver", "Paprika Edelsüß 50 g"],
    ["Chiliflocken", "Chiliflocken 40 g"],
    ["Chiliflocken", "Chili Cayenne 40 g"],
    ["Korianderpulver", "Koriander Pulver 30 g"],
    ["Zimtpulver", "Zimt gemahlen 40 g"],
    ["Pimentkörner", "Piment ganz 30 g"],
  ])("%s meets %s", (item, title) => expect(hit(item, title)).toBe(true));

  it("scores a product with the form word higher", () => {
    const item = prepareItem("Paprikapulver");
    const plain = scoreProduct(item, prepareProduct({ title: "Paprika Edelsüß 50 g" }));
    const form = scoreProduct(item, prepareProduct({ title: "Paprika Pulver 50 g" }));
    expect(plain).not.toBeNull();
    expect(form).toBeGreaterThan(plain as number);
  });

  it.each([
    ["Paprikapulver", "Paprikamark 200 g"],
    ["Paprikapulver", "Paprika rot 2 Stück"],
    ["Korianderpulver", "Koriander Bund"],
    ["Chiliflocken", "Chili con Carne 400 g"],
    ["Chiliflocken", "Chili rot 100 g"],
    ["Zimtpulver", "Weihnachtsstollen 500 g"],
    ["Zimtpulver", "Zimtschnecken 4 Stück"],
  ])("%s does not meet %s", (item, title) => expect(hit(item, title)).toBe(false));

  it("keeps proper names whole", () => {
    expect(hit("Backpulver", "Backpulver 6 x 15 g")).toBe(true);
    expect(hit("Haferflocken", "Haferflocken zart 500 g")).toBe(true);
    expect(hit("Haferflocken", "Hafer 500 g")).toBe(false);
    expect(prepareItem("Haferflocken").spice).toBeUndefined();
  });

  it("leaves the plain spice unchanged", () => {
    expect(prepareItem("Paprika edelsüß").spice).toBeUndefined();
    expect(hit("Zimt", "Zimt gemahlen 40 g")).toBe(true);
  });
});
