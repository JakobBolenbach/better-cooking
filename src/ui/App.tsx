import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { jobFailed } from "../processor";
import type { List } from "./shared";
import { languagesOf } from "./lists";
import { useLibrary } from "./useLibrary";
import { useAppKeyboard } from "./appKeyboard";
import { AppOverlays } from "./appOverlays";
import { RecipeLayer } from "./recipeLayer";
import type { ReviewTarget } from "./improveBanner";
import { useRecipeInputs } from "./recipeInputs";
import { Sidebar } from "./sidebar";
import { dialogFor } from "./keyboard";
import { AppOverview } from "./appOverview";
import { SubPage } from "./subPages";
import { blocksPageChange } from "./pages";
import { usePlanUi } from "./planUi";
import { ReceiptSession } from "../receiptSession";
import { useRunHint } from "./useSession";
import { useCardsUi } from "./cardsUi";
import { usePageNav } from "./usePageNav";
import { useCookingResume } from "./useCookingResume";
import { useShoppingUi } from "./shoppingUi";
import { useStoresUi } from "./storesUi";
import { useShopPlanUi } from "./shopPlanUi";
import { openCount, rowExists } from "../shoppingEdit";
import { useLayers } from "./useLayers";
import { useOpenRecipe } from "./useOpenRecipe";
import { firstPage, useSetup } from "./useSetup";
import { tr } from "../i18n";
import type { AppProps } from "./appProps";
import type { SettingsStart } from "../settingsCategories";
import type { JobActions } from "./jobActions";

export type { AppProps };

// ---------------------------------------------------------------- App

export function App(p: AppProps) {
  const lib = useLibrary({ recipes: p.recipes, list: p.list, search: p.start?.search });
  const { list, setList, search, setSearch, visible, byPath, originals, categories, lists, discarded } = lib;
  const planUi = usePlanUi();
  const cardsUi = useCardsUi();
  // The run of the receipts page belongs to the open view, not to the page (#601): the view keeps it (the App's own one is for the preview and the tests) and ends it when it closes.
  const [own] = useState(() => (p.receiptsSession ? undefined : new ReceiptSession()));
  const receiptsSession = p.receiptsSession ?? own!;
  useEffect(() => () => own?.dispose(), []);
  const receiptsHint = useRunHint(receiptsSession);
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
  const storesUi = useStoresUi();
  const shopPlanUi = useShopPlanUi(p.planStoresStore);
  // The price comparison was switched off: a form of "Stores & prices" must not stay open (an unsaved one would block every page change).
  useEffect(() => {
    if (p.priceComparison !== true) storesUi.setForm(null);
  }, [p.priceComparison]);
  // An opened item whose line is gone (the note changed) is no layer any more.
  const openRowShown = useMemo(() => rowExists(p.shopping, shoppingUi.openRow), [p.shopping, shoppingUi.openRow]);
  const pageNav = usePageNav({
    initial: firstPage(p.setup, p.start, p.goto),
    priceOn: p.priceComparison === true,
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
        stores: { open: storesUi.form !== null, dirty: storesUi.dirty },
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
      priceSheet: () => shoppingUi.setSheet(null),
      ask: () => shoppingUi.setAsk(null),
      details: () => shoppingUi.setOpenRow(null),
      storesForm: () => storesUi.setForm(null),
      cards: () => {
        cardsUi.setShown(null);
        cardsUi.setDialog(null);
      },
    },
  });
  const { page, goPage, slash } = pageNav;
  // The category the page "Settings" opens on: the preview's, or one a step of the guide pointed to; the list again after leaving.
  const [settingsCat, setSettingsCat] = useState<SettingsStart | undefined>(p.settingsStart);
  const [settingsBack, setSettingsBack] = useState<(() => void) | null>(null);
  const [receiptsBack, setReceiptsBack] = useState<(() => void) | null>(null);
  useEffect(() => {
    if (page !== "settings") setSettingsCat(undefined);
  }, [page]);
  // The pages "Stores & prices", "Shopping plan", "Cards", "Receipts" and "Purchase history" go back to the page they were opened from (usePageNav keeps it).
  const leaveTarget = pageNav.backTarget();
  const leave = () => {
    if (leaveTarget === "settings") setSettingsCat("shopping");
    goPage(leaveTarget, { back: true });
  };
  const setup = useSetup({
    host: p.setup,
    page,
    total: p.recipes.length,
    goPage,
    openImport: () => setImportOpen(true),
    importOpen,
    closeImport: () => setImportOpen(false),
    openRecipe: setOpenPath,
    setCategory: setSettingsCat,
  });

  const openRecipe = openPath ? byPath.get(openPath) : undefined;
  const cookingRecipe = cooking ? byPath.get(cooking.path) : undefined;

  const dialogKind = openRecipe ? dialogFor(dialog, openPath) : null;
  useAppKeyboard({
    settingsBack,
    receiptsBack,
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
    storesUi,
    openRowShown,
    planUi,
    cardsUi,
    leave,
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
    setupRow: !!p.setup && !!p.settings,
    cardsRow: !!p.cards,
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
            storesUi={storesUi}
            shopPlanUi={shopPlanUi}
            onPage={goPage}
            onSettings={() => {
              setSettingsCat("shopping");
              goPage("settings");
            }}
            onNews={whatsNew.showAll}
            newsVersion={p.whatsNew?.version}
            planUi={planUi}
            cardsUi={cardsUi}
            receiptsSession={receiptsSession}
            receiptsHint={receiptsHint}
            onLeave={leave}
            leaveTo={leaveTarget}
            onRecipe={setOpenPath}
            onCook={startCooking}
            onBack={() => goPage("overview")}
            setup={setup.page}
            settingsStart={settingsCat}
            registerSettingsBack={(back) => setSettingsBack(() => back)}
            registerReceiptsBack={(back) => setReceiptsBack(() => back)}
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

      <AppOverlays
        p={p}
        layers={layers}
        cooking={{ state: cooking, recipe: cookingRecipe, set: setCooking, stepTo }}
        openRecipe={openRecipe}
        recipes={visible}
        byPath={byPath}
        categories={categories}
        nav={nav}
        running={running}
        actions={actions}
        imported={setup.imported}
        dialog={{ state: dialog, kind: dialogKind, set: setDialog }}
        faktorVon={faktorVon}
        choose={choose}
        setOpenPath={setOpenPath}
        setOpenPathRaw={setOpenPathRaw}
        videoHelp={() => {
          // The user chose to leave the dialog: what they typed there is not kept; if the page cannot change, nothing happens.
          const typed = dirty.current.import;
          dirty.current.import = false;
          if (!goPage("settings")) {
            dirty.current.import = typed;
            return;
          }
          setImportOpen(false);
          setSettingsCat("video");
        }}
      />
    </div>
  );
}
