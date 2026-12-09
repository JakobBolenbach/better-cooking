// The page "Receipts" (ADR 0014): choose a PDF or a picture from the vault or from the device, or paste the text of a receipt; then the review (src/ui/receiptReview.tsx).
// Reading makes no request and writes nothing, except the click on "Read with my AI" (a picture or a PDF without readable text, ADR 0014 route 2: the text before the click names the provider); `start` lets the browser preview open on a review. The notes are the storage. Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import { useEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import type { FeedOutcome, ReceiptDraft } from "../receiptsService";
import { Icon } from "./icons";
import { PageTitle } from "./pageTitle";
import { receiptChanged } from "../receiptEdit";
import type { Receipt } from "../receipts/types";
import { pickedOf } from "../receiptDrop";
import { DropZone, useDrop } from "./receiptDropArea";
import { visionBlock } from "../receiptsAi";
import { ReceiptAiBox } from "./receiptAiBox";
import { fedMessage } from "./receiptFeedBox";
import { ReceiptReview } from "./receiptReview";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";
import { useImportRead } from "./useImportRead";

type Step =
  | { kind: "import" }
  | { kind: "review"; draft: ReceiptDraft; n: number }
  | { kind: "saved"; path: string; folder: string; fed?: FeedOutcome };

/** The text of a receipt, one level deeper than the file: a row that opens the field; "Read text" is the main button once there is text and nothing else is. */
function PasteText(p: {
  open: boolean;
  onOpen: (open: boolean) => void;
  text: string;
  onText: (t: string) => void;
  busy: boolean;
  primary: boolean;
  onRead: () => void;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const opened = useRef(false);
  // The field takes the focus when the row opens it (not at the first render of an open one).
  useEffect(() => {
    if (p.open && opened.current) area.current?.focus();
    opened.current = true;
  }, [p.open]);
  return (
    <div class="rz-bon-text">
      <button
        type="button"
        class="rz-ek-erledigt-knopf"
        aria-expanded={p.open}
        aria-controls="rz-bon-text-feld"
        onClick={() => p.onOpen(!p.open)}
      >
        <Icon n="unten" large={18} className={p.open ? "auf" : ""} />
        {tr("receiptsPaste")}
      </button>
      {p.open && (
        <>
          <textarea
            id="rz-bon-text-feld"
            ref={area}
            rows={5}
            value={p.text}
            aria-label={tr("receiptsPastePlaceholder")}
            placeholder={tr("receiptsPastePlaceholder")}
            onInput={(e) => p.onText((e.target as HTMLTextAreaElement).value)}
          />
          <div>
            <button
              type="button"
              class={p.primary ? "rz-knopf rz-knopf-haupt" : "rz-knopf"}
              disabled={p.busy || !p.text.trim()}
              onClick={p.onRead}
            >
              {p.busy ? tr("receiptsReading") : tr("receiptsPasteRead")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function ImportStep(p: {
  api: ReceiptsApi;
  onDraft: (d: ReceiptDraft) => void;
  /** The file dropped on the purchase history, once (see `useDrop`); handled like a drop here. */
  takeDropped?: () => PickedFile | undefined;
}) {
  const [text, setText] = useState("");
  const { busy, message, pending, run, readPicked, openFile, readWithAi, refuse } = useImportRead(
    p.api,
    p.onDraft,
    p.takeDropped,
  );
  const file = useRef<HTMLInputElement>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const ai = p.api.aiInfo();
  // One main button at a time: the offer of the own AI, else "Read text" once text is in the open field, else the file.
  const aiPrimary = !!pending && !visionBlock(ai);
  const readPrimary = !aiPrimary && pasteOpen && text.trim() !== "";
  const drop = useDrop(p.api.drop, busy, openFile, refuse);
  return (
    <div class="rz-bon-import" ref={drop.ref} {...drop.handlers}>
      <p class="rz-ue-info">{tr(ai.state === "ready" ? "receiptsIntro" : "receiptsIntroNoAi")}</p>
      {p.api.drop && <DropZone over={drop.over} />}
      <div class="rz-bon-wahl">
        <button
          type="button"
          class={aiPrimary || readPrimary ? "rz-knopf" : "rz-knopf rz-knopf-haupt"}
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const picked = await p.api.pickFromVault();
              return picked ? readPicked(picked) : undefined;
            })
          }
        >
          <Icon n="notiz" large={16} />
          {tr("receiptsFromVault")}
        </button>
        <input
          ref={file}
          type="file"
          accept="application/pdf,.pdf,image/png,image/jpeg,image/webp,image/heic,image/heif,.png,.jpg,.jpeg,.webp,.heic,.heif"
          class="rz-kk-datei"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const el = e.target as HTMLInputElement;
            const picked = el.files?.[0];
            el.value = "";
            if (picked) void openFile(pickedOf(picked));
          }}
        />
        <button type="button" class="rz-knopf" disabled={busy} onClick={() => file.current?.click()}>
          <Icon n="bild" large={16} />
          {tr("receiptsFromDevice")}
        </button>
      </div>
      <PasteText
        open={pasteOpen}
        onOpen={setPasteOpen}
        text={text}
        onText={setText}
        busy={busy}
        primary={readPrimary}
        onRead={() => void run(() => p.api.readText(text))}
      />
      {message && (
        <p class="rz-hinweis rz-hinweis-warn" role="alert">
          <Icon n="warnung" large={16} />
          {message}
        </p>
      )}
      {pending && <ReceiptAiBox info={ai} busy={busy} onRead={() => void readWithAi(pending)} />}
    </div>
  );
}

export function ReceiptsPage(p: {
  api: ReceiptsApi;
  onBack: () => void;
  /** Name of the page Back leads to. */
  backLabel?: string;
  /** The review to start on (the preview only). */ start?: ReceiptDraft;
  /** Gives the file dropped on the purchase history once, then nothing. */ takeDropped?: () => PickedFile | undefined;
}) {
  const [step, setStep] = useState<Step>(p.start ? { kind: "review", draft: p.start, n: 0 } : { kind: "import" });
  // Back and Discard in the review lead to the import step; after corrections they ask first (#513).
  const [asking, setAsking] = useState(false);
  const edited = useRef<Receipt | undefined>(undefined);
  const toImport = () => {
    setAsking(false);
    setStep({ kind: "import" });
  };
  const leaveReview = () => {
    if (step.kind === "review" && edited.current && receiptChanged(step.draft.receipt, edited.current)) setAsking(true);
    else toImport();
  };
  const title = step.kind === "review" ? tr("receiptsReviewTitle") : tr("pageReceipts");
  return (
    <div class={`rz-uebersicht rz-seite-schmal rz-bon-seite${step.kind === "review" ? " rz-bon-pruefung" : ""}`}>
      <PageTitle
        title={title}
        onBack={step.kind === "review" ? leaveReview : p.onBack}
        backLabel={step.kind === "review" ? tr("pageReceipts") : p.backLabel}
      />
      {step.kind === "import" && (
        <ImportStep
          api={p.api}
          takeDropped={p.takeDropped}
          onDraft={(draft) => setStep({ kind: "review", draft, n: 0 })}
        />
      )}
      {step.kind === "review" && (
        <ReceiptReview
          key={step.n}
          draft={step.draft}
          api={p.api}
          onSaved={(r) => setStep({ kind: "saved", path: r.path, folder: r.folder, fed: r.fed })}
          onEdited={(r) => void (edited.current = r)}
          asking={asking}
          onDiscard={leaveReview}
          onKeep={() => setAsking(false)}
          onConfirmDiscard={toImport}
          // A replaced draft is a new review: the key makes the state and the typed fields start from it, not from the read before.
          onReplace={(draft) => {
            setAsking(false);
            setStep({ kind: "review", draft, n: step.n + 1 });
          }}
        />
      )}
      {step.kind === "saved" && (
        <>
          <p class="rz-hinweis rz-hinweis-ok" role="status">
            <Icon n="haken" large={16} />
            {tr("receiptsSaved", { path: step.path })}
          </p>
          {step.fed && (
            <p class="rz-leise" role="status">
              {fedMessage(step.fed)}
            </p>
          )}
          <div class="rz-bon-wahl">
            <button type="button" class="rz-knopf" onClick={() => p.api.openNote(step.path)}>
              {tr("receiptsOpenNote")}
            </button>
            <button type="button" class="rz-knopf rz-knopf-haupt" onClick={() => setStep({ kind: "import" })}>
              {tr("receiptsAnother")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
