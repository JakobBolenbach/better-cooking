// What the recipe page's "Fetch again" dialog calls, built from the Obsidian side (src/refetchService.ts). Kept apart
// so the wiring can be tested: the dialog's choice per part must reach `Refetcher.apply`, and a written note offers Undo.
import type { Refetcher } from "./refetchService";
import type { RefetchApi } from "./ui/refetchModal";
import type { Merged } from "./refetchUndo";

export function refetchApi(
  refetcher: Pick<Refetcher, "preview" | "cancel" | "apply">,
  notify: (m: string) => void,
  /** Tells the user what was written and offers Undo (`before`/`after`: the note as `undoMerge` needs it). */
  offerUndo?: (path: string, message: string, merged: Merged) => void,
): RefetchApi {
  return {
    preview: (path, useAi, aiId) => refetcher.preview(path, useAi ?? false, aiId),
    cancel: (path) => refetcher.cancel(path),
    apply: async (path, replace, skip) => {
      const r = await refetcher.apply(path, replace, skip);
      if (r.ok && r.message) {
        if (r.merged && offerUndo) offerUndo(path, r.message, r.merged);
        else notify(r.message);
      }
      return r;
    },
  };
}
