// Saving a secret from the UI (settings tab, first-start guide): the secret storage, the notice when it did not work and the
// refresh of the views. Needs Obsidian; the pure part is `trySetSecret` in src/secretStore.ts.
import { Notice } from "obsidian";
import type BetterCookingPlugin from "./main";
import { trySetSecret } from "./secretStore";
import { tr } from "./i18n";

/**
 * Saves a secret in Obsidian's secret storage, or removes it (`""`), and tells the user if that did not work (`notice`:
 * what to say when it did). `after` runs only if it worked. The views are drawn again. The settings tab and the
 * first-start guide save their secrets through this. True if the secret was written.
 */
export function storeSecret(
  plugin: BetterCookingPlugin,
  id: string,
  name: string,
  value: string,
  after?: (value: string) => void,
  notice?: string,
): boolean {
  const ok = trySetSecret(plugin.app.secretStorage, id, value, after);
  if (ok) {
    if (notice) new Notice(notice);
  } else if (value) new Notice(tr("setSecretFailed", { name }));
  void plugin.save({});
  return ok;
}
