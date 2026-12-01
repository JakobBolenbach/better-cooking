// Obsidian's settings dialog: close it (the settings tab button that runs the first-start guide covers the view, #195). `app.setting` is not in
// the public typings (and may change), so it is used only if it is there.
import type { App } from "obsidian";

type SettingsDialog = { close(): void };
const dialog = (app: App) => (app as App & { setting?: SettingsDialog }).setting;

/** Closes the settings dialog (nothing if it cannot be). */
export function closeSettings(app: App) {
  const d = dialog(app);
  if (typeof d?.close === "function") d.close();
}
