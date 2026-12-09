// The box "Add regular prices to my price book" of the review (ADR 0014 "Review screen", "Store"): on by default, but only where a stop of the receipt's chain is in
// use (the plugin writes the name of that stop into the Store cell and creates none); otherwise off, with the reason. It says how many lines would go in: only lines
// confirmed as regular price with a pack size, and weighed lines. Part of the UI from src/ui/receiptReview.tsx, without Obsidian.
import { useEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import { feedRowsOf } from "../receiptFeed";
import type { FeedOutcome } from "../receiptsService";
import type { Receipt } from "../receipts/types";
import type { ReceiptsApi } from "./receiptsUi";

/** Whether the rows go in: the user's box, only with a stop of the chain in use. `stop` is undefined while the question is open, null when there is none. */
export function usePriceBook(api: ReceiptsApi, chain: string) {
  const [stop, setStop] = useState<string | null | undefined>(undefined);
  const [on, setOn] = useState(true);
  const live = useRef(0);
  useEffect(() => {
    // The price comparison is off (ADR 0020): no question about the Stores note, no box, nothing goes into the price book.
    if (api.priceBook !== true) return;
    const mine = ++live.current;
    setStop(undefined);
    void api.priceBookStop(chain).then((s) => mine === live.current && setStop(s ?? null));
  }, [chain]);
  return { stop, feed: api.priceBook === true && typeof stop === "string" && on, setOn };
}

/** The sentence about offer and regular price and the action to confirm the marked lines (only with the price comparison on). */
export function PriceBookBar(p: { disabled: boolean; onMark: () => void }) {
  return (
    <>
      <p class="rz-leise">{tr("receiptsKindNote")}</p>
      <div>
        <button type="button" class="rz-knopf rz-knopf-klein" disabled={p.disabled} onClick={p.onMark}>
          {tr("receiptsMarkRegular")}
        </button>
      </div>
    </>
  );
}

export function PriceBookBox(p: { receipt: Receipt; book: ReturnType<typeof usePriceBook>; chain: string }) {
  const { stop, feed, setOn } = p.book;
  const count = feedRowsOf(p.receipt).length;
  return (
    <>
      <label class="rz-haken-zeile">
        <input
          type="checkbox"
          checked={feed}
          disabled={typeof stop !== "string"}
          onChange={(e) => setOn((e.target as HTMLInputElement).checked)}
        />
        {tr("receiptsFeed")}
      </label>
      {stop === null && <p class="rz-leise">{tr("receiptsFeedNoStop", { chain: p.chain })}</p>}
      {typeof stop === "string" && (
        <p class="rz-leise">
          {count > 0 ? tr("receiptsFeedLines", { count: String(count), store: stop }) : tr("receiptsFeedNone")}
        </p>
      )}
      <p class="rz-leise">{tr("receiptsFeedHint")}</p>
    </>
  );
}

/** What Save did to the price book, in words (the receipt itself is saved in every case). */
export function fedMessage(fed: FeedOutcome): string {
  if ("error" in fed) return tr("receiptsFedFailed", { error: fed.error });
  if (fed.noStop) return tr("receiptsFedNoStop");
  const parts = (
    [
      ["receiptsFedAdded", fed.added],
      ["receiptsFedUpdated", fed.updated],
      ["receiptsFedRemoved", fed.removed],
      ["receiptsFedSkipped", fed.skipped],
    ] as const
  ).flatMap(([key, count]) => (count > 0 ? [tr(key, { count: String(count) })] : []));
  return tr("receiptsFed", { parts: parts.length ? parts.join(", ") : tr("receiptsFedNothing") });
}
