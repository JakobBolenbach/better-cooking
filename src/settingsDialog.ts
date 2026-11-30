// Obsidian's settings dialog: open it on a tab and close it. `app.setting` is not in the public typings (and may change), so
// it is used only if it is there; without it the user is told where to go (used by the first-start guide, #195).
import { Notice, type App } from "obsidian";
import { tr } from "./i18n";

type SettingsDialog = { open(): void; close(): void; openTabById(id: string): void };
const dialog = (app: App) => (app as App & { setting?: SettingsDialog }).setting;

/** Opens the settings on the tab of a plugin. */
export function openSettingsTab(app: App, id: string) {
  const d = dialog(app);
  if (typeof d?.open !== "function" || typeof d.openTabById !== "function") {
    new Notice(tr("setupSettingsManual"));
    return;
  }
  d.open();
  d.openTabById(id);
}

/** Closes the settings dialog (nothing if it cannot be). */
export function closeSettings(app: App) {
  const d = dialog(app);
  if (typeof d?.close === "function") d.close();
}
