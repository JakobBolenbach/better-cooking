// The events the index of the receipts lives on (ADR 0014 "Reading the marker and the fields for the readers"): the first `resolved`, the cache's `changed`
// (with the text it parsed), `delete` and `rename` from the start, and `create` and `modify` only from the layout being ready on, so the `create` that
// Obsidian sends for every existing file while the vault loads is never seen. Only paths inside the places count; nothing else is kept.
// A plugin that starts after Obsidian has indexed the vault (enabled while it runs) never sees the first `resolved`: it counts as come.
import { TFile, type Plugin } from "obsidian";
import { nameKey } from "./folder";
import type { ReceiptIndex } from "./receiptIndex";

export function watchReceipts(plugin: Plugin, index: ReceiptIndex, inPlaces: (path: string) => boolean): void {
  const { app } = plugin;
  const md = (f: unknown): f is TFile => f instanceof TFile && f.extension.toLowerCase() === "md";
  if (app.workspace.layoutReady) index.resolved();
  plugin.registerEvent(app.metadataCache.on("resolved", () => index.resolved()));
  plugin.registerEvent(
    app.metadataCache.on("changed", (f, data) => {
      if (inPlaces(f.path)) index.changed(f, data);
    }),
  );
  plugin.registerEvent(app.vault.on("delete", (f) => md(f) && index.deleted(f.path)));
  plugin.registerEvent(
    app.vault.on("rename", (f, old) => {
      if (md(f) && (inPlaces(f.path) || inPlaces(old))) index.renamed(f.path, old);
    }),
  );
  app.workspace.onLayoutReady(() => {
    const opened = (f: unknown) => md(f) && inPlaces(f.path) && index.opened(f.path);
    plugin.registerEvent(app.vault.on("create", opened));
    plugin.registerEvent(app.vault.on("modify", opened));
  });
}

/** Is `path` inside one of the folders? A cheap path test, by the spelling Obsidian ignores in a folder name. */
export const insideAny = (path: string, folders: readonly string[]): boolean => {
  const key = nameKey(path);
  return folders.some((f) => key.startsWith(`${nameKey(f)}/`));
};
