// The plan variants of the preview (?einkaufsplan=1&varianten=3, ADR 0016): an invented list of six items, three invented stores that each sell all of them
// at different prices, so the best plan differs for 1, 2 and 3 stores. varianten=3 and 2 have a place with stops (the extra km show; 2 also sets "Stores per
// plan" to 2), varianten=ohneweg has no place (no km), so the buttons carry the saving only, varianten=luecke is 3 with some prices left out, so a variant
// cannot buy every item and its button says "davon geschätzt" (the item counted at its price in another store).
import type { NoteLang } from "../src/noteFormat";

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

/** The shopping list note and the Stores note; `kind` is the value of `?varianten=`. Null for any other value. */
export function variantsPreview(
  lang: NoteLang,
  today: string,
  kind: string | null,
): { shopping: string; stores: string } | null {
  if (kind !== "3" && kind !== "2" && kind !== "ohneweg" && kind !== "luecke") return null;
  const t = lang === "de" ? DE : EN;
  const num = (n: number) => (lang === "de" ? n.toFixed(2).replace(".", ",") : n.toFixed(2));
  const place = kind !== "ohneweg";
  const stops = [
    `| Penny | Penny Nordring | Nordring 4, 50667 Musterstadt | 51.00000, 6.96000 | 100001 | ${t.use} |`,
    `| Kaufland | Kaufland Ostpark | Ostpark 12, 50668 Musterstadt | 50.94000, 7.06000 | DE1234 | ${t.use} |`,
    `| Aldi Süd | Aldi Süd Westend | Westendstraße 9, 50669 Musterstadt | 50.93000, 6.88000 | 90001 | ${t.use} |`,
  ];
  const rows = PRICES.flatMap(([store, prices]) =>
    prices.flatMap((p, i) =>
      kind === "luecke" && LEFT_OUT.has(`${store}:${i}`)
        ? []
        : [`| ${store} | ${t.items[i]} | | ${num(p)} | ${PACKS[i]} | | | ${today} | ${t.manual} |`],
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
  return { shopping: `${t.list}\n\n${t.items.map((i) => `- [ ] ${i}`).join("\n")}\n`, stores };
}
