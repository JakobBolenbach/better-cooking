// Preview of the box of "Fetch prices" with the notes behind it (#704), with ?laeden=1: ?holen=kasten-frisch (all offers of this week),
// ?holen=kasten-pause (Penny paused after a changed page, its offers still hold), ?holen=kasten-montag (Aldi Süd holds only next week's flyer),
// ?holen=kasten-teil (a run that read Penny in part), ?holen=kasten-probleme (offers of last week, a paused chain without current offers and
// chains that did not answer), ?holen=kasten-leer (no prices, a damaged note, no offers yet), ?holen=kasten-alt (ended offers, only the
// preview of this week, offers a week ahead), ?holen=kasten-gesperrt (three paused chains: ended offers, no prices, offers that hold; the
// summary has nothing left to say), ?holen=kasten-handbetrieb (the same with the automatic fetch off), ?holen=kasten-orte (a market that is
// not listed any more and rows that cannot be measured).
import { addDays } from "../src/dates";
import type { RunEntry } from "../src/fetchStatus";
import type { CatalogHeader } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { todayIso } from "../src/parse";

const STORES = `# Stores

## Branches

| Chain | Store | Address | Coordinates | Id | Use |
| --- | --- | --- | --- | --- | --- |
| Aldi Nord | Aldi Nord | | | | yes |
| Aldi Süd | Aldi Süd | | | | yes |

## Penny
- Chain: penny
- Market: 100001 · Penny, Beispielweg 1, 50667 Köln
- Region: 12A-03-45
`;

const NAMES = { "aldi-nord": "Aldi Nord", "aldi-sued": "Aldi Süd", penny: "Penny" } as const;

/** The note of a chain whose offers are of the week from `from`, fetched on `fetched`. */
function note(id: keyof typeof NAMES, from: string, fetched: string, over: Partial<CatalogHeader> = {}): string {
  const header: CatalogHeader = {
    chain: id,
    format: "chain",
    sources: [],
    misses: [],
    ...(id === "penny" ? { market: "100001", region: "12A-03-45" } : {}),
    fetched: `${fetched}T09:00`,
    week: { from, until: addDays(from, 5) },
    attempt: { day: fetched, result: "ok" },
    ...over,
  };
  const row = { product: "Beispielmilch", brand: "", price: 0.99, amount: "1 l", unitPrice: "", id: "o-1" };
  return formatCatalog({ header, offers: [{ ...row, from, until: addDays(from, 5) }], regular: [] }, NAMES[id], "en");
}

const entry = (
  name: string,
  extra: Partial<RunEntry> = {},
  status: RunEntry["outcome"]["status"] = "ok",
): RunEntry => ({
  name,
  outcome: { status, products: [], urls: [] },
  offers: 0,
  regular: 0,
  ...extra,
});

/** A note that holds an attempt (and, with `rows`, a regular price) and no offers of any week. */
function bare(id: keyof typeof NAMES, over: Partial<CatalogHeader>, rows = false): string {
  const own = id === "penny" ? { market: "100001", region: "12A-03-45" } : {};
  const regular = { product: "Beispielmehl", brand: "", price: 0.79, amount: "1 kg", unitPrice: "", page: "/p/1" };
  return formatCatalog(
    {
      header: { chain: id, format: "chain", sources: [], misses: [], ...own, ...over },
      offers: [],
      regular: rows ? [{ ...regular, seen: todayIso(), kind: "regular", id: "r-1" }] : [],
    },
    NAMES[id],
    "en",
  );
}

const AUTO_ROWS = `
## Ohne Ort
- Chain: fristo

| Chain | Store | Address | Coordinates | Id | Use |
| --- | --- | --- | --- | --- | --- |
| Kaufland | Kaufland | | | | auto |
`;

/** The states without a run (#704): what the box says about the notes themselves. */
function notesOf(mode: string, today: string, monday: string): Partial<PreviewBox> {
  const lastWeek = addDays(monday, -7);
  const paused = (result: "blocked" | "changed") => ({ attempt: { day: today, result } });
  if (mode === "kasten-leer")
    return {
      catalogs: {
        "aldi-sued": note("aldi-sued", monday, today).replace("offers: 1", "offers: 3"),
        penny: bare("penny", { attempt: { day: today, result: "ok" } }, true),
      },
    };
  if (mode === "kasten-alt") {
    const older = addDays(monday, -14);
    return {
      catalogs: {
        "aldi-nord": note("aldi-nord", older, older),
        "aldi-sued": note("aldi-sued", monday, addDays(monday, -1)),
        penny: note("penny", addDays(today, 7), today),
      },
    };
  }
  if (mode === "kasten-gesperrt" || mode === "kasten-handbetrieb")
    return {
      catalogs: {
        "aldi-nord": note("aldi-nord", lastWeek, lastWeek, paused("blocked")),
        "aldi-sued": bare("aldi-sued", paused("changed")),
        penny: note("penny", monday, today, paused("changed")),
      },
      entries: [entry("Aldi Nord", { expired: true }, "blocked"), entry("Aldi Süd", { nothingKept: true }, "changed")],
    };
  if (mode === "kasten-orte")
    return {
      stores: STORES + AUTO_ROWS,
      catalogs: {
        "aldi-nord": note("aldi-nord", monday, today),
        "aldi-sued": note("aldi-sued", monday, today),
        penny: bare("penny", { attempt: { day: today, result: "unlisted" }, unlisted: [{ id: "100001", day: today }] }),
      },
    };
  return {};
}

export interface PreviewBox {
  stores: string;
  catalogs: Record<string, string>;
  entries: RunEntry[] | null;
}

export function previewBox(mode: string | null): PreviewBox | undefined {
  if (!mode?.startsWith("kasten-")) return undefined;
  const today = todayIso();
  const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  const current = (id: keyof typeof NAMES, over: Partial<CatalogHeader> = {}): string => note(id, monday, today, over);
  const catalogs: Record<string, string> = {
    "aldi-nord": current("aldi-nord"),
    "aldi-sued": current("aldi-sued"),
    penny: current("penny"),
  };
  let entries: RunEntry[] | null = null;
  if (mode === "kasten-pause") {
    catalogs.penny = current("penny", { attempt: { day: today, result: "changed" } });
    entries = [entry("Aldi Nord", { offers: 306 }), entry("Aldi Süd", { offers: 118 }), entry("Penny", {}, "changed")];
  }
  if (mode === "kasten-montag") {
    catalogs["aldi-sued"] = note("aldi-sued", addDays(monday, 7), today);
    entries = [entry("Aldi Nord", { nothingDue: true }), entry("Aldi Süd", { nothingDue: true })];
  }
  if (mode === "kasten-teil")
    entries = [
      entry("Aldi Nord", { offers: 306, regular: 14 }),
      entry("Aldi Süd", { offers: 118 }),
      entry("Penny", { offers: 771, gap: "unreadable" }, "partial"),
    ];
  if (mode === "kasten-probleme") {
    const last = addDays(monday, -7);
    catalogs["aldi-sued"] = note("aldi-sued", last, last);
    catalogs.penny = note("penny", last, last, { attempt: { day: today, result: "blocked" } });
    entries = [
      entry("Aldi Nord", { why: "timeout" }, "offline"),
      entry("Aldi Süd", { why: "offline", expired: true }, "offline"),
      entry("Penny", { expired: true }, "blocked"),
    ];
  }
  return { stores: STORES, catalogs, entries, ...notesOf(mode, today, monday) };
}
