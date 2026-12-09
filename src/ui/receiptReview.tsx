// The review screen (ADR 0014 "Review screen and sum check"): the lines as the parser read them, each cell correctable, the chain, date and printed total, one
// status band at the top (the sum check and the duplicate warning), the price-book parts only when the price book is in use (ADR 0020), the box "Keep the original" and Save. Nothing is written before Save. No
// receipt is typed here and no line can be added. Part of the UI from src/ui/receiptsPage.tsx, without Obsidian.
import { useState } from "preact/hooks";
import { readAnswerDate } from "../receipts/dateForms";
import { todayIso } from "../parse";
import { decimalSeparator, locale, tr } from "../i18n";
import { moneyCell, withoutPriceBookCells } from "../receiptEdit";
import { formatEuro } from "../storesView";
import { chainKnown, problems, safeChain, validDate } from "../receiptNote";
import type { ReceiptDraft, SaveOutcome } from "../receiptsService";
import { formatCents } from "../receipts/amounts";
import { COMMON_CHAINS, isCommonChain } from "../receipts/chainNames";
import { GENERIC_PARSER } from "../receipts/genericLayout";
import { difference, linesSum, vatMismatches } from "../receipts/sumCheck";
import type { Receipt } from "../receipts/types";
import { Icon } from "./icons";
import { feedRowOf } from "../receiptFeed";
import { PriceBookBox, usePriceBook } from "./receiptFeedBox";
import { ReviewAiOffer } from "./receiptAiBox";
import { ReviewLine } from "./receiptLine";
import { useReview } from "./receiptReviewState";
import type { ReceiptsApi } from "./receiptsUi";

const sep = () => decimalSeparator() as "," | ".";

function Header(p: { r: Receipt; onChange: (r: Receipt) => void }) {
  const { r } = p;
  const text = (
    label: string,
    value: string,
    set: (v: string) => Receipt,
    mode?: "decimal",
    list?: string,
    bad?: boolean,
  ) => (
    <label class="rz-feld rz-bon-zelle">
      <span class="rz-feld-name">{label}</span>
      <input
        type="text"
        inputMode={mode}
        list={list}
        class={bad ? "rz-bon-falsch" : undefined}
        defaultValue={value}
        onInput={(e) => p.onChange(set((e.target as HTMLInputElement).value))}
      />
    </label>
  );
  return (
    <div class="rz-bon-felder">
      {text(tr("receiptsChain"), r.chain, (v) => ({ ...r, chain: v }), undefined, "rz-bon-laeden")}
      {text(
        tr("receiptsDate"),
        r.date,
        (v) => ({ ...r, date: readAnswerDate(v, todayIso())?.date ?? v.trim() }),
        undefined,
        undefined,
        !validDate(r.date),
      )}
      {text(tr("receiptsTime"), r.time ?? "", (v) => ({ ...r, time: v.trim() || undefined }))}
      {text(
        tr("receiptsTotal"),
        formatCents(r.totalCents, sep()),
        (v) => {
          const c = moneyCell(v);
          return typeof c === "number" ? { ...r, totalCents: c } : r;
        },
        "decimal",
      )}
      <datalist id="rz-bon-laeden">
        {COMMON_CHAINS.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
    </div>
  );
}

/** What the user must do or know before Save: the store and that the lines are to be checked (general reader, AI picture), and the date for every source. */
function Hints(p: { r: Receipt; read: Receipt; source: ReceiptDraft["source"] }) {
  const { r } = p;
  const chain = safeChain(r.chain);
  const generic = r.parser === GENERIC_PARSER;
  // One box for all of it; the store line is the guess until the user changes the field.
  const lines = generic
    ? [
        tr("receiptsGenericNote"),
        ...(r.fallbackFrom ? [tr("receiptsFallbackNote", { chain: r.fallbackFrom })] : []),
        ...(!chain
          ? [tr("receiptsChainAsk")]
          : chain === safeChain(p.read.chain)
            ? [tr("receiptsChainGuessed", { chain })]
            : []),
      ]
    : chain && !chainKnown(chain) && !isCommonChain(chain)
      ? [tr("receiptsChainUnknown")]
      : [];
  // A picture read by the user's own AI: the lines are the model's, and where the strips meet a line may be doubled or missing (said first when the sum is off).
  const ai =
    p.source === "ai-photo" ? [tr("receiptsAiCheck"), ...(difference(r) !== 0 ? [tr("receiptsAiEdge")] : [])] : [];
  // The date hint is for every source: a missing date blocks Save wherever the receipt came from.
  const all = [...ai, ...lines, ...(!validDate(r.date) ? [tr("receiptsDateAsk")] : [])];
  return all.length ? <p class="rz-hinweis rz-hinweis-warn">{all.join(" ")}</p> : null;
}

/** The one status band under the head: the sum check (green when the lines add up to the printed total, otherwise the difference) and the duplicate warning, in one place. */
function StatusBand(p: { r: Receipt; duplicate: string | undefined }) {
  const { r } = p;
  const diff = difference(r);
  const mismatch = vatMismatches(r);
  const bad = diff !== 0 || !!p.duplicate;
  const euro = (cents: number) => formatEuro(cents / 100, locale());
  return (
    <div class={`rz-hinweis ${bad ? "rz-hinweis-warn" : "rz-hinweis-ok"} rz-bon-band`} role="status">
      <Icon n={bad ? "warnung" : "haken"} large={16} />
      <div class="rz-bon-band-text">
        {diff === 0 ? (
          <p>{tr("receiptsSumOk", { total: euro(r.totalCents) })}</p>
        ) : (
          <p>
            {tr("receiptsSumOff", {
              diff: euro(Math.abs(diff)),
              sum: euro(linesSum(r.lines)),
              total: euro(r.totalCents),
            })}
          </p>
        )}
        {mismatch.length > 0 && <p>{tr("receiptsVatMismatch", { classes: mismatch.join(", ") })}</p>}
        {p.duplicate && (
          <p>
            {tr("receiptsDuplicate", { path: p.duplicate })} {!r.time && tr("receiptsDuplicateWeak")}
          </p>
        )}
      </div>
    </div>
  );
}

export function ReceiptReview(p: {
  draft: ReceiptDraft;
  api: ReceiptsApi;
  onSaved: (r: Extract<SaveOutcome, { ok: true }>) => void;
  onCancel: () => void;
  /** The AI read of the same file replaces this draft (the offer after a general read with a difference). */
  onReplace: (d: ReceiptDraft) => void;
}) {
  const v = useReview(p.draft, p.api);
  const r = v.receipt;
  // The price comparison is experimental and off by default (ADR 0020): without it the review shows no price-book part and writes none.
  const on = p.api.priceBook === true;
  const book = usePriceBook(p.api, r.chain);
  const [keep, setKeep] = useState(p.api.keepOriginalPreset && !!p.draft.original);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const save = async () => {
    setBusy(true);
    setMessage("");
    const out = await p.api.save(p.draft, on ? r : withoutPriceBookCells(r), keep && !!p.draft.original, book.feed);
    setBusy(false);
    if (out.ok) p.onSaved(out);
    else setMessage(out.message);
  };
  return (
    <div class="rz-bon">
      <p class="rz-ue-info">{tr("receiptsReviewIntro")}</p>
      <Header r={r} onChange={v.setReceipt} />
      <StatusBand r={r} duplicate={v.duplicate} />
      <Hints r={r} read={p.draft.receipt} source={p.draft.source} />
      <ReviewAiOffer draft={p.draft} api={p.api} onReplace={p.onReplace} />
      {on && (
        <>
          <p class="rz-leise">{tr("receiptsKindNote")}</p>
          <div>
            <button
              type="button"
              class="rz-knopf rz-knopf-klein"
              disabled={v.selected.size === 0}
              onClick={v.markRegular}
            >
              {tr("receiptsMarkRegular")}
            </button>
          </div>
        </>
      )}
      <ul class="rz-bon-liste">
        {r.lines.map((l, i) => (
          <ReviewLine
            key={v.ids[i]}
            line={l}
            packHint={v.hints[i] ?? ""}
            rev={v.revs[i] ?? 0}
            selected={v.selected.has(i)}
            priceBook={on}
            fed={book.feed && !!feedRowOf(l)}
            onSelect={(on) => v.select(i, on)}
            onPatch={(patch) => v.patch(i, patch)}
            onRemove={() => v.remove(i)}
          />
        ))}
      </ul>
      {on && <PriceBookBox receipt={r} book={book} chain={r.chain} />}
      <label class="rz-haken-zeile">
        <input
          type="checkbox"
          checked={keep && !!p.draft.original}
          disabled={!p.draft.original}
          onChange={(e) => setKeep((e.target as HTMLInputElement).checked)}
        />
        {tr("receiptsKeepOriginal")}
      </label>
      <p class="rz-leise">{p.draft.original ? tr("receiptsKeepOriginalHint") : tr("receiptsNoOriginalForText")}</p>
      {message && (
        <p class="rz-hinweis rz-hinweis-warn" role="alert">
          <Icon n="warnung" large={16} />
          {message}
        </p>
      )}
      <div class="rz-bon-fuss">
        <button type="button" class="rz-knopf" onClick={p.onCancel}>
          {tr("receiptsCancel")}
        </button>
        <button
          type="button"
          class="rz-knopf rz-knopf-haupt"
          disabled={problems(r).length > 0 || busy}
          onClick={() => void save()}
        >
          {difference(r) === 0 ? tr("receiptsSave") : tr("receiptsSaveDifference")}
        </button>
      </div>
    </div>
  );
}
