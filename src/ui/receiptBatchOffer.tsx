// One receipt of a run of several (issue #551) that was not read here (a picture, or a PDF without readable text): the card of the file with "Skip", the
// same offer as for a single receipt (the text before the click names the provider, the choice of the AI) and the click on "Read with my AI". One request
// per click and per receipt: nothing is sent for the others (ADR 0014 route 2). Part of src/ui/receiptBatch.tsx.
import { useState } from "preact/hooks";
import { tr } from "../i18n";
import { visionBlock } from "../receiptsAi";
import type { AiSource, ReceiptDraft } from "../receiptsService";
import { useAiPick } from "./aiPicker";
import { Icon } from "./icons";
import { ReceiptAiBox } from "./receiptAiBox";
import { ChosenFile } from "./receiptChosen";
import type { ReceiptsApi } from "./receiptsUi";

export function BatchOffer(p: {
  api: ReceiptsApi;
  source: AiSource;
  /** What was said about the file: calm text when it is no error ("no reader of our own"), else a warning. */
  note: { text: string; quiet: boolean };
  onDraft: (d: ReceiptDraft) => void;
  onSkip: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const aiPick = useAiPick(p.api.aiChoice);
  const ai = p.api.aiInfo(aiPick.pick?.id);
  const read = async (aiId: string | undefined) => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const out = await p.api.readWithAi(p.source, aiId);
      if (out.ok) return p.onDraft(out.draft);
      setMessage(out.message);
    } catch {
      setMessage(tr("receiptsErrRead"));
    }
    setBusy(false);
  };
  return (
    <div class="rz-bon-import">
      <ChosenFile
        chosen={{ source: p.source, pasted: false }}
        busy={busy}
        removeLabel={tr("receiptsBatchSkip")}
        onRemove={p.onSkip}
      />
      {p.note.text && (
        <p class={p.note.quiet ? "rz-leise rz-bon-gewaehlt-hinweis" : "rz-hinweis rz-hinweis-warn"}>{p.note.text}</p>
      )}
      {!visionBlock(ai) && <p class="rz-leise">{tr("receiptsBatchAiEach")}</p>}
      {message && (
        <p class="rz-hinweis rz-hinweis-warn" role="alert">
          <Icon n="warnung" large={16} />
          {message}
        </p>
      )}
      <ReceiptAiBox info={ai} ai={aiPick} busy={busy} onRead={(aiId) => void read(aiId)} />
    </div>
  );
}
