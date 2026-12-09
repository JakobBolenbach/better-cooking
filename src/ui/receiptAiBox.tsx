// The offer to read a picture, or a PDF whose text could not be read, with the user's own AI (ADR 0014, route 2). The text before the click names the
// provider and says that the picture holds everything printed on the receipt and goes to that provider; where no AI that takes pictures is set up it says so
// instead and there is no button. Nothing is sent before the click. Part of src/ui/receiptsPage.tsx.
import { tr } from "../i18n";
import { visionBlock, type VisionInfo } from "../receiptsAi";
import { Icon } from "./icons";

export function ReceiptAiBox(p: { info: VisionInfo; busy: boolean; onRead: () => void }) {
  const block = visionBlock(p.info);
  if (block)
    return (
      <p class="rz-hinweis rz-hinweis-warn" role="status">
        <Icon n="warnung" large={16} />
        {block}
      </p>
    );
  return (
    <div class="rz-bon-ki">
      <p class="rz-hinweis">
        <Icon n="funken" large={16} />
        {tr("receiptsAiAsk", { provider: p.info.provider, model: p.info.model })}
      </p>
      {p.info.unsure && <p class="rz-leise">{tr("receiptsAiUnsure")}</p>}
      <button type="button" class="rz-knopf rz-knopf-haupt" disabled={p.busy} onClick={p.onRead}>
        {p.busy ? tr("receiptsAiReading") : tr("receiptsAiButton")}
      </button>
    </div>
  );
}
