// The layers of the App that lie over the page and need no recipe state of their own: the import dialog, the view dialog,
// the list of the timer bubble, the attempt dialog, the "what is new" page, and what they report about unsaved text.
// Used by src/ui/App.tsx.
import { useEffect, useRef, useState } from "preact/hooks";
import type { RecipeView } from "../types";
import type { AppProps } from "./appProps";
import { useWhatsNew } from "./whatsNew";

export function useLayers(p: AppProps, byPath: ReadonlyMap<string, RecipeView>) {
  const [importOpen, setImportOpen] = useState(!!p.start?.importRecipe);
  const [timersOpen, setTimersOpen] = useState(false); // the list of the timer bubble (src/ui/timerBar.tsx)
  const [viewOpen, setViewOpen] = useState(!!p.start?.view);
  const whatsNew = useWhatsNew(p.whatsNew, p.start?.news);
  const [attemptFor, setAttemptFor] = useState<string | null>(
    p.start?.attempt && p.start.recipe ? p.start.recipe : null,
  );
  /** Whether the attempt and import dialogs hold text of the user's (they report it). */
  const dirty = useRef({ attempt: false, import: false, edit: false });
  /** The recipe editor answers Esc itself while it has unsaved changes (it asks first). */
  const editGuard = useRef<(() => boolean) | null>(null);
  // An attempt dialog whose recipe is gone is no longer shown: forget it, so it blocks nothing.
  useEffect(() => {
    if (attemptFor && !byPath.has(attemptFor)) setAttemptFor(null);
  }, [attemptFor, byPath]);
  return {
    importOpen,
    setImportOpen,
    timersOpen,
    setTimersOpen,
    viewOpen,
    setViewOpen,
    whatsNew,
    attemptFor,
    setAttemptFor,
    dirty,
    editGuard,
  };
}
