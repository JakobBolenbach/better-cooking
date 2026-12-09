// The page "Receipts" (ADR 0014): choose a PDF or a picture from the vault or from the device, or paste the text of a receipt; then the review (src/ui/receiptReview.tsx).
// Reading makes no request and writes nothing, except the click on "Read with my AI" (a picture or a PDF without readable text, ADR 0014 route 2: the text before the click names the provider); `start` lets the browser preview open on a review. The notes are the storage. Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import { useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import type { AiSource, FeedOutcome, ReadOutcome, ReceiptDraft } from "../receiptsService";
import { Icon } from "./icons";
import { PageTitle } from "./pageTitle";
import { pickedOf } from "../receiptDrop";
import { DropOverlay, useDrop } from "./receiptDropArea";
import { ReceiptAiBox } from "./receiptAiBox";
import { fedMessage } from "./receiptFeedBox";
import { ReceiptReview } from "./receiptReview";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";

type Step =
  | { kind: "import" }
  | { kind: "review"; draft: ReceiptDraft; n: number }
  | { kind: "saved"; path: string; folder: string; fed?: FeedOutcome };

function ImportStep(p: { api: ReceiptsApi; onDraft: (d: ReceiptDraft) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [text, setText] = useState("");
  /** What the AI route would read, from the file just handled; set only when the file could not be read without the AI. */
  const [pending, setPending] = useState<AiSource | undefined>();
  const file = useRef<HTMLInputElement>(null);
  const run = async (read: () => Promise<ReadOutcome | undefined>) => {
    setBusy(true);
    setMessage("");
    setPending(undefined);
    try {
      const out = await read();
      if (out?.ok) p.onDraft(out.draft);
      else if (out) {
        setMessage(out.message);
        setPending(out.aiSource);
      }
    } finally {
      setBusy(false);
    }
  };
  /** The one way a picked file is handled (the vault, the device and a drop): see ReceiptsApi.readFile. */
  const openFile = (picked: PickedFile) => run(() => readPicked(picked));
  /** A file that cannot be read (a folder, a file deleted or locked since it was chosen or dragged) is a message, not an error. */
  const readPicked = async (picked: PickedFile): Promise<ReadOutcome> => {
    try {
      return await p.api.readFile(picked);
    } catch {
      return { ok: false, message: tr("receiptsErrRead") };
    }
  };
  /** The click on "Read with my AI": one request, and a failure keeps the offer so that the user can decide to try again. */
  const readWithAi = async (source: AiSource) => {
    setBusy(true);
    setMessage("");
    try {
      const out = await p.api.readWithAi(source);
      if (out.ok) p.onDraft(out.draft);
      else setMessage(out.message);
    } finally {
      setBusy(false);
    }
  };
  const drop = useDrop(p.api, busy, openFile, (m) => {
    setPending(undefined);
    setMessage(m);
  });
  return (
    <div class="rz-bon-import" ref={drop.ref} {...drop.handlers}>
      {drop.over && <DropOverlay />}
      <p class="rz-ue-info">{tr("receiptsIntro")}</p>
      <p class="rz-hinweis rz-hinweis-warn">
        <Icon n="warnung" large={16} />
        {tr("receiptsWarn")}
      </p>
      <div class="rz-bon-wahl">
        <button
          type="button"
          class="rz-knopf rz-knopf-haupt"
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
      <label class="rz-feld">
        <span class="rz-feld-name">{tr("receiptsPaste")}</span>
        <textarea
          rows={5}
          value={text}
          placeholder={tr("receiptsPastePlaceholder")}
          onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
        />
      </label>
      <div>
        <button
          type="button"
          class="rz-knopf"
          disabled={busy || !text.trim()}
          onClick={() => void run(() => p.api.readText(text))}
        >
          {busy ? tr("receiptsReading") : tr("receiptsPasteRead")}
        </button>
      </div>
      {message && (
        <p class="rz-hinweis rz-hinweis-warn" role="alert">
          <Icon n="warnung" large={16} />
          {message}
        </p>
      )}
      {pending && <ReceiptAiBox info={p.api.aiInfo()} busy={busy} onRead={() => void readWithAi(pending)} />}
      <p class="rz-leise">{tr("receiptsLimit")}</p>
    </div>
  );
}

export function ReceiptsPage(p: {
  api: ReceiptsApi;
  onBack: () => void;
  /** Name of the page Back leads to. */
  backLabel?: string;
  /** The review to start on (the preview only). */ start?: ReceiptDraft;
}) {
  const [step, setStep] = useState<Step>(p.start ? { kind: "review", draft: p.start, n: 0 } : { kind: "import" });
  const title = step.kind === "review" ? tr("receiptsReviewTitle") : tr("pageReceipts");
  return (
    <div class="rz-uebersicht rz-seite-schmal rz-bon-seite">
      <PageTitle title={title} onBack={p.onBack} backLabel={p.backLabel} />
      {step.kind === "import" && (
        <ImportStep api={p.api} onDraft={(draft) => setStep({ kind: "review", draft, n: 0 })} />
      )}
      {step.kind === "review" && (
        <ReceiptReview
          key={step.n}
          draft={step.draft}
          api={p.api}
          onSaved={(r) => setStep({ kind: "saved", path: r.path, folder: r.folder, fed: r.fed })}
          onCancel={() => setStep({ kind: "import" })}
          // A replaced draft is a new review: the key makes the state and the typed fields start from it, not from the read before.
          onReplace={(draft) => setStep({ kind: "review", draft, n: step.n + 1 })}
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
