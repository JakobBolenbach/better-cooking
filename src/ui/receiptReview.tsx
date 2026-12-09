// The review screen (ADR 0014 "Review screen and sum check"): the lines as the parser read them, each cell correctable, the chain, date and printed total, one
// line "Sum of lines / printed total" with the difference in red, the duplicate warning, the box "Keep the original" and Save. Nothing is written before Save. No
// receipt is typed here and no line can be added. Part of the UI from src/ui/receiptsPage.tsx, without Obsidian.
import { useState } from "preact/hooks";
import { readAnswerDate } from "../receipts/dateForms";
import { todayIso } from "../parse";
import { decimalSeparator, tr } from "../i18n";
import { moneyCell } from "../receiptEdit";
import { chainKnown, problems, safeChain, validDate } from "../receiptNote";
import type { ReceiptDraft, SaveOutcome } from "../receiptsService";
import { formatCents } from "../receipts/amounts";
import { COMMON_CHAINS, isCommonChain } from "../receipts/chainNames";
import { GENERIC_PARSER } from "../receipts/genericLayout";
import { checkValue, difference, linesSum, vatMismatches } from "../receipts/sumCheck";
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

function Summary(p: { r: Receipt }) {
  const { r } = p;
  const diff = difference(r);
  const mismatch = vatMismatches(r);
  return (
    <div class="rz-bon-summe" role="status">
      <p class={diff === 0 ? "rz-leise" : "rz-bon-abweichung"}>
        {tr("receiptsSum", { sum: formatCents(linesSum(r.lines), sep()), total: formatCents(r.totalCents, sep()) })}
      </p>
      {diff !== 0 && (
        <p class="rz-bon-abweichung">{tr("receiptsDifference", { diff: checkValue(r).replace(".", sep()) })}</p>
      )}
      {mismatch.length > 0 && <p class="rz-leise">{tr("receiptsVatMismatch", { classes: mismatch.join(", ") })}</p>}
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
  const book = usePriceBook(p.api, r.chain);
  const [keep, setKeep] = useState(p.api.keepOriginalPreset && !!p.draft.original);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const save = async () => {
    setBusy(true);
    setMessage("");
    const out = await p.api.save(p.draft, r, keep && !!p.draft.original, book.feed);
    setBusy(false);
    if (out.ok) p.onSaved(out);
    else setMessage(out.message);
  };
  return (
    <div class="rz-bon">
      <p class="rz-ue-info">{tr("receiptsReviewIntro")}</p>
      <Header r={r} onChange={v.setReceipt} />
      <Hints r={r} read={p.draft.receipt} source={p.draft.source} />
      <ReviewAiOffer draft={p.draft} api={p.api} onReplace={p.onReplace} />
      <Summary r={r} />
      <p class="rz-leise">{tr("receiptsKindNote")}</p>
      <div>
        <button type="button" class="rz-knopf rz-knopf-klein" disabled={v.selected.size === 0} onClick={v.markRegular}>
          {tr("receiptsMarkRegular")}
        </button>
      </div>
      <ul class="rz-bon-liste">
        {r.lines.map((l, i) => (
          <ReviewLine
            key={v.ids[i]}
            line={l}
            packHint={v.hints[i] ?? ""}
            rev={v.revs[i] ?? 0}
            selected={v.selected.has(i)}
            fed={book.feed && !!feedRowOf(l)}
            onSelect={(on) => v.select(i, on)}
            onPatch={(patch) => v.patch(i, patch)}
            onRemove={() => v.remove(i)}
          />
        ))}
      </ul>
      {v.duplicate && (
        <p class="rz-hinweis rz-hinweis-warn">
          <Icon n="warnung" large={16} />
          {tr("receiptsDuplicate", { path: v.duplicate })} {!r.time && tr("receiptsDuplicateWeak")}
        </p>
      )}
      {p.api.priceBook === true && <PriceBookBox receipt={r} book={book} chain={r.chain} />}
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
      <p class="rz-leise">{tr("receiptsSaveWarn")}</p>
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
