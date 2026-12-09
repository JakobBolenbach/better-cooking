// The drop area of the receipts import step (desktop, issue #495): state and handlers for a file dragged onto the page, and the overlay. See src/receiptDrop.ts.
import type { HTMLAttributes } from "preact";
import { useRef, useState } from "preact/hooks";
import { dragHasFiles, pickDropped } from "../receiptDrop";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";

/**
 * A receipt file dragged onto the import step (desktop only, `api.drop`; issue #495): the area shows while a file is over the page, and the drop is handled
 * like a picked file. Only a drag with a file (or a vault file of Obsidian's explorer) is taken over, so text dragged into the paste field is left alone.
 * More than one file or none: the message, and nothing is read.
 */
export function useDrop(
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
