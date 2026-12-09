// Obsidian's own picker over the PDFs and pictures of the vault, the first way into the import of a receipt (ADR 0014: "a file from the vault first, a file from the
// device second"; a scan the phone saved into the vault shows up here). Nothing is read until a file is chosen. Obsidian layer; the rest is src/ui/receiptsPage.tsx.
// The modal class is made when the picker opens, so that loading this file needs nothing of Obsidian.
import { FuzzySuggestModal, Notice, TFile, type App } from "obsidian";
import { tr } from "./i18n";
import { RECEIPT_EXTENSIONS } from "./receiptFile";
import type { PickedFile } from "./ui/receiptsUi";

function modalOf(app: App, files: TFile[], done: (f: TFile | undefined) => void) {
  return new (class extends FuzzySuggestModal<TFile> {
    private chosen: TFile | undefined;

    getItems(): TFile[] {
      return files;
    }

    getItemText(f: TFile): string {
      return f.path;
    }

    onChooseItem(f: TFile): void {
      this.chosen = f;
    }

    onClose(): void {
      // Obsidian calls `onClose` before `onChooseItem`: answer on the next turn, when the choice is known.
      window.setTimeout(() => done(this.chosen), 0);
    }
  })(app);
}

const vaultPicked = (app: App, f: TFile): PickedFile => ({
  name: f.name,
  size: f.stat.size,
  read: () => app.vault.readBinary(f),
});

/**
 * The vault files Obsidian's own file explorer is dragging right now: one file, or several (`type: "files"`); a folder or anything else gives none. Obsidian keeps
 * them in `app.dragManager.draggable`, which is not in the public typings (looked at in Obsidian 1.15.1) and is used only where it is present.
 */
export function draggedVaultFiles(app: App): PickedFile[] {
  const d = (app as unknown as { dragManager?: { draggable?: { type?: string; file?: unknown; files?: unknown } } })
    .dragManager?.draggable;
  const list = d?.type === "file" ? [d.file] : d?.type === "files" && Array.isArray(d.files) ? d.files : [];
  return list.filter((f): f is TFile => f instanceof TFile).map((f) => vaultPicked(app, f));
}

/** The PDF or picture the user picks from the vault (newest first); undefined when there is none or the picker is closed. */
export function pickReceiptFromVault(app: App): Promise<PickedFile | undefined> {
  const files = app.vault
    .getFiles()
    .filter((f) => RECEIPT_EXTENSIONS.includes(f.extension.toLowerCase()))
    .sort((a, b) => b.stat.mtime - a.stat.mtime);
  if (!files.length) {
    new Notice(tr("receiptsNoPdfInVault"));
    return Promise.resolve(undefined);
  }
  return new Promise((resolve) => {
    const modal = modalOf(app, files, (f) => resolve(f && vaultPicked(app, f)));
    modal.setPlaceholder(tr("receiptsPickPlaceholder"));
    modal.open();
  });
}
