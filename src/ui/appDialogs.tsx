// The dialogs of the open recipe, put together from the App's props: what each one needs from the plugin and what
// happens after it (edited, deleted). Used by src/ui/App.tsx; the dialogs themselves are in src/ui/recipeDialogs.tsx.
import type { Dispatch, MutableRef, StateUpdater } from "preact/hooks";
import type { RecipeView } from "../types";
import type { AppProps } from "./appProps";
import { languagesOf } from "./lists";
import { RecipeDialogs, type RecipeDialog } from "./recipeDialogs";
import type { OpenDialog } from "./useOpenRecipe";

export function AppRecipeDialogs(o: {
  p: AppProps;
  recipe: RecipeView;
  /** The recipes, for the languages of the open one. */
  recipes: RecipeView[];
  kind: RecipeDialog;
  dialog: OpenDialog;
  factor: number;
  categories: [string, number][];
  editGuard: MutableRef<(() => boolean) | null>;
  onEditDirty: (dirty: boolean) => void;
  /** Also changes the dialog by function (a deleted note closes only the dialog of that note). */
  setDialog: Dispatch<StateUpdater<OpenDialog>>;
  setOpenPath: (path: string | null) => void;
  updateOpenPath: Dispatch<StateUpdater<string | null>>;
}) {
  const { p, recipe: r } = o;
  return (
    <RecipeDialogs
      dialog={o.kind}
      r={r}
      factor={o.factor}
      canPrint={!!p.canPrint}
      onHint={p.onHint}
      onPlan={p.onPlan}
      onTranslate={p.onTranslate}
      aiChoice={p.aiChoice?.("translate")}
      importChoice={p.aiChoice?.("import")}
      refetch={p.refetch}
      feedback={p.feedback}
      improve={p.improve?.api}
      improveView={o.dialog?.view}
      deleteRecipe={p.deleteRecipe}
      edit={
        p.edit && {
          api: p.edit,
          categories: o.categories.map(([name]) => name),
          translations: !r.translationOf && (languagesOf(o.recipes, r)?.length ?? 0) > 1,
          guard: o.editGuard,
        }
      }
      onEditDirty={o.onEditDirty}
      onEdited={(path, saved) => saved.stepsChanged && p.resume?.forget(path)}
      onStatus={p.onStatus}
      onDeleted={(paths) => {
        o.updateOpenPath((now) => (now && paths.includes(now) ? null : now));
        o.setDialog((d) => (d && paths.includes(d.path) ? null : d));
        paths.forEach((path) => p.resume?.forget(path));
      }}
      onOpen={o.setOpenPath}
      onDialog={(kind) => o.setDialog({ kind, path: r.path })}
      onClose={() => o.setDialog(null)}
    />
  );
}
