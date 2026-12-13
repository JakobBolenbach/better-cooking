// Parts of the item views of the page "Purchase history" (ADR 0014 "History view", part 10): the unit price as text, the offer marker and the quiet
// picture of the unit price over time. View only, no Obsidian.
import { tr } from "../i18n";
import type { ItemPurchase, PerUnit, UnitPrice } from "../receiptItems";
import type { LineKind } from "../receipts/types";
import { euro } from "./receiptHistoryParts";

const PER_KEY = { kg: "receiptItemPerKg", l: "receiptItemPerL", piece: "receiptItemPerPiece" } as const;

/** "1,09 € per l". */
export const unitText = (u: UnitPrice, lang: string): string => tr(PER_KEY[u.per], { price: euro(u.cents, lang) });

/** The word of a unit alone, "per kg" ("je kg"), for a picture's text. */
export const perWord = (per: PerUnit): string => tr(PER_KEY[per], { price: "" }).trim();

/** The marker of an offer; a regular price and an unknown kind have none (only a line the user confirmed is regular, so no sign is the quiet default). */
export function OfferMark(p: { kind: LineKind }) {
  return p.kind === "offer" ? <span class="rz-art-angebot">{tr("receiptsKindOffer")}</span> : null;
}

const W = 300;
const H = 56;
const PAD = 6;

/**
 * The unit prices of one base unit, oldest to newest, one dot per purchase evenly spaced, a ring for an offer (a shape, not only a colour). A picture
 * only: the list under it has every number, so it is hidden from the screen reader and carries one sentence instead. None under two points.
 */
export function Trend(p: { purchases: readonly ItemPurchase[]; per: PerUnit; lang: string }) {
  const points = p.purchases
    .filter((x) => x.unitPrice?.per === p.per)
    .reverse()
    .map((x) => ({ cents: x.unitPrice?.cents ?? 0, kind: x.kind }));
  if (points.length < 2) return null;
  const lo = Math.min(...points.map((x) => x.cents));
  const hi = Math.max(...points.map((x) => x.cents));
  const at = (i: number) => PAD + (i * (W - 2 * PAD)) / (points.length - 1);
  const y = (c: number) => (hi === lo ? H / 2 : H - PAD - ((c - lo) * (H - 2 * PAD)) / (hi - lo));
  const label = tr("receiptItemTrend", {
    unit: perWord(p.per),
    first: euro(points[0].cents, p.lang),
    last: euro(points[points.length - 1].cents, p.lang),
  });
  return (
    <svg class="rz-art-verlauf" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <polyline points={points.map((x, i) => `${at(i)},${y(x.cents)}`).join(" ")} class="rz-art-linie" />
      {points.map((x, i) => (
        <circle
          key={i}
          cx={at(i)}
          cy={y(x.cents)}
          r={3.5}
          class={x.kind === "offer" ? "rz-art-ring" : "rz-art-punkt"}
        />
      ))}
    </svg>
  );
}
