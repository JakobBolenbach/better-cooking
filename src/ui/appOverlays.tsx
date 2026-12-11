// The layers that lie over the page, put together for the App: cooking mode, the timer bubble, the import and view
// dialogs, the dialogs of the open recipe, the "what is new" page and the attempt dialog. Used by src/ui/App.tsx; it
// holds no state, everything comes from the App and `useLayers`.
import type { Dispatch, StateUpdater } from "preact/hooks";
import type { RecipeView } from "../types";
import type { AppProps } from "./appProps";
import type { JobActions } from "./jobActions";
import type { List } from "./shared";
import { AppCooking } from "./appCooking";
import { AppRecipeDialogs } from "./appDialogs";
import { AttemptModal } from "./attempt";
import { ImportModal } from "./jobs";
import { ViewModal } from "./sidebar";
import { TimerBar } from "./timerBar";
import type { CookingState } from "./useCookingResume";
import type { useLayers } from "./useLayers";
import type { OpenDialog } from "./useOpenRecipe";
import type { RecipeDialog } from "./recipeDialogs";

export function AppOverlays(o: {
  p: AppProps;
  layers: ReturnType<typeof useLayers>;
  cooking: {
    state: CookingState | null;
    recipe: RecipeView | undefined;
    set: (c: CookingState | null) => void;
    stepTo: (step: number) => void;
  };
  openRecipe: RecipeView | undefined;
  recipes: RecipeView[];
  byPath: ReadonlyMap<string, RecipeView>;
  /** The categories with their counts (the editor takes the names). */
  categories: [string, number][];
  /** What the sidebar and the view dialog share (the props of `ViewModal` without its own). */
  nav: Omit<Parameters<typeof ViewModal>[0], "onList" | "onImport" | "running" | "onCloseView">;
  running: number;
  actions: JobActions;
  imported: Parameters<typeof ImportModal>[0]["onImported"];
  dialog: { state: OpenDialog; kind: RecipeDialog | null; set: Dispatch<StateUpdater<OpenDialog>> };
  faktorVon: (r: RecipeView) => number;
  choose: (l: List) => void;
  setOpenPath: (path: string | null) => void;
  setOpenPathRaw: Dispatch<StateUpdater<string | null>>;
  /** The link "How video reading works" of the import dialog: closes it and opens the explanation in the settings. */
  videoHelp: () => void;
}) {
  const { p, layers, openRecipe, byPath, nav, running, actions, faktorVon, choose, setOpenPath, setOpenPathRaw } = o;
  const { importOpen, setImportOpen, timersOpen, setTimersOpen, viewOpen, setViewOpen } = layers;
  const { whatsNew, attemptFor, setAttemptFor, dirty, editGuard } = layers;
  const { state: cooking, recipe: cookingRecipe, set: setCooking, stepTo } = o.cooking;
  const { state: dialog, kind: dialogKind, set: setDialog } = o.dialog;
  const visible = o.recipes;
  return (
    <>
      {cookingRecipe && cooking && (
        <AppCooking
          p={p}
          recipe={cookingRecipe}
          cooking={cooking}
          factor={faktorVon(cookingRecipe)}
          stepTo={stepTo}
          close={() => setCooking(null)}
          onAttempt={() => {
            setCooking(null);
            setOpenPath(cookingRecipe.path);
            setAttemptFor(cookingRecipe.path);
          }}
        />
      )}

      <TimerBar
        api={p.timers}
        open={timersOpen}
        onOpen={setTimersOpen}
        store={p.timerBubble}
        cooking={!!(cooking && cookingRecipe)}
      />

      {importOpen && (
        <ImportModal
          onDirty={(d) => (dirty.current.import = d)}
          recipes={visible}
          jobs={p.jobs}
          processor={p.processor}
          status={p.status}
          route={p.route}
          onImport={p.onImport}
          aiChoice={p.aiChoice?.("import")}
          onImported={o.imported}
          onVideoHelp={o.videoHelp}
          onCloseView={() => setImportOpen(false)}
          onOpenNote={(path) => {
            setImportOpen(false);
            setOpenPath(path);
          }}
          actions={actions}
        />
      )}

      {viewOpen && (
        <ViewModal
          {...nav}
          onList={(l) => {
            choose(l);
            setViewOpen(false);
          }}
          onImport={() => {
            setViewOpen(false);
            setImportOpen(true);
          }}
          running={running}
          onCloseView={() => setViewOpen(false)}
        />
      )}

      {dialogKind && openRecipe && (
        <AppRecipeDialogs
          p={p}
          recipe={openRecipe}
          recipes={visible}
          kind={dialogKind}
          dialog={dialog}
          factor={faktorVon(openRecipe)}
          categories={o.categories}
          editGuard={editGuard}
          onEditDirty={(d) => (dirty.current.edit = d)}
          setDialog={setDialog}
          setOpenPath={setOpenPath}
          updateOpenPath={setOpenPathRaw}
        />
      )}
      {whatsNew.modal}
      {attemptFor && byPath.get(attemptFor) && (
        <AttemptModal
          onDirty={(d) => (dirty.current.attempt = d)}
          r={byPath.get(attemptFor)!}
          onCloseView={() => setAttemptFor(null)}
          onSave={async (v) => {
            const ok = await p.onAttempt(attemptFor, v);
            if (ok) setAttemptFor(null);
          }}
        />
      )}
    </>
  );
}
