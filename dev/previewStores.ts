// The Stores note of the preview (?laeden=1 opens the page "Stores & prices"; laeden=leer: empty note). The example is
// tests/fixtures/lists/Stores.md or Läden.md, the same files `pnpm e2e` puts into its vault. The page changes it with the
// same function the plugin uses (src/storesEdit.ts).
import fixture from "bc-fixture";
import type { NoteLang } from "../src/noteFormat";
import { editStoresNote, type StoresEdit } from "../src/storesEdit";
import { addDays } from "../src/mealPlan";
import { withUnitsRows } from "./previewUnits";
import { nearNote } from "./previewNearNote";
import { formatCatalog } from "../src/priceCatalogWrite";
import type { StoresResult } from "../src/ui/storesUi";

/** `noKm`: the example without distances (the plan then ranks by prices and per-store cost). */
export function previewStores(
  lang: NoteLang,
  empty: boolean,
  render: () => void,
  noKm = false,
  lidl = false,
  states = false,
  near: string | null = null,
) {
  const example = lang === "de" ? fixture.stores : fixture.storesEn;
  let text = empty ? "" : noKm ? example.replace(/^- (Distance|Entfernung):.*\n/gm, "") : example;
  // ?lidl=1: a Lidl store with its offer region (the Lidl flyer button of the bar).
  if (lidl)
    text += `${text.endsWith("\n") ? "" : "\n"}\n## Lidl Musterstadt\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n- Region: 901\n`;
  if (states && !empty) text += MARKET_STATES;
  // ?nahe=leer|ort|liste: the note of "Where do you shop?" (dev/previewNearNote.ts).
  if (near) text = nearNote(lang, near, text);
  return {
    text: () => text,
    set: (next: string) => void (text = next),
    edit: (e: StoresEdit): Promise<StoresResult> => {
      const heading = lang === "de" ? "# Läden\n" : "# Stores\n";
      const r = editStoresNote(text || heading, e, lang);
      if (r.reason === "written") text = r.text;
      render();
      return Promise.resolve(r.reason);
    },
  };
}

/** Day placeholders of the example prices note: {{mon}} and {{sun}} (this week), {{today}}, {{fetched}} and {{-1}} (days from today). */
export function datedNote(text: string, today: string): string {
  const day = (n: number) => addDays(today, n);
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  return text
    .replace(/\{\{mon\}\}/g, day(-dow))
    .replace(/\{\{sun\}\}/g, day(6 - dow))
    .replace(/\{\{today\}\}/g, today)
    .replace(/\{\{fetched\}\}/g, `${today}T08:00`)
    .replace(/\{\{(-?\d+)\}\}/g, (_m, n: string) => day(Number(n)));
}

/** The fetched-prices note of "Aldi" in the preview (?preise=1); none without the parameter. */
export function previewCatalogs(
  lang: NoteLang,
  on: boolean,
  today: string,
  ageDays = 0,
  units = false,
): Record<string, string> {
  if (!on) return {};
  // `ageDays`: the note is that many days old (its offer week and fetch day lie in the past: the stale banner).
  const note = lang === "de" ? fixture.pricesAldi : fixture.pricesAldiEn;
  return { "aldi-nord": datedNote(units ? withUnitsRows(note, lang) : note, addDays(today, -ageDays)) };
}

/** The id of the flyer of the week that holds `today` (Monday to Saturday), in the shape of Lidl's flyer ids. */
function flyerIdOf(today: string): string {
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const dmy = (day: string) => day.split("-").reverse().join("-");
  return `aktionsprospekt-${dmy(addDays(today, -dow))}-${dmy(addDays(today, 5 - dow))}-reg901`;
}

/**
 * The prices note of the Lidl store after a flyer of this week was read on an earlier day and not accepted (?lidl=gelesen): only the header with
 * `tried` and yesterday's attempt, so that the button "Read the flyer again" appears. With `refusedToday` (?lidl=heute) there is no flyer and
 * today's attempt ended in a refusal: the day is closed.
 */
export function lidlReadNote(lang: NoteLang, today: string, refusedToday = false): Record<string, string> {
  const header = {
    chain: "lidl",
    format: "chain",
    market: "DE90001",
    region: "901",
    sources: [],
    misses: [],
    parser: "lidl@1",
    // ?lidl=heute: nothing was read, the answer today was a refusal, so the day is closed and the bar has no button.
    ...(refusedToday ? {} : { tried: `${flyerIdOf(today)}@lidl@1` }),
    attempt: refusedToday ? { day: today, result: "blocked" } : { day: addDays(today, -1), result: "changed" },
  };
  return {
    lidl: formatCatalog({ header: header as never, offers: [], regular: [] }, "Lidl", lang === "de" ? "de" : "en"),
  };
}

/** ?markt=1: two Penny stores (one market that is not in the list any more, one that is) and a paused Aldi, to see the bar's lines. */
const MARKET_STATES =
  "\n## Penny Köln\n- Chain: penny\n- Market: 555555 · Penny, Weg 9, 50667 Köln\n- Region: 12A-03-45\n" +
  "\n## Penny Nord\n- Chain: penny\n- Market: 555556 · Penny, Weg 7\n- Region: 12A-03-45\n";

/** The notes that go with ?markt=1: Penny's market 555555 is listed as unlisted (the second market 555556 is tried), Aldi was refused the day before (the automatic fetch is paused). */
export function marketStateCatalogs(today: string): Record<string, string> {
  const day = addDays(today, -1);
  const note = (name: string, header: object): string =>
    formatCatalog(
      { header: { format: "chain", sources: [], misses: [], ...header } as never, offers: [], regular: [] },
      name,
      "en",
    );
  return {
    penny: note("Penny", {
      chain: "penny",
      market: "555555",
      region: "12A-03-45",
      attempt: { day, result: "ok" },
      unlisted: [
        { id: "555555", day },
        { id: "555556", day },
      ],
    }),
    "aldi-nord": note("Aldi Nord", { chain: "aldi-nord", attempt: { day, result: "blocked" } }),
  };
}
