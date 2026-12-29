// @vitest-environment jsdom
// The variants on the page "Shopping plan" (ADR 0016): the buttons side by side, the plan below that follows a tap, the number of stores
// remembered on the device, and the km only when they are known. Self-written notes.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ShopPlanPage } from "../src/ui/shopPlanPage";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import { isEstimate } from "../src/shoppingByStore";
import { headlineText } from "../src/shopPlanAdvice";
import { variantList } from "../src/shopVariants";
import type { ShopPlan } from "../src/shopPlanTypes";
import { variantDetail, variantHead } from "../src/ui/shopPlanVariants";
import { standInText } from "../src/ui/shopPlanParts";
import { DEFAULTS } from "../src/settings";
import { setLanguage } from "../src/i18n";
import type { LocalStore } from "../src/localStore";
import { useGuide } from "./setupHarness";

const g = useGuide();

const LIST = "# Shopping list\n\n- [ ] Milch\n- [ ] Brot\n- [ ] Mehl\n";
const TABLE = [
  "## Prices",
  "",
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  "| Penny | Milch |  | 1 |  |  |  | 2026-11-20 | manual |",
  "| Penny | Brot |  | 1 |  |  |  | 2026-11-20 | manual |",
  "| Penny | Mehl |  | 1 |  |  |  | 2026-11-20 | manual |",
  "| Kaufland | Milch |  | 1.5 |  |  |  | 2026-11-20 | manual |",
  "| Kaufland | Brot |  | 0.5 |  |  |  | 2026-11-20 | manual |",
  "| Kaufland | Mehl |  | 1.5 |  |  |  | 2026-11-20 | manual |",
  "| Rewe | Milch |  | 1.5 |  |  |  | 2026-11-20 | manual |",
  "| Rewe | Brot |  | 1.5 |  |  |  | 2026-11-20 | manual |",
  "| Rewe | Mehl |  | 0.7 |  |  |  | 2026-11-20 | manual |",
].join("\n");
// Every chain prices every item (P4 of 07.12.2026: a full-range chain without a price counts the usual price), so the numbers are those of the stores:
// 1 store Penny 3,00; 2 stores Penny and Kaufland 2,50; 3 stores 2,20.
const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const row = (chain: string, km: number, id: string) =>
  `| ${chain} | ${chain} Nord | Weg 1, 50667 Musterstadt | ${(51 + km / 111.195).toFixed(5)}, 7.00000 | ${id} | auto |\n`;
const ROUTE = (rows: string) =>
  `---\nplace: 50667 Musterstadt\nplace-coordinates: [51, 7]\nradius: 15\n---\n# Stores\n\n## Branches\n\n${HEAD}${rows}\n${TABLE}\n`;
const NO_KM = `# Stores\n\n## Penny\n\n## Kaufland\n\n## Rewe\n\n${TABLE}\n`;
const KM = `# Stores\n\n## Penny\n- Distance: 2 km\n\n## Kaufland\n- Distance: 3 km\n\n## Rewe\n- Distance: 4 km\n\n${TABLE}\n`;

const fake = (start?: string): LocalStore & { saved: unknown[] } => {
  const saved: unknown[] = [];
  return { saved, load: () => start, save: (v) => saved.push(v) };
};

const mount = (stores: string, store?: LocalStore, over: Partial<typeof DEFAULTS> = {}, list = LIST) => {
  const settings = { ...DEFAULTS, shopMaxStores: 3, shopMinSaving: 0, shopKmCost: 0, ...over };
  const Page = () =>
    h(ShopPlanPage, {
      shopping: list,
      stores,
      settings,
      ui: useShopPlanUi(store),
      onStores: vi.fn(),
      onBack: () => undefined,
    });
  void act(() => render(h(Page, {}), g.root));
};
const buttons = () => [...g.root.querySelectorAll<HTMLButtonElement>(".rz-sp-variante")];
const heads = () => [...g.root.querySelectorAll(".rz-sp-laden .rz-sp-kopf")].map((e) => e.textContent);
const click = (el: Element | undefined) =>
  act(() => {
    (el as HTMLElement).click();
  });

describe("the number of a plan that cannot buy everything", () => {
  // Hand stores: unlike a full-range chain they do not sell what they have no price for (P4 of 07.12.2026), so a plan of them can miss an item.
  const TWO = [
    "## Prices",
    "",
    "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    "| Wochenmarkt | Milch |  | 1 |  |  |  | 2026-11-20 | manual |",
    "| Wochenmarkt | Brot |  | 1 |  |  |  | 2026-11-20 | manual |",
    "| Hofladen | Brot |  | 0.5 |  |  |  | 2026-11-20 | manual |",
    "| Hofladen | Mehl |  | 0.7 |  |  |  | 2026-11-20 | manual |",
  ].join("\n");
  it("shows the number of the variant as the total, with the part for the item that is not in the plan named once, from the real price elsewhere", async () => {
    setLanguage("en");
    mount(`# Stores\n\n## Wochenmarkt\n\n## Hofladen\n\n${TWO}\n`, undefined, { shopMaxStores: 2 });
    // the 2-store plan buys everything; the 1-store plan (Hofladen) leaves the milk, which Wochenmarkt sells for 1,00:
    // the same number on both buttons (items 1,20 plus the milk at 1,00), and a tie goes to the plan with fewer stores (ADR 0016, choice 1)
    expect(buttons().map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
    // the same two parts as on the pressed button stand under the one total, so the total and the number it is made of read alike
    expect(g.root.querySelector(".rz-sp-gesamt .rz-sp-davon")?.textContent).toBe(
      "of which €1.00 at the price of Wochenmarkt",
    );
    const total = () => g.root.querySelector(".rz-sp-gesamt-summe")?.textContent;
    expect(total()).toBe("approx. €2.20");
    await click(buttons()[0]);
    // the top number is the plan total, the number on the pressed button (the one that orders the variants and "saves" is made of)
    expect(total()).toBe("approx. €2.20");
    expect(buttons()[0].textContent).toContain("approx. €2.20");
    expect(g.root.querySelector(".rz-sp-gesamt")?.textContent).toContain("Items in the plan €1.20");
    // named on the pressed button and under the total (one line, no second total)
    expect(g.root.querySelector(".rz-sp-gesamt .rz-sp-davon")?.textContent).toBe(
      "of which €1.00 at the price of Wochenmarkt",
    );
    expect(buttons()[0].textContent).toContain("of which €1.00 at the price of Wochenmarkt");
    expect(g.root.textContent?.match(/of which €1.00 at the price of/g)).toHaveLength(2);
    expect(g.root.textContent?.match(/Plan total €/g)).toHaveLength(1);
    expect(g.root.textContent).not.toContain("Comparison total");
    // the big number holds the milk: the box shows its amount, so the parts add up to the big line (bought items 1,20 plus 1,00 not bought is 2,20), and never says "without" for an item that is in the number
    const gesamt = g.root.querySelector(".rz-sp-gesamt")?.textContent ?? "";
    expect(gesamt).toContain("Items in the plan €1.20Not bought €1.00");
    expect(gesamt).toContain("of which €1.00 at the price of Wochenmarkt");
    expect(gesamt).not.toContain("without 1 item");
    expect(gesamt).not.toContain("including");
  });
  it("names an item without any price apart from the ones in the number (beside the buttons)", async () => {
    setLanguage("en");
    mount(
      `# Stores\n\n## Wochenmarkt\n\n## Hofladen\n\n${TWO}\n`,
      undefined,
      { shopMaxStores: 2 },
      `${LIST}- [ ] Salz\n`,
    );
    await click(buttons()[0]);
    const gesamt = g.root.querySelector(".rz-sp-gesamt")?.textContent ?? "";
    expect(gesamt).toContain("of which €1.00 at the price of Wochenmarkt");
    expect(gesamt).toContain("1 item without a price is not included.");
  });
  it("counts the price of a store the user took off in the expected cost, in the mode Only these stores too (#732)", async () => {
    setLanguage("en");
    mount(`# Stores\n\n## Wochenmarkt\n\n## Hofladen\n\n${TWO}\n`, undefined, { shopMaxStores: 2 });
    await click(buttons()[0]);
    const only = [...g.root.querySelectorAll<HTMLElement>("button")].find((b) =>
      /Only these stores/.test(b.textContent ?? ""),
    );
    expect(only).toBeDefined();
    await click(only);
    // leave Hofladen out: its Mehl still costs money, so its price there is the guess for it
    const rewe = [...g.root.querySelectorAll<HTMLInputElement>(".rz-sp-wahl input")].find((i) =>
      /Hofladen/i.test(i.parentElement?.textContent ?? ""),
    );
    await click(rewe);
    expect(g.root.querySelectorAll(".rz-sp-wahl input:checked")).toHaveLength(1);
    expect(g.root.querySelector(".rz-sp-gesamt .rz-sp-davon")?.textContent).toBe(
      "of which €0.70 at the price of Hofladen",
    );
    expect(g.root.querySelector(".rz-sp-gesamt-summe")?.textContent).toBe("approx. €2.70");
  });
});

describe("variants on the page", () => {
  it("shows one button per number of stores, the cheapest pressed first, the saving against the variant before, no cost counted by default", () => {
    setLanguage("en");
    mount(NO_KM);
    expect(buttons().map((b) => b.textContent)).toEqual([
      "1 store: €3.00",
      "2 stores: €2.50saves €0.50",
      "3 stores: €2.20saves €0.30",
    ]);
    expect(buttons().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "false", "true"]);
    expect(g.root.querySelector("[role=group]")?.getAttribute("aria-label")).toBe("Plans by number of stores");
    expect(heads()).toHaveLength(3);
    expect(g.root.querySelector(".rz-sp-gesamt-summe")?.textContent).toBe("€2.20");
  });
  it("says how many items a variant covers more, with the noun and in the singular for one", () => {
    const v = { stores: 2, total: 5, selected: false };
    setLanguage("en");
    expect(variantDetail({ ...v, covers: 1 })).toBe("covers 1 more item");
    expect(variantDetail({ ...v, covers: 2, extraKm: 3 })).toBe("covers 2 more items, 3.0 km more");
    // the estimate is no longer said under the sum (#658): the sum reads "approx." and the breakdown names the part
    expect(variantDetail({ ...v, estimated: 1, saving: 0.5 })).toBe("saves €0.50");
    expect(variantDetail({ ...v, elsewhere: 2, elsewhereAt: { items: 1, stores: ["Lidl"] }, estimated: 1 })).toBe(
      "of which €2.00 at the price of Lidl",
    );
    expect(variantHead({ ...v, total: 32.14 })).toBe("2 stores: €32.14");
    expect(variantHead({ ...v, total: 32.14, estimated: 1, approx: true })).toBe("2 stores: approx. €32.14");
    // one rule for "ca." on the button, the top number and the list's plan line (`sumText`)
    for (const estimated of [false, true]) {
      const t = { total: 32.14, priced: 1, known: 1, real: 1, open: 1, estimated };
      expect(
        variantHead({ ...v, total: 32.14, ...(estimated ? { estimated: 0.5, approx: true as const } : {}) }),
      ).toContain(headlineText(t));
    }
    setLanguage("de");
    expect(variantHead({ ...v, total: 32.14, estimated: 1, approx: true })).toBe("2 Läden: ca. 32,14\u00a0€");
    expect(variantDetail({ ...v, covers: 2 })).toBe("deckt 2 Artikel mehr ab");
    setLanguage("en");
  });
  it("says it in German without dashes", () => {
    setLanguage("de");
    mount(NO_KM);
    const flat = (b: Element) => (b.textContent ?? "").replace(/\u00a0/g, " ");
    expect(flat(buttons()[1])).toBe("2 Läden: 2,50 €spart 0,50 €");
    expect(flat(buttons()[0])).toBe("1 Laden: 3,00 €");
    expect(g.root.textContent).not.toMatch(/[—–]/);
  });
  it("shows the plan of the tapped variant and remembers the number on the device", async () => {
    setLanguage("en");
    const store = fake();
    mount(NO_KM, store);
    await click(buttons()[0]);
    expect(buttons().map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
    expect(heads()).toEqual(["Buy at Penny"]);
    expect(g.root.querySelector(".rz-sp-gesamt-summe")?.textContent).toBe("€3.00");
    expect(store.saved).toEqual(["1"]);
    await click(buttons()[1]);
    expect(heads()).toHaveLength(2);
    expect(store.saved).toEqual(["1", "2"]);
  });
  it("uses the remembered number next time when that variant exists, else the cheapest", () => {
    setLanguage("en");
    mount(NO_KM, fake("2"));
    expect(buttons().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
    expect(heads()).toHaveLength(2);
    void act(() => render(null, g.root));
    mount(NO_KM, fake("garbage"));
    expect(buttons().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "false", "true"]);
  });
  it("offers no more stores than the setting allows", () => {
    setLanguage("en");
    mount(NO_KM, undefined, { shopMaxStores: 2 });
    expect(buttons()).toHaveLength(2);
  });
  it("counts a cost per store the user set: no variant that does not pay is offered, so no buttons", () => {
    setLanguage("en");
    mount(NO_KM, undefined, { shopStoreCost: 5 });
    expect(buttons()).toHaveLength(0);
    expect(heads()).toHaveLength(1);
  });
  it("leaves the km out without a place, the old distances are not a route", () => {
    setLanguage("en");
    mount(KM);
    expect(buttons().every((b) => !/km/.test(b.textContent ?? ""))).toBe(true);
  });
  it("with a place and stops: the km of the route more than the variant before it, as a number with one decimal; none for a plan with a store off the route", () => {
    setLanguage("en");
    mount(ROUTE(row("Penny", 2, "100002") + row("Kaufland", 6, "DE1234")));
    const rest = buttons().map((b) => b.querySelector(".rz-sp-variante-rest")?.textContent ?? "");
    expect(rest[0]).toBe("");
    // Penny at 2 km: round trip 4 km; with Kaufland at 6 km: 12 km, so 8 km straight = 10.4 km road.
    expect(rest[1]).toBe("saves €0.50, 10.4 km more");
    // The third store has no stop here: it is not on the route, its km are not known.
    expect(rest[2]).toBe("saves €0.30");
  });
  it("is no button group in the mode with chosen stores", async () => {
    setLanguage("en");
    mount(NO_KM);
    await click(
      [...g.root.querySelectorAll<HTMLElement>("[role=radio]")].find((b) => /Only these/.test(b.textContent ?? "")),
    );
    expect(buttons()).toHaveLength(0);
  });
});

describe("the two parts of a total (ADR 0016, A2)", () => {
  it("names them with the labels the owner confirmed, in this order, and nothing for a part that is 0", () => {
    setLanguage("de");
    const elsewhereAt = { items: 1, stores: ["Lidl"] };
    expect(standInText({ elsewhere: 1, elsewhereAt, estimated: 5.88 })).toBe(
      "davon 1,00\u00a0€ mit Preis bei Lidl, davon geschätzt 5,88\u00a0€",
    );
    expect(standInText({ estimated: 9.8 })).toBe("davon geschätzt 9,80\u00a0€");
    expect(standInText({ elsewhere: 0, estimated: 0 })).toBe("");
    setLanguage("en");
  });
});

describe("one rule for 'ca.' on the button and the plan line (#658)", () => {
  // a plan whose only estimate is a pack count that could not be checked: no amount of "geschätzt", but the price is a guess
  const plan = (line: Record<string, unknown>) =>
    ({
      stores: [
        {
          id: "a",
          name: "A",
          nothingToBuy: false,
          sum: 1,
          items: [{ key: "x", name: "x", price: 1, offer: false, old: false, ...line }],
        },
      ],
      priceSum: 1,
      travelCost: 0,
      storeCost: 0,
      total: 1,
      ranking: 1,
      choice: 1,
      missing: [],
    }) as unknown as ShopPlan;
  it("reads approx. for a line with only 'unchecked', as the plan line of the list does", () => {
    setLanguage("en");
    const [plain] = variantList([plan({})]);
    const [guess] = variantList([plan({ unchecked: true })]);
    expect(plain.estimated).toBeUndefined();
    expect(guess.estimated).toBeUndefined();
    expect(variantHead({ ...plain, selected: true })).toBe("1 store: €1.00");
    expect(variantHead({ ...guess, selected: true })).toBe("1 store: approx. €1.00");
    expect(isEstimate({ unchecked: true })).toBe(true);
  });
});
