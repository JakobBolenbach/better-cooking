// The card for the file that is chosen on the import step of the receipts (issue #537): a thumbnail for a picture (the file icon for a PDF), the name or "Pasted
// picture", the size, and "Remove" ("Entfernen"), which gives the drop zone back. It shows what the next click ("Read with my AI") would read. Part of src/ui/receiptsPage.tsx.
import { useEffect, useState } from "preact/hooks";
import { tr } from "../i18n";
import { MIME } from "../receiptFile";
import { isGenericPastedName } from "../receiptPaste";
import { sizeLabel } from "../receiptSize";
import type { AiSource } from "../receiptsService";
import { Icon } from "./icons";

/** What the card shows: the source the AI route would read, and whether it came from a paste (it has no name of its own then). */
export interface Chosen {
  source: AiSource;
  pasted: boolean;
}

/** What the card calls the file: "Pasted picture" for a pasted one without a name of its own, else its name (a PDF keeps its name). */
export const chosenName = (c: Chosen): string =>
  c.pasted && c.source.kind === "image" && isGenericPastedName(c.source.name)
    ? tr("receiptsChosenPasted")
    : c.source.name;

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

/** `over`: a file is dragged over the page; dropping it would replace this one. */
export function ChosenFile(p: {
  chosen: Chosen;
  busy: boolean;
  over?: boolean;
  /** The text of the button when it does not remove but skips (a run of several receipts, issue #551). */
  removeLabel?: string;
  onRemove: () => void;
}) {
  const { source } = p.chosen;
  const url = useThumbnail(source);
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);
  return (
    <div
      class={p.over ? "rz-bon-gewaehlt rz-bon-gewaehlt-an" : "rz-bon-gewaehlt"}
      role="group"
      aria-label={tr("receiptsChosenLabel")}
    >
      <span class="rz-bon-vorschau" aria-hidden="true">
        {url && !broken ? <img src={url} alt="" onError={() => setBroken(true)} /> : <Icon n="notiz" large={22} />}
      </span>
      <span class="rz-bon-gewaehlt-text">
        <span class="rz-bon-gewaehlt-name">{chosenName(p.chosen)}</span>
        <span class="rz-leise">{sizeLabel(source.data.byteLength)}</span>
      </span>
      <button type="button" class="rz-knopf" disabled={p.busy} onClick={p.onRemove}>
        {p.removeLabel ?? tr("receiptsChosenRemove")}
      </button>
    </div>
  );
}
