// Obsidian's own picker over the PDFs of the vault, the first way into the import of a receipt (ADR 0014: "a file from the vault first, a file from the
// device second"; a scan the phone saved into the vault shows up here). Nothing is read until a file is chosen. Obsidian layer; the rest is src/ui/receiptsPage.tsx.
// The modal class is made when the picker opens, so that loading this file needs nothing of Obsidian.
import { FuzzySuggestModal, Notice, type App, type TFile } from "obsidian";
import { tr } from "./i18n";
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

/** The PDF the user picks from the vault (newest first); undefined when there is none or the picker is closed. */
export function pickPdfFromVault(app: App): Promise<PickedFile | undefined> {
  const files = app.vault
    .getFiles()
    .filter((f) => f.extension.toLowerCase() === "pdf")
    .sort((a, b) => b.stat.mtime - a.stat.mtime);
  if (!files.length) {
    new Notice(tr("receiptsNoPdfInVault"));
    return Promise.resolve(undefined);
  }
  return new Promise((resolve) => {
    const modal = modalOf(app, files, (f) =>
      resolve(f && { name: f.name, size: f.stat.size, read: () => app.vault.readBinary(f) }),
    );
    modal.setPlaceholder(tr("receiptsPickPlaceholder"));
    modal.open();
  });
}
