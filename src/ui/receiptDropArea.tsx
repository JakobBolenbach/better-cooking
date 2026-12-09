// The drop area of the receipts pages (desktop, issues #495, #503): state and handlers for a file dragged onto the import step or the purchase history, the
// permanent zone of the import step and the overlay of the history. The decision what a drop carries is src/receiptDrop.ts.
import type { HTMLAttributes } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import { Icon } from "./icons";
import { decideDrop, dragHasFiles } from "../receiptDrop";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";

/** The text over the page while a file is dragged onto it, where there is no zone (not for screen readers: the buttons stay the way in). */
export function DropOverlay() {
  return (
    <div class="rz-bon-ablage" aria-hidden="true">
      {tr("receiptsDropHere")}
    </div>
  );
}

/** The permanent drop zone of the import step (desktop only): says beforehand that a file can be dragged here, and lights up while one is over the page. */
export function DropZone(p: { over: boolean }) {
  return (
    <div class={p.over ? "rz-bon-zone rz-bon-zone-an" : "rz-bon-zone"} data-over={p.over ? "1" : undefined}>
      <Icon n="herunter" large={22} />
      <span>{p.over ? tr("receiptsDropHere") : tr("receiptsDropZone")}</span>
    </div>
  );
}

/**
 * A receipt file dragged onto the import step or the purchase history (desktop only, `drop` of the api): `over` is true while a file is over the page, and the drop is handled like a picked file.
 * Only a drag with a file is taken over, or one that started in this window with a vault file of Obsidian's explorer; so text dragged into the paste field, a
 * stale entry of the explorer, a drag with Alt or Shift held (Obsidian's own "open") and any drag while a read is on its way are left alone.
 * More than one file, none or no receipt file: the message, and nothing is read.
 */
export function useDrop(
  on: ReceiptsApi["drop"],
  busy: boolean,
  onFile: (f: PickedFile) => unknown,
  onMessage: (m: string) => void,
) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  /** A drag started in this window and is not over: the vault drag of the explorer is only believed then. */
  const inWindow = useRef(false);
  useEffect(() => {
    const doc = box.current?.ownerDocument;
    if (!on || !doc) return;
    const start = () => (inWindow.current = true);
    const end = () => (inWindow.current = false);
    doc.addEventListener("dragstart", start, true);
    doc.addEventListener("dragend", end, true);
    return () => {
      doc.removeEventListener("dragstart", start, true);
      doc.removeEventListener("dragend", end, true);
    };
  }, [on]);
  if (!on) return { over: false, ref: box, handlers: {} };
  const vault = () => (inWindow.current ? on.vaultFiles() : []);
  const mine = (e: DragEvent) =>
    !busy && !e.altKey && !e.shiftKey && !!e.dataTransfer && (dragHasFiles(e.dataTransfer) || vault().length > 0);
  const handlers: HTMLAttributes<HTMLDivElement> = {
    onDragEnter: (e) => {
      if (!mine(e)) return;
      e.preventDefault();
      depth.current += 1;
      setOver(true);
    },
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
      e.stopPropagation();
      depth.current = 0;
      setOver(false);
      const one = decideDrop(e.dataTransfer?.files, vault());
      if (one.ok) void onFile(one.file);
      else onMessage(one.message);
    },
  };
  return { over, ref: box, handlers };
}
