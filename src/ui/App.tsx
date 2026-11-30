import { useMemo, useRef } from "preact/hooks";
import { jobFailed } from "../processor";
import { ImportModal } from "./jobs";
import type { List } from "./shared";
import { languagesOf } from "./lists";
import { useLibrary } from "./useLibrary";
import { useAppKeyboard } from "./appKeyboard";
import { AppRecipeDialogs } from "./appDialogs";
import { AppCooking } from "./appCooking";
import { TimerBar } from "./timerBar";
import { RecipeLayer } from "./recipeLayer";
import type { ReviewTarget } from "./improveBanner";
import { useRecipeInputs } from "./recipeInputs";
import { ViewModal, Sidebar } from "./sidebar";
import { dialogFor } from "./keyboard";
import { AppOverview } from "./appOverview";
import { SubPage } from "./subPages";
import { blocksPageChange } from "./pages";
import { usePlanUi } from "./planUi";
import { usePageNav } from "./usePageNav";
import { useCookingResume } from "./useCookingResume";
import { useShoppingUi } from "./shoppingUi";
import { openCount, rowExists } from "../shoppingEdit";
import { AttemptModal } from "./attempt";
import { useLayers } from "./useLayers";
import { useOpenRecipe } from "./useOpenRecipe";
import { firstPage, useSetup } from "./useSetup";
import { tr } from "../i18n";
import type { AppProps } from "./appProps";
import type { JobActions } from "./jobActions";

export type { AppProps };

// ---------------------------------------------------------------- App

export function App(p: AppProps) {
  const lib = useLibrary({ recipes: p.recipes, list: p.list, search: p.start?.search });
  const { list, setList, search, setSearch, visible, byPath, originals, categories, lists, discarded } = lib;
  const planUi = usePlanUi();
  const layers = useLayers(p, byPath);
  const { importOpen, setImportOpen, timersOpen, setTimersOpen, viewOpen, setViewOpen } = layers;
  const { whatsNew, attemptFor, setAttemptFor, dirty, editGuard } = layers;
  const { cooking, setCooking, startCooking, stepTo } = useCookingResume({
    resume: p.resume,
    recipes: p.recipes,
    initialPath: p.start?.cooking ? p.start.recipe : undefined,
  });
  const inputs = useRecipeInputs();
  const { faktorVon } = inputs;
  const searchRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const { openPath, setOpenPath, setOpenPathRaw, dialog, setDialog } = useOpenRecipe({
    initial: p.start?.recipe,
    byPath,
    renamed: p.renamed,
  });
  const shoppingUi = useShoppingUi(p.aisleStore);
  // An opened item whose line is gone (the note changed) is no layer any more.
  const openRowShown = useMemo(() => rowExists(p.shopping, shoppingUi.openRow), [p.shopping, shoppingUi.openRow]);
  const { page, goPage, slash } = usePageNav({
    initial: firstPage(p.setup, p.start, p.goto),
    goto: p.goto,
    root: rootRef,
    onHint: p.onHint,
    openRecipe: (path) => setOpenPath(path),
    blocked: () =>
      blocksPageChange({
        attempt: {
          open: !!attemptFor,
          recipeExists: !!attemptFor && byPath.has(attemptFor),
          dirty: dirty.current.attempt,
        },
        import: { open: importOpen, dirty: dirty.current.import },
        edit: { open: dialog?.kind === "edit", dirty: dirty.current.edit },
      }),
    close: {
      attempt: () => setAttemptFor(null),
      news: whatsNew.closeForPageChange,
      view: () => setViewOpen(false),
      import: () => setImportOpen(false),
      timers: () => setTimersOpen(false),
      cooking: () => setCooking(null),
      recipe: () => setOpenPath(null),
      planDialog: () => planUi.setDialog(null),
      undo: () => planUi.setUndo(null),
      ask: () => shoppingUi.setAsk(null),
      details: () => shoppingUi.setOpenRow(null),
    },
  });
  const setup = useSetup({
    host: p.setup,
    page,
    total: p.recipes.length,
    goPage,
    openImport: () => setImportOpen(true),
    importOpen,
    closeImport: () => setImportOpen(false),
    openRecipe: setOpenPath,
  });

  const openRecipe = openPath ? byPath.get(openPath) : undefined;
  const cookingRecipe = cooking ? byPath.get(cooking.path) : undefined;

  const dialogKind = openRecipe ? dialogFor(dialog, openPath) : null;
  useAppKeyboard({
    root: rootRef,
    searchRef,
    page,
    goPage,
    slash,
    attempt: { open: !!(attemptFor && byPath.get(attemptFor)), close: () => setAttemptFor(null) },
    dialog: { open: !!dialogKind, close: () => setDialog(null), guard: editGuard },
    news: whatsNew,
    view: { open: viewOpen, close: () => setViewOpen(false) },
    import: { open: importOpen, close: () => setImportOpen(false) },
    timers: { open: timersOpen, close: () => setTimersOpen(false) },
    cooking: { state: cooking, recipe: cookingRecipe, close: () => setCooking(null), stepTo },
    recipe: { open: !!openRecipe, close: () => setOpenPath(null) },
    shoppingUi,
    openRowShown,
    planUi,
    onClearSearch: () => setSearch(""),
    registerEscape: p.registerEscape,
  });

  const openReview = ({ review, view }: ReviewTarget) => {
    setOpenPath(review);
    setDialog({ kind: "improve", path: review, view });
  };
  const choose = (l: List) => {
    setList(l);
    setSearch("");
    goPage("overview");
    p.onList(l);
  };

  const actions: JobActions = {
    ...p.jobActions,
    onRetry: async (id) => {
      const r = await p.jobActions.onRetry(id);
      if (!r.ok) p.onHint(r.message ?? tr("failed"));
    },
  };
  const shoppingOpen = useMemo(() => openCount(p.shopping), [p.shopping]);
  /** What the sidebar and the view dialog share. */
  const nav = {
    lists,
    categories,
    discarded,
    active: search.trim() ? null : list,
    mode: p.mode,
    onMode: p.palette === "obsidian" ? undefined : p.onMode,
    page,
    onPage: goPage,
    shoppingOpen,
    setupRow: !!p.setup,
  };
  const running = p.jobs.filter((a) => !jobFailed(a)).length;

  return (
    <div class="rz-app" ref={rootRef} tabIndex={-1}>
      <Sidebar
        {...nav}
        onList={choose}
        search={search}
        onSearch={(s) => {
          setSearch(s);
          goPage("overview");
        }}
        searchRef={searchRef}
        onImport={() => setImportOpen(true)}
        jobs={p.jobs}
      />
      <main class="rz-haupt" aria-labelledby="rz-titel">
        {page !== "overview" ? (
          <SubPage
            {...p}
            page={page}
            recipes={visible}
            originals={originals}
            searchPaths={lib.searchPaths}
            shoppingUi={shoppingUi}
            planUi={planUi}
            onRecipe={setOpenPath}
            onCook={startCooking}
            onBack={() => goPage("overview")}
            setup={setup.page}
          />
        ) : (
          <AppOverview
            p={p}
            lib={lib}
            searchRef={searchRef}
            actions={actions}
            running={running}
            banner={whatsNew.hint}
            onList={choose}
            onRecipe={setOpenPath}
            onImport={() => setImportOpen(true)}
            onView={() => setViewOpen(true)}
            onReview={openReview}
          />
        )}
      </main>

      <div class={`rz-detail-ebene${openRecipe ? " offen" : ""}`} aria-hidden={!openRecipe}>
        {openRecipe && (
          <RecipeLayer
            r={openRecipe}
            host={p}
            inputs={inputs}
            languages={languagesOf(visible, openRecipe)}
            onSyncNow={actions.onSyncNow}
            onBack={() => setOpenPath(null)}
            onCook={() => startCooking(openRecipe.path)}
            onTimer={(t, s) => p.timers.start(t, openRecipe.path, s, openRecipe.title)}
            onAttempt={() => setAttemptFor(openRecipe.path)}
            onDialog={(kind) => setDialog({ kind, path: openRecipe.path })}
            onReview={openReview}
            onOpen={setOpenPath}
            menuOpen={dialogKind === "menu"}
            onMenu={(open) => setDialog(open ? { kind: "menu", path: openRecipe.path } : null)}
          />
        )}
      </div>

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
          onImported={setup.imported}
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
          categories={categories.map(([name]) => name)}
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
    </div>
  );
}
