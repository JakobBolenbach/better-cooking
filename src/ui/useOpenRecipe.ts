// The open recipe page and its dialog: the one way to change them, and how they follow the recipes (deleted, renamed).
import { useEffect, useRef, useState } from "preact/hooks";
import type { RecipeDialog } from "./recipeDialogs";
import type { ProposalView } from "./improveBanner";

export type OpenDialog = { kind: RecipeDialog; path: string; view?: ProposalView } | null;

export function useOpenRecipe(o: {
  initial?: string;
  /** The recipes by path (the open one is looked up here). */
  byPath: ReadonlyMap<string, unknown>;
  /** A note was renamed (`id` counts them): the open recipe, if it is `from`, moves to `to`. */
  renamed?: { id: number; from: string; to: string };
}) {
  const { byPath } = o;
  const [openPath, setOpenPathRaw] = useState<string | null>(o.initial ?? null);
  const [dialog, setDialog] = useState<OpenDialog>(null);

  /** The one way to change the open recipe: a dialog belongs to the recipe page, so it goes with it. */
  const setOpenPath = (path: string | null) => {
    setOpenPathRaw(path);
    setDialog(null);
  };

  // An open recipe that is gone (deleted) takes its page and dialog with it; a new note under the same path does not
  // bring them back. A recipe that was never there (opened by a link before the list was read) stays.
  const seenOpen = useRef<string | null>(null);
  useEffect(() => {
    if (!openPath) seenOpen.current = null;
    else if (byPath.has(openPath)) seenOpen.current = openPath;
    else if (seenOpen.current === openPath) {
      seenOpen.current = null;
      setOpenPath(null);
    }
  }, [openPath, byPath]);
  // The open recipe is renamed (the host says so): the page follows it to its new path instead of closing.
  const handledRename = useRef(o.renamed?.id ?? 0);
  useEffect(() => {
    const r = o.renamed;
    if (!r || r.id === handledRename.current) return;
    handledRename.current = r.id;
    // Not seen under the new path yet: until the list is read again the page waits for it instead of closing.
    if (seenOpen.current === r.from) seenOpen.current = null;
    setOpenPathRaw((now) => (now === r.from ? r.to : now));
    setDialog((d) => (d?.path === r.from ? { ...d, path: r.to } : d));
  }, [o.renamed?.id]);

  return { openPath, setOpenPath, setOpenPathRaw, dialog, setDialog };
}
