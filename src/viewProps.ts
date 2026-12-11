// The props of the App for the Obsidian view: what the view has read (recipes, notes of the lists, what opened it) and
// what the plugin offers (settings, notes, jobs, services), put together as `AppProps` (src/ui/appProps.ts). Used by
// src/view.ts on every render; it holds no state of its own. `recipes` and the other state of the view are captured per
// render (like everything the UI sees), `settings` is read live: hand these closures to nothing that outlives a render.
import { Notice, Platform, type App as ObsidianApp } from "obsidian";
import { obsidianTileFetch } from "./tileTransport";
import { gatedTileFetch, priceComparisonOn } from "./priceSwitch";
import type BetterCookingPlugin from "./main";
import { folderMissing } from "./folder";
import { newsMayShow } from "./setup";
import { pluginStore } from "./settingsStorePlugin";
import { confirmNoteAssumptions } from "./assumptionService";
import { refetchApi } from "./refetchApi";
import { offerRefetchUndo } from "./refetchUndo";
import { feedbackApi } from "./feedbackService";
import { removeFailedJob, removeFailureNote } from "./failureService";
import { orphanFailures, withKnownNotes } from "./importFailure";
import { visibleJobs } from "./jobCheck";
import { withoutFirstVersions } from "./improveJobs";
import { deviceId } from "./importSyncService";
import { keyOf } from "./source";
import type { ColorMode, RecipeView, Status, Theme } from "./types";
import type { Idea } from "./suggestAi";
import type { AppProps } from "./ui/appProps";
import { localStore } from "./localStore";
import { LOCAL_KEYS } from "./localKeys";
import type { GoTo } from "./ui/pages";
import type { ShoppingEdit } from "./shoppingEdit";
import type { CardEdit, CardResult } from "./cardsNote";
import type { PlanEdit } from "./planEdit";
import type { StoresEdit } from "./storesEdit";
import type { StoresResult } from "./ui/storesUi";
import type { EscapeHandler } from "./ui/useKeyboard";
import type { AttemptInput } from "./ui/attempt";
import type { NoteActions } from "./noteActions";
import type { contributionsMemo } from "./listRecords";
import { noticeWithAction } from "./notice";
import { BUBBLE_KEY } from "./timerBubble";
import { RESUME_KEY, createResume } from "./cookingResume";
import { keyFor, statusValueFor } from "./noteFormat";
import { cookReader } from "./cookReader";
import type { AiKind } from "./aiChoice";
import type { AiChoiceApi } from "./ui/aiPicker";
import { draggedVaultFiles, pickReceiptFromVault } from "./receiptPicker";

/** What the view has read and what opened it. */
export interface ViewState {
  recipes: RecipeView[];
  /** Every note of the recipe folder, failure notes included. */
  all: RecipeView[];
  failures: RecipeView[];
  shopping: string;
  plan: string;
  stores: string;
  /** Text of the fetched-prices note per chain id (src/priceCatalogService.ts); empty without such notes. */
  catalogs: Record<string, string>;
  cards: string;
  start: AppProps["start"];
  goto: GoTo | undefined;
  renamed: { id: number; from: string; to: string } | undefined;
}

/** What the view lends to the props: its services and the calls back into it. */
export interface ViewHost {
  app: ObsidianApp;
  plugin: BetterCookingPlugin;
  notes: NoteActions;
  known: ReturnType<typeof contributionsMemo>;
  editShopping: (edit: ShoppingEdit) => Promise<boolean>;
  editPlan: (edit: PlanEdit) => Promise<boolean>;
  editStores: (edit: StoresEdit) => Promise<StoresResult>;
  editCards: (edit: CardEdit) => Promise<CardResult | undefined>;
  render: () => void;
  setEscape: (handle: EscapeHandler | null) => void;
}

type Ctx = { v: ViewHost; s: ViewState; p: BetterCookingPlugin };

/** What a screen needs for the choice of the AI of one kind of action (ADR 0022): read again at every draw and at the click. */
const aiChoiceOf = (p: BetterCookingPlugin, kind: AiKind): AiChoiceApi => ({
  read: () => p.aiService.choice(kind),
  choose: (id: string) => p.aiService.remember(kind, id),
});

/** What the page shows: recipes, jobs, folder, theme and what the user chose. */
function dataProps({ v, s, p }: Ctx, theme: Theme) {
  const info = p.processorInfo();
  return {
    recipes: p.improve.mark(s.recipes),
    theme,
    mode: p.settings.mode,
    palette: p.settings.palette,
    priceComparison: priceComparisonOn(p.settings),
    canPrint: Platform.isDesktopApp,
    jobs: withKnownNotes(
      withoutFirstVersions(
        visibleJobs(p.settings.jobs, s.all, keyOf, deviceId(v.app), Date.now(), p.improve.proposals()),
        s.all,
        Date.now(),
      ),
      s.failures,
    ),
    failures: orphanFailures(s.failures, p.settings.jobs, s.recipes),
    processor: info.active,
    status: info.status,
    route: info.route,
    list: p.settings.list,
    folder: p.resolvedFolder(),
    folderMissing: folderMissing(p.resolvedFolder(), !!v.app.vault.getFolderByPath(p.resolvedFolder())),
    start: s.start,
    goto: s.goto,
    renamed: s.renamed,
    onList: (list: string) => void p.save({ list }),
    onMode: (mode: ColorMode) => void p.save({ mode }),
  } satisfies Partial<AppProps>;
}

const titleSets = new WeakMap<readonly RecipeView[], ReadonlySet<string>>();

/** The titles of the recipes, the same set for the same array (the page memoizes on it). */
function titlesOf(recipes: readonly RecipeView[]): ReadonlySet<string> {
  let set = titleSets.get(recipes);
  if (!set) titleSets.set(recipes, (set = new Set(recipes.map((r) => r.title))));
  return set;
}

/** The shopping list and the meal plan. */
function listProps({ v, s, p }: Ctx) {
  return {
    shopping: s.shopping,
    listRecipes: () => v.known(p.settings.listRecipes[p.lists.shoppingListPath()], s.recipes),
    recipeTitles: () => titlesOf(s.recipes),
    onShoppingEdit: (edit: ShoppingEdit) => v.editShopping(edit),
    onOpenShoppingNote: () => void p.lists.openShoppingList(),
    conflict: {
      shopping: p.lists.choice("shoppingList").conflict,
      plan: p.lists.choice("mealPlan").conflict,
      stores: p.lists.choice("storesNote").conflict,
    },
    onChooseList: (kind: "shopping" | "plan" | "stores", path: string) =>
      void p.save({ shopping: { shoppingList: path }, plan: { mealPlan: path }, stores: { storesNote: path } }[kind]),
    stores: s.stores,
    catalogs: s.catalogs,
    prices: p.priceFetch,
    searchRecord: p.searchState.load(),
    routeKit: {
      version: p.manifest.version,
      fetchTile: gatedTileFetch(obsidianTileFetch, () => priceComparisonOn(p.settings)),
      mobile: Platform.isMobile,
    },
    near: p.near,
    migration: p.migration,
    onStoresEdit: (edit: StoresEdit) => v.editStores(edit),
    onOpenStoresNote: () => void p.stores.open(),
    onOpenPlanNote: () => void p.lists.openMealPlan(),
    plan: s.plan,
    onPlanEdit: (edit: PlanEdit) => v.editPlan(edit),
    onPlanShopping: (start: string) => void p.lists.planToShoppingList(start, s.recipes),
    onPlanExport: () => void p.lists.exportMealPlan(),
    cards: {
      text: s.cards,
      onEdit: (edit: CardEdit) => v.editCards(edit),
      conflict: p.lists.choice("cardsNote").conflict,
      onChooseNote: (path: string) => void p.save({ cardsNote: path }),
      onPhoto: (card: string, file: File) =>
        p.cards.savePhoto(card, { name: file.name, type: file.type, size: file.size, read: () => file.arrayBuffer() }),
      onPhotoDrop: (target: string) => p.cards.dropPhoto(target),
      photoUrl: (target: string) => p.cards.photoUrl(target),
      onOpenNote: () => void p.cards.openNote(),
    },
    receiptHistory: {
      heads: (progress, live) => p.receiptHistory.heads(progress, live),
      bodies: (progress, live) => p.receiptHistory.bodies(progress, live),
      onChange: (f) => p.receiptHistory.onChange(f),
      openNote: (path: string) => void p.receipts.open(path),
    },
    receipts: {
      keepOriginalPreset: p.settings.keepReceiptOriginal,
      priceBook: priceComparisonOn(p.settings),
      pickFromVault: () => pickReceiptFromVault(p.app),
      drop: Platform.isDesktopApp
        ? { vaultFiles: () => draggedVaultFiles(p.app), pasteKey: Platform.isMacOS ? "Cmd+V" : "Ctrl+V" }
        : undefined,
      readFile: (f) => p.receipts.readFile(f.name, f.size, f.read),
      aiInfo: (aiId) => p.receipts.visionInfo(aiId),
      aiChoice: aiChoiceOf(p, "receipt"),
      readWithAi: (source, aiId) => p.receipts.readWithAi(source, aiId),
      readText: (text: string) => p.receipts.readText(text),
      duplicate: (r) => p.receipts.duplicate(r),
      save: (draft, receipt, keep, feed) => p.receipts.save(draft, receipt, keep, feed),
      priceBookStop: (chain: string) => p.receipts.priceBookStop(chain),
      openNote: (path: string) => void p.receipts.open(path),
    },
  } satisfies Partial<AppProps>;
}

/** What happens to a recipe note and the services that work on a recipe. */
function recipeProps({ v, s, p }: Ctx) {
  return {
    onOpenNote: (path: string) => void v.notes.openNote(path),
    onStatus: (path: string, status: Status) =>
      void v.notes.fm(path, (fm, set) => {
        set("status", statusValueFor(fm[keyFor(fm, p.noteFormat().fields, "status")], p.noteFormat(), status));
      }),
    onRating: (path: string, n: number | null) => void v.notes.fm(path, (_fm, set) => set("rating", n)),
    onMade: (path: string) => void v.notes.madeToday(path),
    onUndoMade: (path: string) => void v.notes.undoMadeToday(path),
    onConfirmAssumptions: (path: string, stepsHash: string) => confirmNoteAssumptions(p, path, stepsHash),
    onAttempt: (path: string, input: AttemptInput) => v.notes.attempt(path, input),
    onShop: (path: string, factor: number, skip: string[]) => {
      const r = s.recipes.find((x) => x.path === path);
      if (r) void p.lists.addToShoppingList([{ recipe: r, factor, skipped: skip }], s.recipes);
    },
    canTranslate: p.aiService.aiAvailable(),
    aiChoice: (kind: AiKind) => aiChoiceOf(p, kind),
    cookRead: cookReader({
      aiAvailable: () => p.aiService.aiAvailable(),
      readHave: (text, lang, aiId) => p.aiService.readHave(text, lang, aiId),
      noteFormat: () => p.noteFormat(),
    }),
    cookIdeas: p.aiService.aiAvailable()
      ? {
          suggest: (items: string[], given: string[], aiId?: string) => p.aiService.suggestRecipes(items, given, aiId),
          save: (idea: Idea, aiId?: string) => p.saveIdea(idea, aiId),
          picture: {
            question: (aiId?: string) => p.aiService.pictureQuestion(aiId),
            answer: (on: boolean, aiId?: string) => p.aiService.answerPictures(on, aiId),
          },
        }
      : undefined,
    onTranslate: async (path: string, language: string, aiId?: string) => {
      const r = s.recipes.find((x) => x.path === path);
      return r ? p.translateRecipe(r, language, aiId) : { ok: false };
    },
    onPlan: (path: string, date: string, factor: number, onPage?: boolean) => {
      const r = s.recipes.find((x) => x.path === path);
      if (!r) return;
      const servings = r.servings && { ...r.servings, count: Math.round(r.servings.count * factor * 100) / 100 };
      void p.lists.addToMealPlan(path, r.title, date, servings, onPage);
    },
    refetch: refetchApi(
      p.refetcher,
      (m) => new Notice(m),
      (path, m, merged) => offerRefetchUndo(p, path, m, merged),
    ),
    feedback: feedbackApi(p, p.refetcher, (m) => new Notice(m)),
    deleteRecipe: p.deleter.api(),
    edit: p.editor.api(),
    onImport: (input: string, aiId?: string) => p.importRecipe(input, s.recipes, aiId),
  } satisfies Partial<AppProps>;
}

/** Hints, jobs, timers, cooking mode and the other services of the plugin. */
function serviceProps({ v, p }: Ctx) {
  return {
    // The hint waits while the first-start guide is due; it shows once the guide is left (#195).
    whatsNew: p.whatsNew.host(newsMayShow(p.settings.showWhatsNew, p.setup.due()), () => v.render()),
    setup: p.setup.host(),
    settings: pluginStore(p),
    improve: p.improve.host((m) => new Notice(m)),
    jobActions: {
      onJobGone: (id: string) => void p.save({ jobs: p.settings.jobs.filter((a) => a.id !== id) }),
      onRemoveFailed: (id: string) => removeFailedJob(p, id),
      onRemoveFailure: (path: string, job: string) => removeFailureNote(p, path, job),
      onRetry: (id: string) => p.retry(id),
      onSyncNow: p.importSync.command() ? (phase) => p.importSync.now(phase) : undefined,
    },
    onHint: (text: string, action?: { label: string; run: () => void }) => void noticeWithAction(text, action, 10_000),
    onKeepAwake: (an: boolean) => p.keepAwake(an),
    timers: p.timers.store,
    timerBubble: localStore(p.app, BUBBLE_KEY),
    aisleStore: localStore(p.app, LOCAL_KEYS.shoppingAisles),
    planStoresStore: localStore(p.app, LOCAL_KEYS.planStores),
    resume: createResume({ now: () => Date.now(), ...localStore(p.app, RESUME_KEY) }),
    tapHintSeen: p.settings.cookingTapHintSeen,
    touch: Platform.isMobileApp || undefined,
    onTapHintSeen: () => void p.save({ cookingTapHintSeen: true }),
    registerEscape: (handle: EscapeHandler | null) => {
      v.setEscape(handle);
    },
  } satisfies Partial<AppProps>;
}

export function appProps(v: ViewHost, s: ViewState, theme: Theme): AppProps {
  const c = { v, s, p: v.plugin };
  return { ...dataProps(c, theme), ...listProps(c), ...recipeProps(c), ...serviceProps(c) };
}
