// The page "Receipts" (ADR 0014): choose a PDF or a picture from the vault or from the device, or paste the text of a receipt; then the review (src/ui/receiptReview.tsx). Several files at once (issue #551) go through the queue of src/ui/receiptBatch.tsx.
// A picture can also be pasted (Ctrl/Cmd+V, or the button on a phone, src/ui/receiptPasteArea.tsx). Reading makes no request and writes nothing, except the click on "Read with my AI" (a picture or a PDF without readable text, ADR 0014 route 2: the text before the click names the provider); `start` lets the browser preview open on a review. The notes are the storage. Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { ReceiptSession, type Step } from "../receiptSession";
import { useSession } from "./useSession";
import { tr } from "../i18n";
import type { ReceiptDraft } from "../receiptsService";
import { Icon } from "./icons";
import { PageTitle } from "./pageTitle";
import { applyChoice, type DropChoice } from "../receiptDrop";
import { limitFiles } from "../receiptBatch";
import { ReceiptBatch } from "./receiptBatch";
import { DropZone, useDrop } from "./receiptDropArea";
import { withReadableTime } from "../receipts/dateForms";
import { visionBlock } from "../receiptsAi";
import { usePaste } from "./receiptPasteArea";
import { PickRow } from "./receiptPick";
import { ReceiptAiBox } from "./receiptAiBox";
import { useAiPick } from "./aiPicker";
import { ChosenFile, chosenName, type Chosen } from "./receiptChosen";
import { SavedStep } from "./receiptSaved";
import { ReceiptReview } from "./receiptReview";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";
import { useReviewLeave } from "./useReviewLeave";
import { useImportRead } from "./useImportRead";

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

/** After "Remove" the focus goes to the first way to a file again (the drop zone, else the first button), so that the keyboard is not left on a vanished card. */
function useFocusAfterRemove(box: RefObject<HTMLElement>, chosen: boolean) {
  const removed = useRef(false);
  useEffect(() => {
    if (chosen || !removed.current) return;
    removed.current = false;
    box.current?.querySelector<HTMLElement>(".rz-bon-zone, .rz-bon-wahl button")?.focus();
  }, [chosen]);
  return () => void (removed.current = true);
}

function ImportStep(p: {
  api: ReceiptsApi;
  session: ReceiptSession;
  onDraft: (d: ReceiptDraft) => void;
  /** The files dropped on the purchase history, once (see `useDrop`); handled like a drop here. */
  takeDropped?: () => PickedFile[] | undefined;
  /** Two or more files: the run of several receipts starts (the page has cut them to the cap). */
  onBatch: (files: PickedFile[], rest: PickedFile[]) => void;
}) {
  const [text, setText] = useState("");
  const read = useImportRead(p.api, p.session, p.onDraft, p.takeDropped, (files) => {
    const { take, rest } = limitFiles(files);
    p.onBatch(take, rest);
  });
  const { busy, message, note, pending, pasted, run, readPicked, openFiles, readWithAi } = read;
  const file = useRef<HTMLInputElement>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  // The AI that would read the pictures (the choice, ADR 0022): the page names it before the click.
  const aiPick = useAiPick(p.api.aiChoice);
  const ai = p.api.aiInfo(aiPick.pick?.id);
  // One main button at a time: the offer of the own AI, else "Read text" once text is in the open field, else the file.
  const aiPrimary = !!pending && !visionBlock(ai);
  const readPrimary = !aiPrimary && pasteOpen && text.trim() !== "";
  const drop = useDrop(p.api.drop, busy, openFiles, read.refuse);
  const choose = (c: DropChoice) => applyChoice(c, (fs) => openFiles(fs, true), read.refuse);
  // The quiet line is gone with the next read, text or removal.
  useEffect(() => {
    if (busy) setNoPicture(false);
  }, [busy]);
  /** One quiet line when the paste button found no picture on the clipboard; gone with the next try or choice. */
  const [noPicture, setNoPicture] = useState(false);
  const chosen: Chosen | undefined = pending ? { source: pending, pasted } : undefined;
  const removed = useFocusAfterRemove(drop.ref, !!chosen);
  usePaste(drop.ref, busy, choose, (t) => {
    setNoPicture(false);
    setText(t);
    setPasteOpen(true);
  });
  return (
    <div class="rz-bon-import" ref={drop.ref} {...drop.handlers}>
      <p class="rz-ue-info">{tr(ai.state === "ready" ? "receiptsIntro" : "receiptsIntroNoAi")}</p>
      <p class="rz-sr" role="status">
        {noPicture
          ? tr("receiptsPasteNone")
          : chosen
            ? tr(chosen.source.kind === "pdf" ? "receiptsChosenPdf" : "receiptsChosenPicture", {
                name: chosenName(chosen),
              })
            : ""}
      </p>
      {chosen ? (
        <>
          <ChosenFile
            chosen={chosen}
            busy={busy}
            over={drop.over}
            onRemove={() => {
              setNoPicture(false);
              removed();
              read.clear();
            }}
          />
          {note && <p class="rz-leise rz-bon-gewaehlt-hinweis">{note}</p>}
        </>
      ) : (
        <>
          {p.api.drop && (
            <DropZone
              over={drop.over}
              pasteKey={p.api.drop.pasteKey}
              busy={busy}
              onChoose={() => file.current?.click()}
            />
          )}
          <PickRow
            api={p.api}
            busy={busy}
            quiet={aiPrimary || readPrimary}
            file={file}
            run={run}
            readPicked={readPicked}
            openFiles={openFiles}
            onPasted={choose}
            onNone={setNoPicture}
          />
          {noPicture && (
            <p class="rz-leise rz-bon-leise" aria-hidden="true">
              {tr("receiptsPasteNone")}
            </p>
          )}
          <PasteText
            open={pasteOpen}
            onOpen={setPasteOpen}
            text={text}
            onText={setText}
            busy={busy}
            primary={readPrimary}
            onRead={() => void run(() => p.api.readText(text))}
          />
        </>
      )}
      {message && (
        <p class="rz-hinweis rz-hinweis-warn" role="alert">
          <Icon n="warnung" large={16} />
          {message}
        </p>
      )}
      {pending && <ReceiptAiBox info={ai} ai={aiPick} busy={busy} onRead={(aiId) => void readWithAi(pending, aiId)} />}
    </div>
  );
}

export function ReceiptsPage(p: {
  api: ReceiptsApi;
  onBack: () => void;
  /** Name of the page Back leads to. */
  backLabel?: string;
  /** The review to start on (the preview only). */ start?: ReceiptDraft;
  /** Gives the files dropped on the purchase history once, then nothing. */ takeDropped?: () =>
    PickedFile[] | undefined;
  /** The files the page starts a run of several receipts on (the preview only). */ startFiles?: PickedFile[];
  /** Opens the purchase history, offered once a receipt is saved (unset: no button). */ onHistory?: () => void;
  /** Gives the App the way back for Esc while a review is open (null: none). */
  registerBack?: (back: (() => void) | null) => void;
  /** What the page holds for the open view (#601): the step, the import and the run, so that they survive the page being left. Without one the page has its own, which ends with it. */
  session?: ReceiptSession;
}) {
  const [own] = useState(() => (p.session ? undefined : new ReceiptSession()));
  const session = p.session ?? own!;
  useEffect(
    () => () => {
      own?.dispose();
      // A finished piece of work (the summary of a run, the saved receipt) is not a state to come back to: the page starts at the import again.
      const { step } = session.get();
      if (step.kind === "saved" || (step.kind === "batch" && session.run.done)) session.setStep({ kind: "import" });
    },
    [],
  );
  // The first step is the preview's start, given once; a page shown again finds what the session holds. It is given in the first render (not in an effect), so that
  // the first frame already shows it and no import step flashes before it.
  const first = useRef(true);
  if (first.current) {
    first.current = false;
    session.seed(
      p.start
        ? { kind: "review", draft: p.start, n: 0 }
        : p.startFiles
          ? { kind: "batch", files: p.startFiles, rest: [] }
          : undefined,
      p.api,
    );
  }
  session.run.api = p.api;
  const step = useSession(session, () => session.get().step);
  const setStep = (s: Step) => session.setStep(s, p.api);
  // Back, Esc and Discard in the review lead to the import step; after corrections they ask first (#513).
  const toImport = () => setStep({ kind: "import" });
  const out = useReviewLeave({
    read: step.kind === "review" ? withReadableTime(step.draft.receipt) : undefined,
    n: step.kind === "review" ? step.n : -1,
    toImport,
    // The run of several receipts registers its own way back.
    register: step.kind === "batch" ? undefined : p.registerBack,
  });
  if (step.kind === "batch")
    return (
      <ReceiptBatch
        api={p.api}
        session={session}
        rest={step.rest}
        onAnother={toImport}
        onBack={p.onBack}
        backLabel={p.backLabel}
        onHistory={p.onHistory}
        registerBack={p.registerBack}
      />
    );
  const title = step.kind === "review" ? tr("receiptsReviewTitle") : tr("pageReceipts");
  return (
    <div class={`rz-uebersicht rz-seite-schmal rz-bon-seite${step.kind === "review" ? " rz-bon-pruefung" : ""}`}>
      <PageTitle
        title={title}
        onBack={step.kind === "review" ? out.leave : p.onBack}
        backLabel={step.kind === "review" ? tr("pageReceipts") : p.backLabel}
      />
      {step.kind === "import" && (
        <ImportStep
          api={p.api}
          session={session}
          takeDropped={p.takeDropped}
          onBatch={(files, rest) => setStep({ kind: "batch", files, rest })}
          onDraft={(draft) => setStep({ kind: "review", draft, n: 0 })}
        />
      )}
      {step.kind === "review" && (
        <ReceiptReview
          key={step.n}
          draft={step.draft}
          api={p.api}
          session={session}
          onSaved={(saved) => out.accept(step.n) && setStep({ kind: "saved", saved })}
          leave={out.leaveProps}
          // A replaced draft is a new review: the key makes the state and the typed fields start from it, not from the read before.
          onReplace={(draft) => {
            // An answer that comes after the receipt was saved or left is not taken.
            if (session.get().step !== step) return;
            out.reset();
            setStep({ kind: "review", draft, n: step.n + 1 });
          }}
        />
      )}
      {step.kind === "saved" && (
        <SavedStep
          saved={step.saved}
          path={step.saved.path}
          fed={step.saved.fed}
          onOpenNote={p.api.openNote}
          onAnother={() => setStep({ kind: "import" })}
          onHistory={p.onHistory}
        />
      )}
    </div>
  );
}
