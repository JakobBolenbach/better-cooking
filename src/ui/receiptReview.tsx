// The review screen (ADR 0014 "Review screen and sum check"): the lines as the parser read them, each cell correctable, the chain, date and printed total, one
// status band at the top (the sum check and the duplicate warning), the price-book parts only when the price book is in use (ADR 0020), the box "Keep the original" and Save. Nothing is written before Save. No
// receipt is typed here and no line can be added. Part of the UI from src/ui/receiptsPage.tsx, without Obsidian.
import { useEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import { todayIso } from "../parse";
import { dateProblem, withReadableTime } from "../receipts/dateForms";
import { problems } from "../receiptNote";
import type { ReceiptDraft, SaveOutcome } from "../receiptsService";
import { difference } from "../receipts/sumCheck";
import { Icon } from "./icons";
import { feedRowOf } from "../receiptFeed";
import { PriceBookBar, PriceBookBox, usePriceBook } from "./receiptFeedBox";
import { ReviewAiOffer } from "./receiptAiBox";
import { Header } from "./receiptHead";
import { StatusBand } from "./receiptBand";
import { ReviewFooter } from "./receiptFooter";
import { ReviewRow } from "./receiptLineRow";
import type { ReviewLeave } from "./useReviewLeave";
import { useReview } from "./receiptReviewState";
import type { ReceiptSession } from "../receiptSession";
import type { ReceiptsApi } from "./receiptsUi";
import { useSession } from "./useSession";

export function ReceiptReview(p: {
  draft: ReceiptDraft;
  api: ReceiptsApi;
  /** What the user did here and the AI read of the same file live in the session, so they are still there when the page is shown again (#601). */
  session: ReceiptSession;
  onSaved: (r: Extract<SaveOutcome, { ok: true }>) => void;
  /** Back, Esc and Discard: the page decides whether they ask first (src/ui/useReviewLeave.ts). */
  leave: ReviewLeave;
  /** The AI read of the same file replaces this draft (the offer after a general read with a difference). */
  onReplace: (d: ReceiptDraft) => void;
  /** The text of the left button in a run of several receipts ("Skip"). */
  discardLabel?: string;
  /** What the question says when Back or Esc ends the run of several receipts. */
  stopAsk?: string;
}) {
  // The time is optional: one that does not read (`12.34`, `99:12`) is dropped when the review loads, so it cannot block Save.
  const draft = { ...p.draft, receipt: withReadableTime(p.draft.receipt) };
  const v = useReview(draft, p.api, p.session, p.draft);
  const r = v.receipt;
  p.leave.edit(r);
  // The price comparison is experimental and off by default (ADR 0020): without it the review shows no pack, kind, mark or price book box; item stays (it drives the history).
  const on = p.api.priceBook === true;
  const book = usePriceBook(p.api, r.chain);
  const [keep, setKeep] = useState(p.session.recall(p.draft)?.keep ?? (p.api.keepOriginalPreset && !!p.draft.original));
  p.session.remember(p.draft, { keep });
  // The own AI is reading this receipt again: nothing leaves and nothing is saved meanwhile, so that its answer cannot land on another receipt.
  const again = useSession(p.session, () => p.session.get().again);
  const mine = again?.draft === p.draft ? again : undefined;
  const aiBusy = !!mine?.busy;
  // A save is on its way (the session holds it, so a page shown again still says so and a second Save does nothing).
  const busy = useSession(p.session, () => p.session.get().saving) === p.draft;
  useEffect(() => {
    if (!aiBusy && !busy) return;
    p.leave.busy(true);
    return () => p.leave.busy(false);
  }, [aiBusy, busy]);
  const [message, setMessage] = useState("");
  // After a line is removed from its open form the focus goes to the row that took its place (else the one before, else the list), not to the page.
  const list = useRef<HTMLUListElement>(null);
  const removed = useRef<number | null>(null);
  useEffect(() => {
    if (removed.current === null) return;
    const rows = list.current?.querySelectorAll<HTMLElement>(".rz-bon-lesen");
    (rows?.[removed.current] ?? rows?.[removed.current - 1] ?? list.current)?.focus();
    removed.current = null;
  }, [r.lines.length]);
  const save = async () => {
    setMessage("");
    const out = await p.session.save(() => p.api.save(p.draft, r, keep && !!p.draft.original, book.feed), p.draft);
    if (!out) return;
    if (out.ok) p.onSaved(out);
    else setMessage(out.message);
  };
  // Directly above the buttons only a failed save (one line); the sentence about the unencrypted notes lies in the page flow above the footer, so the sticky area stays small.
  const notice = message && (
    <p class="rz-hinweis rz-hinweis-warn" role="alert">
      <Icon n="warnung" large={16} />
      {message}
    </p>
  );
  return (
    <div class="rz-bon">
      <p class="rz-ue-info">{tr("receiptsReviewIntro")}</p>
      <Header r={r} onChange={v.setReceipt} />
      <StatusBand r={r} read={draft.receipt} source={p.draft.source} duplicate={v.duplicate} />
      <ReviewAiOffer
        draft={p.draft}
        api={p.api}
        busy={aiBusy}
        message={mine?.message ?? ""}
        onRead={(source, aiId) => void p.session.readAgain(p.api, p.draft, source, aiId, p.onReplace)}
        disabled={busy}
      />
      {on && <PriceBookBar disabled={v.selected.size === 0} onMark={v.markRegular} />}
      <ul class="rz-bon-liste" ref={list} tabIndex={-1}>
        {r.lines.map((l, i) => (
          <ReviewRow
            key={v.ids[i]}
            line={l}
            packHint={v.hints[i] ?? ""}
            rev={v.revs[i] ?? 0}
            selected={v.selected.has(i)}
            priceBook={on}
            fed={book.feed && !!feedRowOf(l)}
            onSelect={(ticked) => v.select(i, ticked)}
            onPatch={(patch) => v.patch(i, patch)}
            onRemove={() => {
              removed.current = i;
              v.remove(i);
            }}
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
      <p class="rz-leise">{tr("receiptsSaveWarn")}</p>
      <ReviewFooter
        notice={notice}
        discardLabel={p.discardLabel}
        saveLabel={difference(r) === 0 ? tr("receiptsSave") : tr("receiptsSaveDifference")}
        saveDisabled={problems(r).length > 0 || dateProblem(r.date, todayIso()) !== undefined || busy || aiBusy}
        busy={busy || aiBusy}
        asking={p.leave.asking}
        askText={p.leave.how === "stop" ? p.stopAsk : undefined}
        onDiscard={p.leave.discard}
        onSave={() => void save()}
        onKeep={p.leave.keep}
        onConfirmDiscard={p.leave.confirm}
      />
    </div>
  );
}
