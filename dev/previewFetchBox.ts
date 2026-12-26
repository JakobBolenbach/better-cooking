// Preview of the box of "Fetch prices" with the notes behind it (#704), with ?laeden=1: ?holen=kasten-frisch (all offers of this week),
// ?holen=kasten-pause (Penny paused after a changed page, its offers still hold), ?holen=kasten-montag (Aldi Süd holds only next week's flyer),
// ?holen=kasten-teil (a run that read Penny in part), ?holen=kasten-probleme (offers of last week, a paused chain without current offers and
// chains that did not answer).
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
  return { stores: STORES, catalogs, entries };
}
