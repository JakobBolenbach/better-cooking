// The open form of one line of the review (ADR 0014; the reading row around it is src/ui/receiptLineRow.tsx): the printed name, quantity, unit price, total, item, pack and kind as cells the user can correct, and a box to select the
// line. A cell that does not read as an amount is marked and changes nothing. Rows without a price of their own (a deposit) show only what they have.
// Part of the UI from src/ui/receiptReview.tsx, without Obsidian.
import { useState } from "preact/hooks";
import { decimalSeparator, tr } from "../i18n";
import { kindOf, moneyCell, qtyCell } from "../receiptEdit";
import { formatCents, formatQty } from "../receipts/amounts";
import type { ReceiptLine } from "../receipts/types";
import { Icon } from "./icons";

/** A text cell that reads on every keystroke: an empty or unreadable cell is marked, a readable one is passed on. The field keeps what is typed (no value is forced back into it); a new `key` shows a changed value. */
function Cell(p: {
  label: string;
  value: string;
  mode?: "text" | "decimal";
  wide?: boolean;
  onValue: (text: string) => boolean;
  children?: preact.ComponentChildren;
}) {
  const [bad, setBad] = useState(false);
  return (
    <label class={`rz-feld rz-bon-zelle${p.wide ? " rz-bon-breit" : ""}`}>
      <span class="rz-feld-name">{p.label}</span>
      <input
        type="text"
        inputMode={p.mode === "decimal" ? "decimal" : undefined}
        defaultValue={p.value}
        aria-invalid={bad ? "true" : undefined}
        class={bad ? "rz-bon-falsch" : undefined}
        onInput={(e) => setBad(!p.onValue((e.target as HTMLInputElement).value))}
      />
      {p.children}
    </label>
  );
}

export interface LineProps {
  line: ReceiptLine;
  /** The pack size an earlier receipt had; shown as a suggestion, never filled in. */
  packHint: string;
  selected: boolean;
  /** The price book is in use (ADR 0020): only then the box to mark the line and the cells pack and kind are shown (item always). */
  priceBook: boolean;
  /** The line goes into the price book on Save (the box is on and the line qualifies). */
  fed?: boolean;
  /** Changes when the host sets a cell itself (the suggested pack), so the cell shows it. */
  rev: number;
  onSelect: (on: boolean) => void;
  onPatch: (patch: Partial<ReceiptLine>) => void;
  onRemove: () => void;
}

/** The cells of a line that only the price book needs (pack and kind); shown only with the price comparison on (ADR 0020). The item cell is always there: it drives the history categories. */
function PriceBookCells(p: Pick<LineProps, "packHint" | "rev" | "onPatch"> & { line: ReceiptLine }) {
  const { line: l } = p;
  return (
    <>
      <Cell
        key={`pack${p.rev}`}
        label={tr("receiptsLinePack")}
        value={l.pack}
        onValue={(t) => (p.onPatch({ pack: t }), true)}
      >
        {!l.pack && p.packHint && (
          <button
            type="button"
            class="rz-knopf rz-knopf-klein"
            title={tr("receiptsLinePackSuggestedHint")}
            onClick={() => p.onPatch({ pack: p.packHint })}
          >
            {tr("receiptsLinePackSuggested", { pack: p.packHint })}
          </button>
        )}
      </Cell>
      <label class="rz-feld rz-bon-zelle">
        <span class="rz-feld-name">{tr("receiptsLineKind")}</span>
        <select
          class="dropdown"
          value={l.kind}
          onChange={(e) => p.onPatch({ kind: kindOf((e.target as HTMLSelectElement).value) })}
        >
          <option value="">{tr("receiptsKindNone")}</option>
          <option value="regular">{tr("receiptsKindRegular")}</option>
          <option value="offer">{tr("receiptsKindOffer")}</option>
        </select>
      </label>
    </>
  );
}

export function ReviewLine(p: LineProps) {
  const { line: l } = p;
  const sep = decimalSeparator() as "," | ".";
  const money = (c: number | undefined) => (c === undefined ? "" : formatCents(c, sep));
  const name = l.name || "?";
  // A money cell that is read: `key` names the field of the line; an empty cell takes an optional amount away.
  const amount = (key: "unitCents" | "totalCents" | "depositCents", optional: boolean) => (text: string) => {
    const v = moneyCell(text);
    if (v === undefined || (v === null && !optional)) return false;
    p.onPatch({ [key]: v ?? undefined });
    return true;
  };
  return (
    <div class="rz-bon-form">
      <div class="rz-bon-kopf">
        {p.priceBook && (
          <input
            type="checkbox"
            class="rz-bon-haken"
            checked={p.selected}
            aria-label={tr("receiptsSelect", { name })}
            onChange={(e) => p.onSelect((e.target as HTMLInputElement).checked)}
          />
        )}
        <Cell label={tr("receiptsLineName")} value={l.name} wide onValue={(t) => (p.onPatch({ name: t }), true)} />
        <button type="button" class="rz-symbol" aria-label={tr("receiptsRemoveLine", { name })} onClick={p.onRemove}>
          <Icon n="papierkorb" large={18} />
        </button>
      </div>
      <div class="rz-bon-felder">
        {l.depositCents !== undefined ? (
          <Cell
            label={tr("receiptsLineDeposit")}
            mode="decimal"
            value={money(l.depositCents)}
            onValue={amount("depositCents", false)}
          />
        ) : (
          <>
            <Cell
              label={tr("receiptsLineQty")}
              mode="decimal"
              value={l.qty === undefined ? "" : formatQty(l.qty, sep)}
              onValue={(t) => {
                const v = qtyCell(t);
                if (v === undefined) return false;
                p.onPatch({ qty: v ?? undefined, ...(v === null ? { unit: undefined } : {}) });
                return true;
              }}
            />
            <Cell
              label={tr("receiptsLineUnitPrice")}
              mode="decimal"
              value={money(l.unitCents)}
              onValue={amount("unitCents", true)}
            />
            <Cell
              label={tr("receiptsLineTotal")}
              mode="decimal"
              value={money(l.totalCents)}
              onValue={amount("totalCents", false)}
            >
              {l.discountCents !== undefined && (
                <span class="rz-leise">
                  {tr("receiptsLineDiscount", { amount: formatCents(l.discountCents, sep) })}
                </span>
              )}
            </Cell>
            <Cell label={tr("receiptsLineItem")} value={l.item} onValue={(t) => (p.onPatch({ item: t }), true)} />
            {p.priceBook && <PriceBookCells line={l} packHint={p.packHint} rev={p.rev} onPatch={p.onPatch} />}
          </>
        )}
      </div>
      {p.fed && <p class="rz-leise rz-bon-preisbuch">{tr("receiptsLineFed")}</p>}
    </div>
  );
}
