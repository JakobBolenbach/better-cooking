// The Stores note of the preview for the plan with a route (?einkaufsplan=1&route=1, #337): an invented place, three invented stops with positions, and hand prices
// for a few items of the example list. The Aldi Nord note of ?preise=1 then serves as the reference prices for what no chain of the plan prices.
import type { NoteLang } from "../src/noteFormat";

const EN = {
  title: "# Stores",
  keys: ["place", "place-coordinates", "radius"],
  branches: "## Branches",
  head: "| Chain | Store | Address | Coordinates | Id | Use |",
  prices: "## Prices",
  priceHead: "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |",
  yes: "auto",
  manual: "manual",
  items: { milk: "Milk", onions: "Onions", lemon: "Lemon", butter: "Butter", flour: "Flour", bananas: "Bananas" },
};
const DE = {
  title: "# Läden",
  keys: ["ort", "ort-koordinaten", "umkreis"],
  branches: "## Filialen",
  head: "| Kette | Filiale | Adresse | Koordinaten | Id | Nutzen |",
  prices: "## Preise",
  priceHead: "| Laden | Artikel | Marke | Preis | Menge | Ab | Bis | Gesehen | Quelle |",
  yes: "auto",
  manual: "manuell",
  items: {
    milk: "Milch",
    onions: "Zwiebeln",
    lemon: "Zitrone",
    butter: "Butter",
    flour: "Dinkelmehl",
    bananas: "Bananen",
  },
};

/** A Stores note with the place of an invented town, stops of three chains and hand prices; `today` is the day the prices were seen. */
export function routeStores(lang: NoteLang, today: string): string {
  const t = lang === "de" ? DE : EN;
  const row = (store: string, item: string, price: string, amount: string) =>
    `| ${store} | ${item} | | ${price} | ${amount} | | | ${today} | ${t.manual} |`;
  return [
    "---",
    `${t.keys[0]}: 50667 Musterstadt`,
    `${t.keys[1]}: [50.94, 6.96]`,
    `${t.keys[2]}: 15`,
    "---",
    t.title,
    "",
    t.branches,
    "",
    t.head,
    "| --- | --- | --- | --- | --- | --- |",
    `| Penny | Penny Nordring | Nordring 4, 50667 Musterstadt | 51.00000, 6.96000 | 100001 | ${t.yes} |`,
    `| Kaufland | Kaufland Ostpark | Ostpark 12, 50668 Musterstadt | 50.94000, 7.06000 | DE1234 | ${t.yes} |`,
    `| Lidl | Lidl Westend | Westendstraße 9, 50669 Musterstadt | 50.93000, 6.88000 | 90001 | ${t.yes} |`,
    "",
    t.prices,
    "",
    t.priceHead,
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    row("Penny", t.items.milk, lang === "de" ? "0,95" : "0.95", "1 l"),
    row("Penny", t.items.butter, lang === "de" ? "1,59" : "1.59", "250 g"),
    row("Kaufland", t.items.onions, lang === "de" ? "1,19" : "1.19", "1 kg"),
    row("Kaufland", t.items.lemon, lang === "de" ? "0,39" : "0.39", "1"),
    row("Kaufland", t.items.flour, lang === "de" ? "1,09" : "1.09", "1 kg"),
    row("Lidl", t.items.bananas, lang === "de" ? "1,29" : "1.29", "per kg"),
    "",
  ].join("\n");
}

/** A Stores note with one chain, Aldi Nord, and no hand price: the plan buys from the fetched-prices note of ?preise=1, so its lines name products with the choices (?produkte=1). */
export function productsStores(lang: NoteLang): string {
  const t = lang === "de" ? DE : EN;
  return [
    t.title,
    "",
    t.branches,
    "",
    t.head,
    "| --- | --- | --- | --- | --- | --- |",
    `| Aldi Nord | Aldi | | | | ${lang === "de" ? "ja" : "yes"} |`,
    "",
  ].join("\n");
}
