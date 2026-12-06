// Self-written lines and product titles (#411): a fresh vegetable is not the ground spice of the same name, and cocoa asked in spoons
// or grams is baking cocoa, not a long-life cocoa drink.
import { describe, expect, it } from "vitest";
import { aisleOf, aislePack } from "../src/aisles";
import { prepareCatalog, prepareItem, prepareProduct, scoreProduct, type MatchProduct } from "../src/productMatch";
import { matchSubstituting } from "../src/productSubstitute";

const hit = (item: string, title: string, unit?: string): boolean =>
  scoreProduct(prepareItem(item, unit), prepareProduct({ title })) !== null;

describe("Paprika: vegetable and spice", () => {
  it("puts the ground spice forms in the spice aisle and keeps the vegetable in produce", () => {
    for (const t of ["Paprika Scharf 50 g", "Paprika gemahlen 50 g", "Paprika süß 50 g", "Gemahlene Paprika 50 g"])
      expect(aisleOf(t)).toBe("spices");
    for (const t of ["Paprika", "Paprika rot 500 g", "Rote Paprika", "Paprika Mix 500 g", "Spitzpaprika"])
      expect(aisleOf(t)).toBe("produce");
  });
  it("reads any seasoning word with Paprika as the spice, not only a list of examples", () => {
    for (const t of [
      "Paprika extra scharf 50 g",
      "Paprika ungarisch 50 g",
      "Paprika Delikatess 50 g",
      "Paprika geräuchert",
    ])
      expect(aisleOf(t)).toBe("spices");
  });
  it("keeps a fresh pod with such a word in produce: a colour, a kind of pod or a pack of 250 g or more", () => {
    for (const t of [
      "Mini Paprika süß 250 g",
      "Snack-Paprika süß",
      "Paprika rot mild",
      "Spitzpaprika süß",
      "Paprika süß 500 g",
    ])
      expect(aisleOf(t)).toBe("produce");
    expect(hit("Paprika", "Paprika extra scharf 50 g")).toBe(false);
    expect(hit("Paprika", "Paprika ungarisch 50 g")).toBe(false);
  });
  it("does not offer a spice jar for a fresh Paprika", () => {
    for (const t of ["Paprika Scharf 50 g", "Paprika gemahlen 50 g", "Paprika süß 50 g", "Paprika Edelsüß 50 g"]) {
      expect(hit("Paprika", t)).toBe(false);
      expect(hit("Paprika", t, "g")).toBe(false);
    }
  });
  it("still matches the fresh vegetable, and the spice for a spice line", () => {
    expect(hit("Paprika", "Paprika rot 500 g")).toBe(true);
    expect(hit("Paprika", "Paprika Mix 500 g", "g")).toBe(true);
    expect(hit("Paprikapulver edelsüß", "Paprika Edelsüss 50 g")).toBe(true);
    expect(hit("Paprika", "Paprika Scharf 50 g", "TL")).toBe(true);
    expect(hit("Paprika, edelsüß", "Paprika Edelsüß 50 g")).toBe(true);
  });
});

describe("Paprika: the pack decides, wherever the shop writes it (round 2)", () => {
  const fresh = (p: MatchProduct): boolean => scoreProduct(prepareItem("Paprika"), prepareProduct(p)) !== null;
  it('keeps the pack weight after a preposition: 500 g after "aus Spanien" is the fresh pod', () => {
    expect(aisleOf("Paprika süß aus Spanien 500 g")).toBe("produce");
    expect(aisleOf("Paprika süß aus Spanien 50 g")).toBe("spices");
  });
  it("reads the pack from a field of its own, not only from the title", () => {
    expect(aisleOf("Paprika süß", undefined, "500 g")).toBe("produce");
    expect(aisleOf("Paprika süß", undefined, "50 g")).toBe("spices");
    expect(fresh({ title: "Paprika süß", amount: "500 g" })).toBe(true);
    expect(fresh({ title: "Paprika süß", amount: "50 g" })).toBe(false);
  });
  it('reads "je Stück" in the pack field as a pack of unknown content: a weight in the title still decides', () => {
    expect(aisleOf("Paprika süß 50 g", undefined, "je Stück")).toBe("spices");
    expect(aisleOf("Paprika süß 500 g", undefined, "je Stück")).toBe("produce");
    expect(aisleOf("Paprika süß", undefined, "je Stück")).toBe("produce");
    expect(aisleOf("Paprika süß", undefined, "per kg")).toBe("produce");
    expect(aisleOf("Paprika süß 50 g", undefined, "per kg")).toBe("produce");
  });
  it('gives every part of an "oder" title the pack of the whole title, also with "je Stück" in the pack field', () => {
    const title = "Paprika süß oder Paprika scharf 50 g";
    const aisles = (p: MatchProduct): string[] => {
      const prepared = prepareProduct(p);
      return [prepared.aisle, ...(prepared.parts ?? []).map((q) => q.aisle)];
    };
    expect(aisles({ title, amount: "je Stück" })).toEqual(["spices", "spices", "spices"]);
    expect(aisles({ title })).toEqual(["spices", "spices", "spices"]);
    expect(fresh({ title, amount: "je Stück" })).toBe(false);
    expect(fresh({ title: "Paprika süß oder Paprika scharf 500 g", amount: "je Stück" })).toBe(true);
    expect(fresh({ title: "Paprika süß oder Paprika scharf", amount: "je Stück" })).toBe(true);
  });
  it('uses the title weight for the aisle only: the pack field "je Stück" stays the pack the fit bonus reads', () => {
    expect(prepareProduct({ title: "Hefe 42 g", amount: "je Stück" }).amount).toBe("je Stück");
    // Unchanged against main (where "je Stück" never gets the fit bonus), pinned so a change is a decision: the pack of "Zucchini 500 g" is known only through withTitledPack.
    const need = prepareItem("Zucchini", "g");
    const score = (amount: string) => scoreProduct(need, prepareProduct({ title: "Zucchini 500 g", amount })) ?? 0;
    expect(score("je Stück")).toBeLessThan(score("500 g"));
  });
  it('a cube of fresh yeast in the title is no packet of dry yeast, also with "je Stück" in the pack field (#342)', () => {
    const bag = prepareItem("Hefe", "Päckchen");
    expect(scoreProduct(bag, prepareProduct({ title: "Hefe 42 g", amount: "je Stück" }))).toBeNull();
    expect(scoreProduct(bag, prepareProduct({ title: "Hefe 2x42g", amount: "je Stück" }))).toBeNull();
    expect(scoreProduct(bag, prepareProduct({ title: "Hefe 7 g", amount: "je Stück" }))).not.toBeNull();
  });
  it('replaces "je Stück" for the aisle only by a weight in grams, not by a volume', () => {
    expect(aislePack("Paprika süß 100 g", "je Stück")).toBe("100 g");
    expect(aislePack("Paprika süß 100 ml", "je Stück")).toBe("je Stück");
    expect(aislePack("Paprika süß 100 g", "250 g")).toBe("250 g");
    expect(aislePack("Paprika süß", "je Stück")).toBe("je Stück");
    expect(aislePack("Paprika süß 100 g", undefined)).toBeUndefined();
  });
  it("keeps a refill bag of the spice from 100 g in the spices, and a pack of the pod from 250 g in produce", () => {
    expect(aisleOf("Paprika scharf 100 g")).toBe("spices");
    expect(aisleOf("Paprika süß 250 g")).toBe("produce");
    expect(aisleOf("Paprika süß 1 kg")).toBe("produce");
  });
});

describe("a brand does not veto its products (round 2)", () => {
  it("matches baking cocoa of a brand that begins with a veto word", () => {
    const p = prepareProduct({ title: "Schokoland Kakaopulver 125 g", brand: "Schokoland" });
    expect(scoreProduct(prepareItem("Kakao", "EL"), p)).not.toBeNull();
    expect(p.rawKeys.some((k) => k.startsWith("schoko"))).toBe(false);
  });
});

describe("Kakao: baking cocoa and drink", () => {
  it("matches the powder for a spoon or a weight", () => {
    for (const unit of ["EL", "TL", "g", "kg", "gr", "Gr.", "Msp", "Prise", "Esslöffel"])
      expect(hit("Kakao", "Kakaopulver 125 g", unit)).toBe(true);
    expect(hit("Kakao", "Kakaopulver stark entölt 125 g", "EL")).toBe(true);
  });
  it("keeps a long-life cocoa drink and an instant drink powder out for a spoon or a weight", () => {
    for (const unit of ["EL", "g"]) {
      expect(hit("Kakao", "Haltbarer Kakao 1 l", unit)).toBe(false);
      expect(hit("Kakao", "Kakao Drink 0,5 l", unit)).toBe(false);
      expect(hit("Kakao", "Kakao Getränk 1 l", unit)).toBe(false);
      expect(hit("Kakao", "Instant Kakaopulver 400 g", unit)).toBe(false);
    }
  });
  it("keeps a drink for a volume or no unit", () => {
    expect(hit("Kakao", "Haltbarer Kakao 1 l", "ml")).toBe(true);
    expect(hit("Kakao", "Haltbarer Kakao 1 l")).toBe(true);
  });
  it("keeps the matches that were right", () => {
    expect(hit("Backkakao", "Kakaopulver 125 g")).toBe(true);
    expect(hit("Backkakao", "Haltbarer Kakao 1 l")).toBe(false);
    expect(hit("Kakaopulver", "Kakaopulver 125 g")).toBe(true);
    expect(hit("Milch", "Haltbare Milch 1 l")).toBe(true);
  });
});

describe("the veto words of the other alias tables still bind (every title word is checked once)", () => {
  it("keeps Mozzarella di Bufala, Panko and the vanilla sugar variants apart", () => {
    expect(hit("Fior di Latte", "Mozzarella 125 g")).toBe(true);
    expect(hit("Fior di Latte", "Mozzarella Bio Kugel 125 g")).toBe(true);
    expect(hit("Fior di Latte", "Mozzarella di Bufala 125 g")).toBe(false);
    expect(hit("Fior di Latte", "Mozzarella gerieben 200 g")).toBe(false);
    expect(hit("Semmelbrösel", "Paniermehl 400 g")).toBe(true);
    expect(hit("Semmelbrösel", "Panko Paniermehl 200 g")).toBe(false);
    const sub = (title: string) =>
      matchSubstituting([prepareItem("Vanillezucker")], prepareCatalog<MatchProduct>([{ title }]), {}, 3).auto.length;
    expect(sub("Vanillinzucker 8 g")).toBe(1);
    expect(sub("Pudding Vanillinzucker 8 g")).toBe(0);
  });
});

describe("one list of spice words (round 3)", () => {
  it("reads the seasoning and powder forms of the shared helpers, English too", () => {
    for (const t of ["Paprika sweet 50 g", "Paprika hot 50 g", "Paprika granuliert 50 g", "Paprika Flocken 50 g"])
      expect(aisleOf(t)).toBe("spices");
    expect(aisleOf("Paprika sweet 500 g")).toBe("produce");
  });
  it("keeps the pack limit at 250 g: 249 g is a jar or bag, 250 g the pod", () => {
    expect(aisleOf("Paprika süß 249 g")).toBe("spices");
    expect(aisleOf("Paprika süß 250 g")).toBe("produce");
    expect(aisleOf("Paprika süß", undefined, "0,25 kg")).toBe("produce");
    expect(aisleOf("Paprika süß", undefined, "0,2 kg")).toBe("spices");
    expect(aisleOf("Paprika süß 500 ml")).toBe("spices");
  });
});

describe("a title with oder is vetoed part by part (round 3)", () => {
  it("meets the baking cocoa part of an offer whose other part is a drink", () => {
    expect(hit("Kakao", "Haltbarer Kakao oder Kakaopulver 125 g", "EL")).toBe(true);
    expect(hit("Kakao", "Haltbarer Kakao oder Kakao Drink 1 l", "EL")).toBe(false);
    expect(hit("Kakao", "Haltbarer Kakao 1 l", "EL")).toBe(false);
  });
});

describe("a powder form is the spice at any pack size (round 4)", () => {
  it("keeps ground, granulated and flaked Paprika in the spices from 250 g", () => {
    for (const t of [
      "Paprika gemahlen 250 g",
      "Gemahlene Paprika 500 g",
      "Paprika granuliert 1 kg",
      "Paprika Flocken 250 g",
    ])
      expect(aisleOf(t)).toBe("spices");
  });
  it("still lets the size decide for the ambiguous seasoning words", () => {
    expect(aisleOf("Paprika scharf 500 g")).toBe("produce");
    expect(aisleOf("Paprika mild 50 g")).toBe("spices");
  });
});

describe("declined words, the pack field and fresh ground (round 5)", () => {
  it("reads the seasoning word in its declined form, in front of Paprika too", () => {
    for (const t of [
      "Süße Paprika 50 g",
      "Scharfe Paprika 50 g",
      "Milde Paprika 50 g",
      "Ungarische Paprika 50 g",
      "Gewürzpaprika scharf 50 g",
    ])
      expect(aisleOf(t)).toBe("spices");
    expect(aisleOf("Scharfe Paprika 500 g")).toBe("produce");
    expect(hit("Paprika", "Scharfe Paprika 50 g")).toBe(false);
  });
  it("takes loose goods and a piece without a title weight as the fresh pod", () => {
    expect(aisleOf("Paprika süß", undefined, "per kg")).toBe("produce");
    expect(aisleOf("Paprika süß", undefined, "je Stück")).toBe("produce");
    expect(aisleOf("Paprika süß", undefined, "per 100 g")).toBe("produce");
    expect(aisleOf("Paprika süß", undefined, "50 g")).toBe("spices");
  });
  it("keeps freshly ground Paprika a spice: a powder form beats the word frisch", () => {
    expect(aisleOf("Paprika scharf, frisch gemahlen 50 g")).toBe("spices");
    expect(aisleOf("Frische Paprika")).toBe("produce");
  });
});
