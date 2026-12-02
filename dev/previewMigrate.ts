// Preview of the switch to prices per chain (#327): ?umstellen=1 adds the stores and notes of an earlier beta (two Penny stores, Aldi Nord, a damaged
// note of a store, a hand price and a product choice per store) to the example, so the banner shows on the pages "Stores & prices" and "Shopping plan"
// and the dialog lists what changes. The plan is the real one (src/migratePlan.ts); the run changes the preview's Stores note with the real
// function (src/migrateStores.ts) and pretends the notes (no vault here). With umstellen=fertig the switch is done and shows its result line;
// with umstellen=reste only the quiet line for a note that waits for the trash shows.
import type { NoteLang } from "../src/noteFormat";
import type { OldNote } from "../src/chainNotes";
import { planMigration } from "../src/migratePlan";
import { migrateStoresText } from "../src/migrateStores";
import type { MigrateApi, MigrationResult } from "../src/migrateService";
import { formatCatalog } from "../src/priceCatalogWrite";
import { addDays } from "../src/dates";

const folder = (lang: NoteLang): string => (lang === "de" ? "Preise" : "Prices");

const BETA_STORES = (lang: NoteLang): string => {
  const [chain, market, region, prices] =
    lang === "de" ? ["Kette", "Markt", "Region", "Preise"] : ["Chain", "Market", "Region", "Prices"];
  return (
    `\n## Penny Köln\n- ${chain}: penny\n- ${market}: 100001 · Penny, Weg 1, 50667 Köln\n- ${region}: 12A-03-45\n- ${prices}: [[${folder(lang)}/Penny Köln]]\n` +
    `\n## Penny Süd\n- ${chain}: penny\n- ${market}: 100002 · Penny, Weg 2, 50968 Köln\n- ${region}: 12A-03-45\n- ${prices}: [[${folder(lang)}/Penny Süd]]\n- ${lang === "de" ? "Tipp" : "Tip"}: card\n` +
    `\n## Aldi Nord\n- ${chain}: aldi-nord\n- ${prices}: [[${folder(lang)}/Aldi Nord]]\n`
  );
};

const row = (id: string, price: number) => ({
  product: `Produkt ${id}`,
  brand: "",
  price,
  amount: "1 kg",
  unitPrice: "",
  seen: "2026-12-01",
  kind: "regular" as const,
  id,
  page: `/p/${id}`,
});
const note = (
  chain: string,
  market: string | undefined,
  name: string,
  lang: NoteLang,
  regular = [row("a", 1.2)],
): string =>
  formatCatalog(
    { header: { chain, ...(market ? { market } : {}), sources: [], misses: [] }, offers: [], regular },
    name,
    lang,
  );

/** The notes per store of the beta; one of them is damaged (its row count does not match). */
const betaNotes = (lang: NoteLang): OldNote[] => [
  { path: `${folder(lang)}/Penny Köln.md`, text: note("penny", "100001", "Penny Köln", lang) },
  {
    path: `${folder(lang)}/Penny Süd.md`,
    text: note("penny", "100002", "Penny Süd", lang, [row("b", 1.4), row("c", 2.1)]).replace(
      "regular: 2",
      "regular: 9",
    ),
  },
  { path: `${folder(lang)}/Aldi Nord.md`, text: note("aldi-nord", undefined, "Aldi Nord", lang) },
];

export function previewMigration(
  mode: string | null,
  lang: NoteLang,
  today: string,
  get: () => string,
  set: (text: string) => void,
  render: () => void,
): { api?: MigrateApi; extra: string } {
  if (mode !== "1" && mode !== "fertig" && mode !== "reste") return { extra: "" };
  const extra = mode === "1" ? BETA_STORES(lang) : "";
  let old = mode === "1" ? betaNotes(lang) : [];
  let last: MigrationResult | undefined;
  const api: MigrateApi = {
    plan: () => {
      const plan = planMigration(get(), old, {}, (c) => `${folder(lang)}/${c.name}.md`, addDays(today, 0), lang);
      // umstellen=reste: a note that could not be moved to the trash waits quietly, no banner.
      return Promise.resolve(mode === "reste" ? { ...plan, retry: [`${folder(lang)}/Penny Süd.md`] } : plan);
    },
    run: () => {
      const done = migrateStoresText(get(), lang);
      set(done.text);
      old = [];
      last = {
        stops: done.added.length,
        merged: ["Penny", "Aldi Nord"],
        trashed: [`${folder(lang)}/Penny Köln.md`, `${folder(lang)}/Penny Süd.md`],
        left: [],
        failed: [],
        storesFailed: false,
        storesWaiting: false,
        waitingChains: [],
        changed: false,
      };
      render();
      return Promise.resolve(last);
    },
  };
  return { api, extra };
}
