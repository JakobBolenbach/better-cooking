// Parts of the item views of the page "Purchase history" (ADR 0014 "History view", part 10): the unit price as text, the offer marker and the quiet
// picture of the unit price over time. View only, no Obsidian.
import { formatDate, tr } from "../i18n";
import type { ItemPurchase, PerUnit, UnitPrice } from "../receiptItems";
import type { LineKind } from "../receipts/types";
import { euro } from "./receiptHistoryParts";

const PER_KEY = { kg: "receiptItemUnitKg", l: "receiptItemUnitL", piece: "receiptItemUnitPiece" } as const;

/** The word of a unit alone: "per kg" ("je kg"). */
export const perWord = (per: PerUnit): string => tr(PER_KEY[per]);

/** "1,09 € per l". */
export const unitText = (u: UnitPrice, lang: string): string => `${euro(u.cents, lang)} ${perWord(u.per)}`;

/** The marker of an offer (the label of the shared marks); a regular price and an unknown kind have none (only a line the user confirmed is regular, so no sign is the quiet default). */
export function OfferMark(p: { kind: LineKind }) {
  return p.kind === "offer" ? (
    <span class="rz-marke rz-marke-ausprobieren rz-art-marke">{tr("receiptsKindOffer")}</span>
  ) : null;
}

const W = 300;
const H = 56;
const PAD = 6;
/** More points than this smear into one blob on a phone: the picture keeps this many, the cheapest and the dearest among them. */
const MAX_POINTS = 60;

interface Dot {
  cents: number;
  kind: LineKind;
  day: number;
  date: string;
}

/** At most `MAX_POINTS` of the dots, evenly picked from the oldest to the newest, with the first, the last, the cheapest and the dearest kept. */
function thin(dots: Dot[]): Dot[] {
  if (dots.length <= MAX_POINTS) return dots;
  const step = Math.ceil(dots.length / MAX_POINTS);
  const keep = new Set(dots.flatMap((_, i) => (i % step === 0 ? [i] : [])));
  keep.add(dots.length - 1);
  keep.add(dots.reduce((m, d, i) => (d.cents < dots[m].cents ? i : m), 0));
  keep.add(dots.reduce((m, d, i) => (d.cents > dots[m].cents ? i : m), 0));
  return [...keep].sort((x, y) => x - y).map((i) => dots[i]);
}

/**
 * The unit prices of one base unit over time, oldest to newest, one dot per purchase placed by its date, a ring for an offer (a shape, not only a colour).
 * A picture only: the list under it has every number, so it is hidden from the screen reader and carries one sentence with the first and last price and
 * date instead. None under two points.
 */
export function Trend(p: { purchases: readonly ItemPurchase[]; per: PerUnit; lang: string }) {
  const all: Dot[] = p.purchases
    .filter((x) => x.unitPrice?.per === p.per)
    .reverse()
    .map((x) => ({
      cents: x.unitPrice?.cents ?? 0,
      kind: x.kind,
      day: Date.parse(`${x.date}T00:00:00Z`),
      date: x.date,
    }));
  if (all.length < 2) return null;
  const dots = thin(all);
  const lo = Math.min(...dots.map((x) => x.cents));
  const hi = Math.max(...dots.map((x) => x.cents));
  const span = all[all.length - 1].day - all[0].day;
  // All on one day: evenly spaced instead of on top of each other.
  const at = (d: Dot, i: number) =>
    PAD + (span > 0 ? (d.day - all[0].day) / span : i / (dots.length - 1)) * (W - 2 * PAD);
  const y = (c: number) => (hi === lo ? H / 2 : H - PAD - ((c - lo) * (H - 2 * PAD)) / (hi - lo));
  const first = all[0];
  const last = all[all.length - 1];
  const label = tr("receiptItemTrend", {
    unit: perWord(p.per),
    first: euro(first.cents, p.lang),
    firstDate: formatDate(first.date),
    last: euro(last.cents, p.lang),
    lastDate: formatDate(last.date),
  });
  return (
    <svg class="rz-art-verlauf" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <polyline points={dots.map((d, i) => `${at(d, i)},${y(d.cents)}`).join(" ")} class="rz-art-linie" />
      {dots.map((d, i) => (
        <circle
          key={i}
          cx={at(d, i)}
          cy={y(d.cents)}
          r={3.5}
          class={d.kind === "offer" ? "rz-art-ring" : "rz-art-punkt"}
        />
      ))}
    </svg>
  );
}
