// One line of the review as a reading row (issue #514), like a row of the shopping list: the printed name left (the item below it, quiet), "4 × 0,79" quiet below,
// the line total right. The whole row is a button (the mark of the price book sits next to it, so marking does not need every row opened) that opens the fields of the line below it (src/ui/receiptLine.tsx). A line with a problem starts open and
// is marked with an icon and a hidden word, not by colour alone. Part of the UI from src/ui/receiptReview.tsx, without Obsidian.
import { decimalSeparator, tr } from "../i18n";
import { lineProblems, lineStartsOpen } from "../receiptEdit";
import { formatCents, formatQty } from "../receipts/amounts";
import type { ReceiptLine } from "../receipts/types";
import { Icon } from "./icons";
import { FoldBody, useFold } from "./receiptFold";
import { ReviewLine, type LineProps } from "./receiptLine";

/** What the row says under the name: "4 × 0,79" (with the unit of a weight), or the word for a deposit. */
export function lineQuiet(l: ReceiptLine, sep: "," | "."): string {
  if (l.depositCents !== undefined && l.totalCents === undefined) return tr("receiptsLineDeposit");
  const qty = l.qty === undefined ? "" : `${formatQty(l.qty, sep)}${l.unit ? ` ${l.unit}` : ""}`;
  const unit = l.unitCents === undefined ? "" : formatCents(l.unitCents, sep);
  const times = qty && unit ? `${qty} × ${unit}` : qty || unit;
  // A line with a total and a deposit: the total as usual, the deposit quietly after it.
  const deposit =
    l.depositCents !== undefined ? tr("receiptsLineDepositPlus", { amount: formatCents(l.depositCents, sep) }) : "";
  return [times, deposit].filter(Boolean).join(" ");
}

export function ReviewRow(p: LineProps) {
  const { line: l } = p;
  const sep = decimalSeparator() as "," | ".";
  const fold = useFold(() => lineStartsOpen(l));
  const wrong = lineProblems(l).length > 0;
  const amount = l.totalCents ?? l.depositCents;
  const quiet = lineQuiet(l, sep);
  return (
    <li class={`rz-bon-zeile${fold.open ? " offen" : ""}${wrong ? " falsch" : ""}`}>
      <div class="rz-bon-lesezeile">
        {p.priceBook && (
          <input
            type="checkbox"
            class="rz-bon-haken"
            checked={p.selected}
            aria-label={tr("receiptsSelect", { name: l.name || "?" })}
            onChange={(e) => p.onSelect((e.target as HTMLInputElement).checked)}
          />
        )}
        <button
          type="button"
          class="rz-bon-lesen"
          ref={fold.button}
          aria-expanded={fold.open}
          aria-controls={fold.id}
          onClick={fold.toggle}
        >
          <span class="rz-bon-lesen-text">
            <span class="rz-bon-lesen-name">
              {wrong && (
                <>
                  <Icon n="warnung" large={16} />
                  <span class="rz-sr">{tr("receiptsLineCheck")}</span>
                </>
              )}
              {l.name || "?"}
            </span>
            {l.item && <span class="rz-bon-lesen-leise">{l.item}</span>}
            {quiet && <span class="rz-bon-lesen-leise">{quiet}</span>}
            {p.fed && <span class="rz-bon-lesen-leise rz-bon-preisbuch">{tr("receiptsLineFed")}</span>}
          </span>
          <span class="rz-bon-lesen-summe">
            {amount === undefined ? "?" : formatCents(amount, sep)}
            {l.discountCents !== undefined && (
              <span class="rz-bon-lesen-leise">
                {tr("receiptsLineDiscount", { amount: formatCents(l.discountCents, sep) })}
              </span>
            )}
          </span>
          <Icon n="unten" large={18} className="rz-bon-lesen-pfeil" />
        </button>
      </div>
      <FoldBody fold={fold}>
        <ReviewLine {...p} />
      </FoldBody>
    </li>
  );
}
