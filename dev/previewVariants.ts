// The plan variants of the preview (?einkaufsplan=1&varianten=3, ADR 0016): an invented list of six items, three invented stores that each sell all of them
// at different prices, so the best plan differs for 1, 2 and 3 stores. varianten=3 and 2 have a place with stops (the extra km show; 2 also sets "Stores per
// plan" to 2), varianten=ohneweg has no place (no km), so the buttons carry the saving only, varianten=luecke is 3 with some prices left out, so a variant
// cannot buy every item and its button says "davon nicht in diesem Plan" (the item counted at its real price in another store), varianten=ersatz is 3 with the onions priced
// only by a substitute product of a fourth store (Globus, the item names are German): a variant without it counts the onions at that estimate and the page
// names it under "Nicht in diesem Plan"; varianten=aus is 3 with Aldi Süd (a store set to yes that is far cheaper for milk and butter and far dearer for the rest) without a position, so the plan marks it "not on the route" with its button to fix it (#660); varianten=zuviele is 3 with a fourth store and one item chosen at each of the four stores, so the sentence about the maximum shows (#675); varianten=wahl is 3 with the lemons chosen at Kaufland varianten=wahlkein (the owner's case: the lemons chosen at Penny, which has no prices at all, a store cost that keeps the plan at Penny), varianten=wahlmehr (items chosen at Kaufland and Penny, a store cost that keeps the plan at one store of its own), varianten=wahlpreis with the bananas chosen at Penny, which has no price for them (the sheet says so), and varianten=wahltot with two items chosen at a chain without a store (#690); varianten=light is the same with the line "Light Feta" priced by a full-fat Feta (#363).
import type { NoteLang } from "../src/noteFormat";
import { formatCatalog } from "../src/priceCatalogWrite";
import { applyStoresEdit } from "../src/storesEdit";

const EN = {
  title: "# Stores",
  keys: ["place", "place-coordinates", "radius"],
  branches: "## Branches",
  head: "| Chain | Store | Address | Coordinates | Id | Use |",
  prices: "## Prices",
  priceHead: "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |",
  use: "yes",
  manual: "manual",
  list: "# Shopping list",
  items: ["Milk", "Butter", "Onions", "Lemon", "Flour", "Bananas"],
};
const DE = {
  title: "# Läden",
  keys: ["ort", "ort-koordinaten", "umkreis"],
  branches: "## Filialen",
  head: "| Kette | Filiale | Adresse | Koordinaten | Id | Nutzen |",
  prices: "## Preise",
  priceHead: "| Laden | Artikel | Marke | Preis | Menge | Ab | Bis | Gesehen | Quelle |",
  use: "auto",
  manual: "manuell",
  list: "# Einkaufsliste",
  items: ["Milch", "Butter", "Zwiebeln", "Zitrone", "Mehl", "Bananen"],
};

/** Per store (Penny, Kaufland, Aldi Süd) the price and pack of each of the six items: every store is the cheapest for two of them. */
const PRICES: [string, number[], string][] = [
  ["Penny", [0.95, 1.59, 1.49, 0.69, 1.29, 1.69], ""],
  ["Kaufland", [1.15, 2.09, 0.99, 0.29, 1.19, 1.59], ""],
  ["Aldi Süd", [1.09, 1.99, 1.39, 0.59, 0.79, 1.09], ""],
];
/** varianten=luecke: the prices a store does not have (store, item index). */
const LEFT_OUT = new Set(["Penny:1", "Penny:5", "Aldi Süd:0", "Kaufland:3"]);
const PACKS = ["1 l", "250 g", "1 kg", "1", "1 kg", "1 kg"];

/** The note of Globus for varianten=ersatz: one regular row, a red onion (varianten=light: a full-fat Feta for the line "Light Feta"), which prices "Zwiebeln" as a substitute (no real price of it anywhere). */
function globusNote(today: string, product: string): string {
  const row = {
    product,
    brand: "",
    price: 1.49,
    amount: "1 kg",
    unitPrice: "",
    seen: today,
    kind: "regular" as const,
    id: "zr1",
    page: "",
  };
  const header = { chain: "globus", fetched: `${today}T10:00`, sources: [], misses: [] };
  return formatCatalog({ header, offers: [], regular: [row] }, "Globus", "de");
}

/** The items chosen by hand at their stores, written the way the sheet writes them. */
const pinned = (stores: string, choices: [string, string][], lang: NoteLang): string =>
  choices.reduce(
    (text, [item, store]) => applyStoresEdit(text, { kind: "pin", edit: { kind: "set", item, store } }, lang),
    stores,
  );

/** varianten=zuviele (#675): four stores and one item chosen at each, so the plan has more chosen stores than the maximum of 3. */
const withPins = (stores: string, items: string[], lang: NoteLang): string =>
  pinned(
    stores,
    ["Penny", "Kaufland", "Aldi Süd", "Globus"].map((store, i): [string, string] => [items[i], store]),
    lang,
  );

/** varianten=wahl (#690): the lemons chosen at Kaufland, which the plan would not visit; varianten=wahltot: two items chosen at a chain that has no store in reach. */
function withChoices(stores: string, items: string[], kind: string | null, lang: NoteLang): string {
  if (kind === "wahl") return pinned(stores, [[items[3], "Kaufland"]], lang);
  if (kind === "wahlkein") return pinned(stores, [[items[3], "Penny"]], lang);
  if (kind === "wahlmehr")
    return pinned(
      stores,
      [
        [items[3], "Kaufland"],
        [items[0], "Penny"],
        [items[4], "Penny"],
      ],
      lang,
    );
  if (kind === "wahlpreis") return pinned(stores, [[items[5], "Penny"]], lang);
  if (kind === "wahltot")
    return pinned(
      stores,
      [
        [items[1], "Edeka"],
        [items[4], "Edeka"],
      ],
      lang,
    );
  return stores;
}

/** The shopping list note, the Stores note and the notes of fetched chains; `kind` is the value of `?varianten=`. Null for any other value. */
export function variantsPreview(
  lang: NoteLang,
  today: string,
  kind: string | null,
): { shopping: string; stores: string; catalogs: Record<string, string> } | null {
  if (
    ![
      "3",
      "2",
      "ohneweg",
      "luecke",
      "ersatz",
      "light",
      "aus",
      "zuviele",
      "wahl",
      "wahltot",
      "wahlpreis",
      "wahlkein",
      "wahlmehr",
    ].includes(kind ?? "")
  )
    return null;
  const light = kind === "light";
  const ersatz = kind === "ersatz" || light;
  const items = light ? DE.items.map((n, i) => (i === 2 ? "Light Feta" : n)) : DE.items;
  const t = lang === "de" || ersatz ? { ...(lang === "de" ? DE : EN), items } : EN;
  const num = (n: number) => (lang === "de" ? n.toFixed(2).replace(".", ",") : n.toFixed(2));
  const place = kind !== "ohneweg";
  // aus: every store is set to yes (a store set to yes makes the plan use only the stores set to yes).
  const use = kind === "aus" ? (lang === "de" ? "ja" : "yes") : t.use;
  const stops = [
    `| Penny | Penny Nordring | Nordring 4, 50667 Musterstadt | 51.00000, 6.96000 | 100001 | ${use} |`,
    `| Kaufland | Kaufland Ostpark | Ostpark 12, 50668 Musterstadt | 50.94000, 7.06000 | DE1234 | ${use} |`,
    `| Aldi Süd | Aldi Süd Westend | Westendstraße 9, 50669 Musterstadt | ${kind === "aus" ? "" : "50.93000, 6.88000"} | 90001 | ${use} |`,
    ...(ersatz || kind === "zuviele"
      ? [`| Globus | Globus Mitte | Marktplatz 1, 50667 Musterstadt | 50.95000, 6.97000 | | ${t.use} |`]
      : []),
  ];
  const rows = PRICES.flatMap(([store, prices]) =>
    prices.flatMap((p, i) =>
      ((kind === "luecke" || kind === "wahlpreis") && LEFT_OUT.has(`${store}:${i}`)) ||
      (kind === "wahlkein" && store === "Penny") ||
      (ersatz && i === 2)
        ? []
        : [
            `| ${store} | ${t.items[i]} | | ${num(kind === "aus" && store === "Aldi Süd" ? (i < 2 ? 0.1 : 50) : p)} | ${PACKS[i]} | | | ${today} | ${t.manual} |`,
          ],
    ),
  );
  const stores = [
    ...(place
      ? ["---", `${t.keys[0]}: 50667 Musterstadt`, `${t.keys[1]}: [50.94, 6.96]`, `${t.keys[2]}: 15`, "---"]
      : []),
    t.title,
    "",
    ...(place
      ? [t.branches, "", t.head, "| --- | --- | --- | --- | --- | --- |", ...stops, ""]
      : [
          "## Penny",
          "- Distance: 7 km",
          "",
          "## Kaufland",
          "- Distance: 7 km",
          "",
          "## Aldi Süd",
          "- Distance: 6 km",
          "",
        ]),
    t.prices,
    "",
    t.priceHead,
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows,
    "",
  ].join("\n");
  const shopping = `${t.list}\n\n${t.items.map((i) => `- [ ] ${i}`).join("\n")}\n`;
  return {
    shopping,
    stores: kind === "zuviele" ? withPins(stores, t.items, lang) : withChoices(stores, t.items, kind, lang),
    catalogs: ersatz ? { globus: globusNote(today, light ? "Feta" : "Zwiebeln Rot") } : {},
  };
}

/** The settings a kind of `?varianten=` needs beyond the defaults: a store cost that keeps the plan at the stores chosen by hand (#690). */
export const variantsSettings = (kind: string | null): { shopStoreCost?: number } =>
  kind === "wahlkein" || kind === "wahlmehr" ? { shopStoreCost: 5 } : {};
