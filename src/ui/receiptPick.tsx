// The ways to a file on the import step of the receipts: "Choose from Obsidian", "Choose from this device" (with the hidden file input the drop zone opens too) and,
// on a phone, "Paste picture". The device input takes several files (issue #551). Part of src/ui/receiptsPage.tsx.
import type { RefObject } from "preact";
import { tr } from "../i18n";
import type { DropChoice } from "../receiptDrop";
import { pickedOf } from "../receiptDrop";
import type { ReadOutcome } from "../receiptsService";
import { Icon } from "./icons";
import { PastePictureButton } from "./receiptPasteArea";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";

export function PickRow(p: {
  api: ReceiptsApi;
  busy: boolean;
  /** Another button is the main one (the AI offer, or "Read text"). */
  quiet: boolean;
  /** The hidden input of the device; the drop zone opens it as well. */
  file: RefObject<HTMLInputElement>;
  run: (read: () => Promise<ReadOutcome | undefined>) => Promise<void>;
  readPicked: (f: PickedFile) => Promise<ReadOutcome>;
  openFiles: (f: PickedFile[]) => unknown;
  onPasted: (c: DropChoice) => void;
  /** The clipboard has no picture (true), or a new try starts (false). */
  onNone: (none: boolean) => void;
}) {
  return (
    <div class="rz-bon-wahl">
      <button
        type="button"
        class={p.quiet ? "rz-knopf" : "rz-knopf rz-knopf-haupt"}
        disabled={p.busy}
        onClick={() =>
          void p.run(async () => {
            const picked = await p.api.pickFromVault();
            return picked ? p.readPicked(picked) : undefined;
          })
        }
      >
        <Icon n="notiz" large={16} />
        {tr("receiptsFromVault")}
      </button>
      <input
        ref={p.file}
        type="file"
        multiple
        accept="application/pdf,.pdf,image/png,image/jpeg,image/webp,image/heic,image/heif,.png,.jpg,.jpeg,.webp,.heic,.heif"
        class="rz-kk-datei"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const el = e.target as HTMLInputElement;
          const picked = Array.from(el.files ?? [], pickedOf);
          el.value = "";
          if (picked.length > 0) void p.openFiles(picked);
        }}
      />
      <button type="button" class="rz-knopf" disabled={p.busy} onClick={() => p.file.current?.click()}>
        <Icon n="bild" large={16} />
        {tr("receiptsFromDevice")}
      </button>
      {!p.api.drop && <PastePictureButton busy={p.busy} onChoice={p.onPasted} onNone={p.onNone} />}
    </div>
  );
}
