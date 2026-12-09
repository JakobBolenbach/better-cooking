// The review screen (ADR 0014 "Review screen and sum check"): the lines as the parser read them, each cell correctable, the chain, date and printed total, one
// status band at the top (the sum check and the duplicate warning), the price-book parts only when the price book is in use (ADR 0020), the box "Keep the original" and Save. Nothing is written before Save. No
// receipt is typed here and no line can be added. Part of the UI from src/ui/receiptsPage.tsx, without Obsidian.
import { useEffect, useState } from "preact/hooks";
import { readAnswerDate } from "../receipts/dateForms";
import { todayIso } from "../parse";
import { decimalSeparator, tr } from "../i18n";
import { moneyCell } from "../receiptEdit";
import { problems, validDate } from "../receiptNote";
import type { ReceiptDraft, SaveOutcome } from "../receiptsService";
import { formatCents } from "../receipts/amounts";
import { COMMON_CHAINS } from "../receipts/chainNames";
import { difference } from "../receipts/sumCheck";
import type { Receipt } from "../receipts/types";
import { Icon } from "./icons";
import { feedRowOf } from "../receiptFeed";
import { PriceBookBar, PriceBookBox, usePriceBook } from "./receiptFeedBox";
import { ReviewAiOffer } from "./receiptAiBox";
import { StatusBand } from "./receiptBand";
import { ReviewFooter } from "./receiptFooter";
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

export function ReceiptReview(p: {
  draft: ReceiptDraft;
  api: ReceiptsApi;
  onSaved: (r: Extract<SaveOutcome, { ok: true }>) => void;
  /** The corrected receipt, each time it changes (the page decides whether Back and Discard ask first). */
  onEdited: (r: Receipt) => void;
  /** The question "discard your corrections?" is shown in the footer. */
  asking: boolean;
  onDiscard: () => void;
  onKeep: () => void;
  onConfirmDiscard: () => void;
  /** The AI read of the same file replaces this draft (the offer after a general read with a difference). */
  onReplace: (d: ReceiptDraft) => void;
}) {
  const v = useReview(p.draft, p.api);
  const r = v.receipt;
  const edited = p.onEdited;
  useEffect(() => edited(r), [r]);
  // The price comparison is experimental and off by default (ADR 0020): without it the review shows no pack, kind, mark or price book box; item stays (it drives the history).
  const on = p.api.priceBook === true;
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
  // Directly above the buttons: a failed save, then the sentence about what Save does (the box "Keep the original" stays in the page).
  const notice = (
    <>
      {message && (
        <p class="rz-hinweis rz-hinweis-warn" role="alert">
          <Icon n="warnung" large={16} />
          {message}
        </p>
      )}
      <p class="rz-leise rz-bon-fuss-satz">{tr("receiptsSaveWarn")}</p>
    </>
  );
  return (
    <div class="rz-bon">
      <p class="rz-ue-info">{tr("receiptsReviewIntro")}</p>
      <Header r={r} onChange={v.setReceipt} />
      <StatusBand r={r} read={p.draft.receipt} source={p.draft.source} duplicate={v.duplicate} />
      <ReviewAiOffer draft={p.draft} api={p.api} onReplace={p.onReplace} />
      {on && <PriceBookBar disabled={v.selected.size === 0} onMark={v.markRegular} />}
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
            onSelect={(ticked) => v.select(i, ticked)}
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
      <ReviewFooter
        notice={notice}
        saveLabel={difference(r) === 0 ? tr("receiptsSave") : tr("receiptsSaveDifference")}
        saveDisabled={problems(r).length > 0 || busy}
        asking={p.asking}
        onDiscard={p.onDiscard}
        onSave={() => void save()}
        onKeep={p.onKeep}
        onConfirmDiscard={p.onConfirmDiscard}
      />
    </div>
  );
}
