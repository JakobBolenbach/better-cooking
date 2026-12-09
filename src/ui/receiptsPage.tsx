// The page "Receipts" (ADR 0014): choose a PDF or a picture from the vault or from the device, or paste the text of a receipt; then the review (src/ui/receiptReview.tsx).
// Reading makes no request and writes nothing, except the click on "Read with my AI" (a picture or a PDF without readable text, ADR 0014 route 2: the text before the click names the provider); `start` lets the browser preview open on a review. The notes are the storage. Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import type { HTMLAttributes } from "preact";
import { useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import type { AiSource, FeedOutcome, ReadOutcome, ReceiptDraft } from "../receiptsService";
import { Icon } from "./icons";
import { PageTitle } from "./pageTitle";
import { dragHasFiles, pickDropped } from "../receiptDrop";
import { ReceiptAiBox } from "./receiptAiBox";
import { fedMessage } from "./receiptFeedBox";
import { ReceiptReview } from "./receiptReview";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";

type Step =
  | { kind: "import" }
  | { kind: "review"; draft: ReceiptDraft }
  | { kind: "saved"; path: string; folder: string; fed?: FeedOutcome };

/**
 * A receipt file dragged onto the import step (desktop only, `api.drop`; issue #495): the area shows while a file is over the page, and the drop is handled
 * like a picked file. Only a drag with a file (or a vault file of Obsidian's explorer) is taken over, so text dragged into the paste field is left alone.
 * More than one file or none: the message, and nothing is read.
 */
function useDrop(
  api: ReceiptsApi,
  busy: boolean,
  openFile: (f: PickedFile) => unknown,
  setMessage: (m: string) => void,
  setPending: (a: undefined) => void,
) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const on = api.drop;
  if (!on) return { over: false, handlers: {} };
  const mine = (e: DragEvent) => !!e.dataTransfer && (dragHasFiles(e.dataTransfer) || !!on.vaultFile());
  const enter = (e: DragEvent) => {
    if (!mine(e)) return;
    e.preventDefault();
    depth.current += 1;
    setOver(true);
  };
  const handlers: HTMLAttributes<HTMLDivElement> = {
    onDragEnter: enter,
    onDragOver: (e) => {
      if (!mine(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      setOver(true);
    },
    onDragLeave: () => {
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setOver(false);
    },
    onDrop: (e) => {
      if (!mine(e)) return;
      e.preventDefault();
      depth.current = 0;
      setOver(false);
      if (busy) return;
      const files = e.dataTransfer?.files;
      const dropped = files?.length ? pickDropped(files) : undefined;
      const vault = dropped ? undefined : on.vaultFile();
      if (vault) void openFile(vault);
      else {
        const one = dropped ?? pickDropped(undefined);
        if (one.ok) void openFile(one.file);
        else {
          setPending(undefined);
          setMessage(one.message);
        }
      }
    },
  };
  return { over, handlers };
}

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
  const openFile = (picked: PickedFile) => run(() => p.api.readFile(picked));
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
  const drop = useDrop(p.api, busy, openFile, setMessage, setPending);
  return (
    <div class={`rz-bon-import${drop.over ? " rz-bon-ueber" : ""}`} {...drop.handlers}>
      {drop.over && (
        <div class="rz-bon-ablage" aria-hidden="true">
          {tr("receiptsDropHere")}
        </div>
      )}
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
              return picked ? p.api.readFile(picked) : undefined;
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
            if (picked) void openFile({ name: picked.name, size: picked.size, read: () => picked.arrayBuffer() });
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
  /** The review to start on (the preview only). */ start?: ReceiptDraft;
}) {
  const [step, setStep] = useState<Step>(p.start ? { kind: "review", draft: p.start } : { kind: "import" });
  const title = step.kind === "review" ? tr("receiptsReviewTitle") : tr("pageReceipts");
  return (
    <div class="rz-uebersicht rz-bon-seite">
      <PageTitle title={title} onBack={p.onBack} />
      {step.kind === "import" && <ImportStep api={p.api} onDraft={(draft) => setStep({ kind: "review", draft })} />}
      {step.kind === "review" && (
        <ReceiptReview
          draft={step.draft}
          api={p.api}
          onSaved={(r) => setStep({ kind: "saved", path: r.path, folder: r.folder, fed: r.fed })}
          onCancel={() => setStep({ kind: "import" })}
          onReplace={(draft) => setStep({ kind: "review", draft })}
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
