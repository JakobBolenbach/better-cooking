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
    ["Zimtpulver", "Zimt Stollen 750 g"],
    ["Zimtpulver", "Zimt Schnecken 4 Stück"],
    ["Paprikapulver", "Paprika Mark 200 g"],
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

describe("form contrast", () => {
  it.each([
    ["Pfefferkörner", "Pfeffer schwarz gemahlen 50 g"],
    ["Pimentkörner", "Piment gemahlen 30 g"],
    ["Pfefferkörner", "Pfeffer Pulver 50 g"],
    ["Zimtpulver", "Ceylon Zimt Stangen 20 g"],
    ["Zimtpulver", "Zimt ganz 20 g"],
    ["Chiliflocken", "Chili gemahlen 40 g"],
  ])("%s does not meet %s", (item, title) => expect(hit(item, title)).toBe(false));

  it("still meets the same form", () => {
    expect(hit("Pfefferkörner", "Pfeffer schwarz ganz 50 g")).toBe(true);
    expect(hit("Zimtpulver", "Zimt gemahlen 40 g")).toBe(true);
  });
});

describe("heads with an ending and heads sold fresh", () => {
  it.each(["Nelken", "Vanille", "Cayenne", "Zimt", "Piment", "Muskat", "Kümmel", "Anis"])(
    "%spulver meets the plain spice",
    (head) => expect(hit(`${head}pulver`, `${head} gemahlen 30 g`)).toBe(true),
  );
  it.each([
    ["Kurkumapulver", "Bio Kurkuma 150 g"],
    ["Curcumapulver", "Curcuma 100 g"],
    ["Fenchelpulver", "Fenchel 2 Stück"],
  ])("%s does not meet %s", (item, title) => expect(hit(item, title)).toBe(false));
});

describe("a split spice is not another thing", () => {
  it.each([
    ["Kümmelpulver", "Kreuzkümmel gemahlen 30 g"],
    ["Anispulver", "Sternanis 25 g"],
    ["Pfefferkörner", "Cayennepfeffer 50 g"],
    ["Vanillepulver", "Vanille Eis 500 ml"],
    ["Zimtpulver", "Zimt Plätzchen 200 g"],
    ["Paprikapulver", "Paprika Chips 100 g"],
    ["Vanillepulver", "Eis Vanille 500 ml"],
    ["Zimtpulver", "Plätzchen Zimt 200 g"],
    ["Chiliflocken", "Chili Salz 100 g"],
    ["Chiliflocken", "Chili-Salz 100 g"],
    ["Paprikapulver", "Paprika Salz 100 g"],
  ])("%s does not meet %s", (item, title) => expect(hit(item, title)).toBe(false));

  it.each([
    ["Nelkenpulver", "Gewürznelken gemahlen 30 g"],
    ["Zimtpulver", "Ceylonzimt gemahlen 40 g"],
    ["Zimtpulver", "Cassiazimt 40 g"],
    ["Paprikapulver", "Rosenpaprika 50 g"],
    ["Paprikapulver", "Rosenpaprika edelsüß 50 g"],
  ])("%s meets the true variety %s", (item, title) => expect(hit(item, title)).toBe(true));

  it("keeps fresh Paprika from the Rosenpaprika spice", () => {
    expect(hit("Paprika", "Rosenpaprika 50 g")).toBe(false);
    expect(hit("Paprika rot", "Rosenpaprika 50 g")).toBe(false);
  });

  it("keeps the plain item from a foreign spice", () => {
    expect(hit("Kümmel", "Kreuzkümmel gemahlen 30 g")).toBe(false);
    expect(hit("Anis", "Sternanis 25 g")).toBe(false);
    expect(hit("Pfeffer", "Cayennepfeffer 50 g")).toBe(false);
    expect(hit("Nelken", "Gewürznelken 30 g")).toBe(true);
  });

  it("meets a split spice written whole in the title", () => {
    expect(hit("Paprikapulver", "Paprikapulver edelsüß 50 g")).toBe(true);
    expect(hit("Pfefferkörner", "Pfefferkörner schwarz 50 g")).toBe(true);
  });

  it("does not take a title of the aisle other", () => {
    // "Wacholder" has no aisle of its own, so its title is "other": the plain item meets it, the split spice must not.
    const title = prepareProduct({ title: "Wacholder Xyz 50 g" });
    expect(title.aisle).toBe("other");
    expect(scoreProduct(prepareItem("Wacholder"), title)).not.toBeNull();
    expect(scoreProduct(prepareItem("Wacholderkörner"), title)).toBeNull();
  });
});
