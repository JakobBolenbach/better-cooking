// The card for the file that is chosen on the import step of the receipts (issue #537): a thumbnail for a picture (the file icon for a PDF), the name or "Pasted
// picture", the size, and "Remove", which gives the drop zone back. It shows what the next click ("Read with my AI") would read. Part of src/ui/receiptsPage.tsx.
import { useEffect, useState } from "preact/hooks";
import { tr } from "../i18n";
import { MIME } from "../receiptFile";
import type { AiSource } from "../receiptsService";
import { Icon } from "./icons";

/** What the card shows: the source the AI route would read, and whether it came from a paste (it has no name of its own then). */
export interface Chosen {
  source: AiSource;
  pasted: boolean;
}

/** The size for the card: KB below one MB, else MB with one decimal. */
export function sizeLabel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** An object URL for a picture, revoked when the picture changes and when the card goes. Undefined for a PDF. */
function useThumbnail(source: AiSource): string | undefined {
  const [url, setUrl] = useState<string | undefined>();
  useEffect(() => {
    if (source.fileKind === "pdf" || typeof URL.createObjectURL !== "function") return setUrl(undefined);
    const made = URL.createObjectURL(new Blob([source.data], { type: MIME[source.fileKind] }));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [source.data, source.fileKind]);
  return url;
}

export function ChosenFile(p: { chosen: Chosen; busy: boolean; onRemove: () => void }) {
  const { source, pasted } = p.chosen;
  const url = useThumbnail(source);
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);
  return (
    <div class="rz-bon-gewaehlt" role="group" aria-label={tr("receiptsChosenLabel")}>
      <span class="rz-bon-vorschau" aria-hidden="true">
        {url && !broken ? <img src={url} alt="" onError={() => setBroken(true)} /> : <Icon n="notiz" large={22} />}
      </span>
      <span class="rz-bon-gewaehlt-text">
        <span class="rz-bon-gewaehlt-name">{pasted ? tr("receiptsChosenPasted") : source.name}</span>
        <span class="rz-leise">{sizeLabel(source.data.byteLength)}</span>
      </span>
      <button type="button" class="rz-knopf" disabled={p.busy} onClick={p.onRemove}>
        {tr("receiptsChosenRemove")}
      </button>
    </div>
  );
}
