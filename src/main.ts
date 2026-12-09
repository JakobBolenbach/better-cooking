// Obsidian plugin "Better Cooking": its own view of the recipe folder (setting) with overview, search, recipe page,
// cooking mode and import by link. Docs: docs/architecture.md
import { Notice, Platform, Plugin, addIcon, getLanguage } from "obsidian";
import { ICON, ICON_SVG, BetterCookingView, VIEW_TYPE } from "./view";
import { SelfReload } from "./development";
import { DEFAULTS, type Settings } from "./settings";
import { DEFAULT_FOLDER } from "./folder";
import { BetterCookingSettingTab } from "./settingsTab";
import { migrateSettings } from "./migrate";
import { SettingsSync } from "./settingsSync";
import { SettingsViews } from "./settingsViews";
import { shopSettingsOf } from "./shopPlanItems";
import { resolveLanguage, resolveNoteLang, setLanguage, language, tr, type Lang } from "./i18n";
import { makeNoteFormat, ownFieldNames, type NoteFormat, type NoteLang } from "./noteFormat";
import { ListNotes } from "./listNotes";
import { Migration } from "./migrateService";
import { PriceCatalogs } from "./priceCatalogService";
import { priceComparisonOn, stopIfOff } from "./priceSwitch";
import { PriceFetcher } from "./fetchPricesService";
import { RegionConfirmations } from "./regionConfirmed";
import { RadiusSearcher } from "./radiusService";
import { StoreFinder } from "./findStoresService";
import { nearApi } from "./nearService";
import { RequestGate } from "./requestGate";
import { StoresNotes } from "./storesService";
import { createMover } from "./moveWiring";
import { openMoveDialog } from "./moveNotesView";
import { offerMove } from "./moveOfferService";
import { CardsService } from "./cardsService";
import { Refetcher } from "./refetchService";
import { rememberCoverUrl } from "./coverMemory";
import { RecipeDeleter } from "./deleteService";
import { RecipeEditor } from "./recipeEditService";
import { moveCover, pruneCovers } from "./refetch";
import { OpenRequests, openView, type OpenStart } from "./openRequest";
import { readExtraProperties } from "./extraProperties";
import type { Detection, Kind } from "./source";
import { retryJob } from "./jobRetry";
import { reconcileJobs } from "./jobReconcile";
import type { ImportResult, LocalMiss, Recipe } from "./types";
import {
  CLAUDE_TOKEN_ID,
  GITHUB_TOKEN_ID,
  repoValid,
  routineValid,
  chooseProcessor,
  processorStatus,
  type Ready,
  type ActiveProcessor,
} from "./processor";
import { AI_KEY_ID, aiReady, type AiSettings } from "./ai";
import { pictureAnswer, pictureChoice, pictureQuestion } from "./aiImage";
import { AI_KEY_HOST_STORAGE, candidateKeyUse, keyOrigin, keyUse, type KeyUse } from "./aiKeyBinding";
import { aiKeyNeeded, currentPreset, presetName } from "./aiPresets";
import type { TestResult } from "./aiTest";
import type { AiFields } from "./setup";
import { haveWithAi, suggestWithAi, testConnection } from "./aiImport";
import type { Idea } from "./suggestAi";
import { socialRoute } from "./socialFlow";
import { importRecipe, saveIdea, sendJob, translateRecipe, type SentJob } from "./recipeImport";
import { registerCommands } from "./commands";
import { ImportSync } from "./importSyncService";
import { ImproveService } from "./improveService";
import { TimerService } from "./timerService";
import { WhatsNewState } from "./whatsNewService";
import { SetupService } from "./setupService";
import { isNewInstall, newInstallMemory } from "./installState";
import { LOCAL_KEYS } from "./localKeys";
import { RELEASES } from "./strings/whatsNew";
import { localStore, type LocalStore } from "./localStore";
import { ReceiptHistoryService } from "./receiptHistoryService";
import { ReceiptsService } from "./receiptsService";
import { receiptVision } from "./receiptVision";
import { watchReceipts } from "./receiptWatch";

export default class BetterCookingPlugin extends Plugin {
  /** Shopping list and meal plan notes. */
  lists = new ListNotes(this);
  /** The fetched-prices notes of the stores (ADR 0012, src/priceCatalogService.ts). */
  priceCatalogs = new PriceCatalogs({ app: this.app, noteLang: () => this.noteLang(), lists: this.lists });
  /** Markets whose region a search or a fetch read from a chain's list (on this device, local storage). */
  private regions = new RegionConfirmations(localStore(this.app, LOCAL_KEYS.regionConfirmed));
  /** Only one of the price fetch and the store search sends requests at a time. */
  private gate = new RequestGate(() => priceComparisonOn(this.settings));
  /** "Fetch prices": the run over the stores with a chain, started only by the user's tap (ADR 0012). */
  priceFetch = new PriceFetcher({
    shoppingText: () => this.lists.readShoppingText(),
    storesText: () => this.stores.read(),
    catalogs: this.priceCatalogs,
    confirmation: localStore(this.app, LOCAL_KEYS.fetchConfirmed),
    autoSwitch: localStore(this.app, LOCAL_KEYS.fetchAuto),
    hostsConfirmation: localStore(this.app, LOCAL_KEYS.fetchHosts),
    referenceConfirmation: localStore(this.app, LOCAL_KEYS.fetchReference),
    autoTries: localStore(this.app, LOCAL_KEYS.fetchAutoTries),
    largeTries: localStore(this.app, LOCAL_KEYS.fetchLargeTries),
    confirmedRegions: this.regions,
    gate: this.gate,
    enabled: () => priceComparisonOn(this.settings),
    reference: () => this.settings.shopReference,
    shopSettings: () => shopSettingsOf(this.settings),
    searchRecord: () => this.searchState.load(),
    mobile: Platform.isMobile,
    moveOpen: () => !!this.settings.moveUnfinished,
    say: () => void new Notice(tr("moveUnfinished")),
  });
  /** The answer of the last radius search per chain, kept on this device for the plan (src/searchState.ts). */
  readonly searchState = localStore(this.app, LOCAL_KEYS.searchState);
  /** The one-time switch to prices per chain (ADR 0012 D15, src/migrateService.ts): the plan for the banner, and the run on the user's tap. */
  migration = new Migration({
    app: this.app,
    noteLang: () => this.noteLang(),
    lists: this.lists,
    catalogs: this.priceCatalogs,
  });
  stores = new StoresNotes({
    app: this.app,
    noteLang: () => this.noteLang(),
    lists: this.lists,
    pin: (storesNote) => this.save({ storesNote }),
  });
  /** The place and the radius search "Läden in der Nähe": geocoding and the stops table, started only by the user (ADR 0012 D3, D5). */
  radius = new RadiusSearcher({
    version: this.manifest.version,
    gate: this.gate,
    enabled: () => priceComparisonOn(this.settings),
    stores: this.stores,
    regions: this.priceCatalogs,
    searchState: this.searchState,
  });
  /** The search of EDEKA's and REWE's markets by postcode or place, on the tap of their blocks (ADR 0012, "Amended 05.12.2026"; ADR 0018). */
  private finder = new StoreFinder(undefined, undefined, this.gate, () => priceComparisonOn(this.settings));
  /** What the page "Stores & prices" gets for "Wo kaufst du ein?": the search, the place, the notice of the first search and the map tiles (#330). */
  near = nearApi({
    searcher: this.radius,
    finder: this.finder,
    gate: this.gate,
    stores: this.stores,
    confirmation: localStore(this.app, LOCAL_KEYS.nearConfirmed),
    enabled: () => priceComparisonOn(this.settings),
    version: this.manifest.version,
  });
  /** Loyalty cards note and card photos (ADR 0012). */
  cards = new CardsService({
    app: this.app,
    noteLang: () => this.noteLang(),
    lists: this.lists,
    own: () => this.settings.cardsNote,
    // The old layout pins a note at its old place (ADR 0012); in the tree, and for a note at the other layout's place, nothing is pinned (ADR 0015 point 7).
    pin: (cardsNote) => (this.lists.pinnable("cardsNote", cardsNote) ? this.save({ cardsNote }) : undefined),
  });
  /** Receipt notes and kept originals (ADR 0014, src/receiptsService.ts). */
  receipts = new ReceiptsService({
    app: this.app,
    noteLang: () => this.noteLang(),
    settings: () => this.settings,
    lists: this.lists,
    stores: this.stores,
    vision: receiptVision({ settings: () => this.settings, ai: () => this.ai(), aiKey: () => this.aiKey() }),
  });
  /** The history of the receipts, read only (ADR 0014, src/receiptHistoryService.ts). */
  receiptHistory = new ReceiptHistoryService(this.receipts);
  /** The command that moves the notes into `Better Cooking/` (ADR 0015, src/moveNotesService.ts). */
  mover = createMover(this);
  /** "Fetch again" on the recipe page (issue #63). */
  refetcher = new Refetcher(this);
  deleter = new RecipeDeleter(this);
  editor = new RecipeEditor(this);
  /** Asks the Git plugin to sync while an import waits (issue #82). */
  importSync = new ImportSync(this);
  /** Improvement proposals of processors, merged into their notes (ADR 0007). */
  improve = new ImproveService(this);
  /** Cooking timers: alerts, saved list, screen lock (issue #58). */
  timers = new TimerService(this);
  /** What is new after an update (#196), decided at start. */
  whatsNew!: WhatsNewState;
  /** The first-start guide (#195). */
  setup!: SetupService;
  /** What the view that opens next is asked to show (#195). */
  requests = new OpenRequests();
  /** "A new install the vault has not decided a layout for yet", on this device only (ADR 0015 point 5, src/layoutState.ts). */
  newInstallMemory: LocalStore | undefined;
  settings: Settings = { ...DEFAULTS };
  /** Merges an externally changed data.json and refreshes the views (#90). */
  settingsViews = new SettingsViews(this);
  settingsSync = new SettingsSync(this.settingsViews.io());

  async onload() {
    const saved: unknown = await this.loadData();
    // New installations write notes like the interface language; existing ones keep their stored value (migrateSettings).
    this.settings = { ...DEFAULTS, ...migrateSettings(saved) };
    this.applyLanguage();
    // A new installation has no data.json and no device-local value of an earlier version (src/installState.ts).
    const hasSettings = saved != null;
    const newInstall = isNewInstall(hasSettings, (k) => this.app.loadLocalStorage(k) as unknown);
    this.newInstallMemory = newInstallMemory(this.app, newInstall);
    this.setup = new SetupService(this, newInstall);
    this.whatsNew = new WhatsNewState({
      store: localStore(this.app, LOCAL_KEYS.whatsNewSeen),
      current: this.manifest.version,
      newInstall,
      enabled: this.settings.showWhatsNew,
      releases: RELEASES,
    });
    // A new installation writes notes in the language it is used in: the concrete language is set in memory (nothing is
    // written at load) and stored with the first real save, so the notes stay the same on every device; "like the
    // interface" is an explicit choice (and may differ per device).
    if (!hasSettings) this.settings.noteFormat = language();
    this.settingsSync.setBase(this.settings);
    addIcon(ICON, ICON_SVG);
    this.registerView(VIEW_TYPE, (leaf) => new BetterCookingView(leaf, this));
    this.addRibbonIcon(ICON, tr("openRecipes"), () => void this.open()).addClass("eigenes-plugin");
    registerCommands(this);
    this.importSync.start();
    this.improve.start();
    this.timers.start();
    this.addSettingTab((this.settingsViews.tab = new BetterCookingSettingTab(this.app, this)));
    // Remembered cover addresses follow their notes (rename, delete) and are cleaned of vanished notes at start.
    const covers = (next: Record<string, string>) =>
      JSON.stringify(next) !== JSON.stringify(this.settings.coverUrls) && void this.save({ coverUrls: next });
    this.registerEvent(
      this.app.vault.on("rename", (f, old) => covers(moveCover(this.settings.coverUrls, old, f.path))),
    );
    this.registerEvent(this.app.vault.on("delete", (f) => covers(moveCover(this.settings.coverUrls, f.path))));
    this.lists.followRecords();
    // A stored path of a list note follows its note when it is renamed; a deleted note leaves the path (it is created there again).
    this.registerEvent(this.app.vault.on("rename", (f, old) => this.lists.follow(old, f.path)));
    // A resolved path of a plugin note is worked out again when a note comes, goes or is renamed.
    this.registerEvent(this.app.metadataCache.on("changed", (f) => this.lists.metadataChanged(f.path)));
    this.lists.watchVault();
    watchReceipts(this, this.receipts.index, (path) => this.receipts.inPlaces(path));
    this.app.workspace.onLayoutReady(async () => {
      covers(pruneCovers(this.settings.coverUrls, (p) => !!this.app.vault.getAbstractFileByPath(p)));
      void this.lists.cleanRecords().then(() => offerMove(this));
      if (this.settings.openOnStartup) await this.open();
    });
    if (__DEV__) new SelfReload(this, VIEW_TYPE, () => this.open()).register();
  }

  onunload() {
    void this.keepAwake(false);
    this.timers.stop();
    this.improve.stop();
    this.priceFetch.stop();
    this.radius.cancel();
  }

  /** The command "Move my notes into Better Cooking": the preview, then the moves after the user's confirmation (ADR 0015). */
  openMove() {
    return openMoveDialog(this.app, this.mover, language());
  }

  /** The layout turned from the tree to the old places while the plugin runs: the notice about the move command (once per session, src/moveOfferService.ts). */
  layoutFlipped() {
    void offerMove(this);
  }

  /** Opens the view; `start` is what to show (it reaches the view before it loads, see src/openRequest.ts). */
  async open(start?: OpenStart) {
    const ws = this.app.workspace;
    const existing = ws.getLeavesOfType(VIEW_TYPE)[0];
    await openView(this.requests, start, {
      existing,
      create: () => ws.getLeaf("tab"),
      setViewState: (leaf) => leaf.setViewState({ type: VIEW_TYPE, active: true }),
      reveal: (leaf) => ws.revealLeaf(leaf),
      loaded: (leaf) => (leaf.view instanceof BetterCookingView ? leaf.view : null),
    });
  }

  async save(change: Partial<Settings>) {
    // A Stores note found next to the shopping list stays where it is when the list moves.
    const fresh = this.lists.pinBeside(change);
    this.settings = { ...this.settings, ...fresh };
    if ("language" in fresh) this.applyLanguage();
    if ("shopExperimental" in fresh) stopIfOff(this.settings, this.priceFetch, this.near);
    await this.settingsSync.write();
    this.settingsViews.refresh(Object.keys(fresh));
  }

  /** data.json changed on disk by another device (#90). */
  onExternalSettingsChange() {
    return this.settingsSync.onExternal();
  }

  /** The recipe folder every reader uses (ADR 0015): the stored path, or the layout's place while `folderAuto` is true. Read nowhere else. */
  resolvedFolder(): string {
    return this.lists.layout.recipeFolder();
  }

  /** The recipe folder for a write that creates a note (import, idea, translation, example): after the notes the layout depends on are read. */
  writeFolder(): Promise<string> {
    return this.lists.recipeFolderForWrite();
  }

  /** Different recipe folder: save and reload all open views. A path is explicit (`folderAuto` false); `auto` goes back to the layout's place. */
  changeFolder(folder: string) {
    return this.reloadAfter({ folder, folderAuto: false });
  }

  /** Clearing the field: the recipe folder is the layout's place again (the stored `folder` goes back to the legacy `Recipes`). */
  useAutomaticFolder() {
    return this.reloadAfter({ folder: DEFAULT_FOLDER, folderAuto: true });
  }

  private async reloadAfter(change: Partial<Settings>) {
    await this.save(change);
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE))
      if (leaf.view instanceof BetterCookingView) await leaf.view.reload();
  }

  secret(id: string): string | null {
    const st = this.app.secretStorage;
    try {
      return st.getSecret(id)?.trim() || null;
    } catch {
      return null;
    }
  }

  /** The interface language from the setting "Language" and Obsidian's language; used by all texts shown (issue #77). */
  applyLanguage() {
    setLanguage(resolveLanguage(this.settings.language, getLanguage()));
  }

  /** Language of what the plugin writes into notes (setting "Language of new notes"). */
  noteLang(): Lang {
    return resolveNoteLang(this.settings.noteFormat, language());
  }

  /** Field names and language for notes the plugin writes (settings "Language of new notes" and "Own field names"). */
  noteFormat(): NoteFormat {
    return makeNoteFormat(this.noteLang(), this.settings.fieldNames).format;
  }

  /** Which processor a new recipe would get (null: none) and why not, computed once from the setup. */
  processorInfo() {
    const ready = this.processorsReady();
    const chosen = this.settings.processor;
    return {
      active: chooseProcessor(chosen, ready.claude, ready.github, ready.ai),
      ready,
      status: processorStatus(chosen, ready),
      /** The way for a social media link (src/socialFlow.ts). */
      route: (kind: Kind) => socialRoute(kind, chosen, ready, this.settings.instantFirstVersion),
    };
  }

  processor(): ActiveProcessor | null {
    return this.processorInfo().active;
  }

  /** Which processors are set up (token or key and address present), whatever is chosen. */
  private processorsReady(): Ready {
    const e = this.settings;
    return {
      claude: !!this.secret(CLAUDE_TOKEN_ID) && routineValid(e.routine),
      github: !!this.secret(GITHUB_TOKEN_ID) && repoValid(e.repo),
      ai: aiReady(this.ai(), !!this.aiKey(), aiKeyNeeded(this.settings)),
    };
  }

  /**
   * The saved AI key and whether it may go to the address now in the settings (bound to its host, #197); or to another
   * address (`ai`, `preset`: a candidate the first-start guide tests before it saves anything).
   */
  aiKeyUse(ai: AiSettings = this.ai(), preset: string = this.settings.aiPreset): KeyUse {
    const use = keyUse(this.secret(AI_KEY_ID), this.app.loadLocalStorage(AI_KEY_HOST_STORAGE), ai, preset);
    // A key from before the binding, with no provider chosen yet (settings from before presets): the address it was set up with.
    if (use.bindTo) this.app.saveLocalStorage(AI_KEY_HOST_STORAGE, use.bindTo);
    return use;
  }

  /**
   * The connection test (#197), one tiny request, only on the user's click: for the settings now, or for a candidate that
   * is not saved (`key`: a key typed but not saved; without one the saved key goes only to the origin it is bound to).
   * Used by the settings tab and the first-start guide.
   */
  testAi(candidate?: { fields: AiFields; key: string }): Promise<TestResult> {
    const f = candidate?.fields ?? this.settings;
    const ai = { provider: f.aiProvider, endpoint: f.aiEndpoint, model: f.aiModel };
    const use = candidate
      ? candidateKeyUse(
          this.secret(AI_KEY_ID),
          this.app.loadLocalStorage(AI_KEY_HOST_STORAGE),
          ai,
          f.aiPreset,
          candidate.key,
        )
      : this.aiKeyUse();
    return testConnection(ai, use, aiKeyNeeded(f), presetName(currentPreset(f)));
  }

  /** The key to send to the AI; null if there is none or it belongs to another provider. */
  aiKey(): string | null {
    return this.aiKeyUse().key;
  }

  /** A new key was saved or confirmed (`true`), or removed (`false`): it belongs to the address now in the settings. */
  bindAiKey(saved: boolean) {
    this.app.saveLocalStorage(AI_KEY_HOST_STORAGE, saved ? keyOrigin(this.ai()) || null : null);
  }

  ai(): AiSettings {
    return { provider: this.settings.aiProvider, endpoint: this.settings.aiEndpoint, model: this.settings.aiModel };
  }

  extraProperties(format: NoteFormat) {
    return readExtraProperties(this.settings.extraProperties, ownFieldNames(format)).properties;
  }

  /** The own AI can be used, whatever the processor setting says (translations, #10). */
  aiAvailable(): boolean {
    return aiReady(this.ai(), !!this.aiKey(), aiKeyNeeded(this.settings));
  }

  /** "What can I cook?" (#249): the ingredients named in a text, read by the own AI (only on the user's click). */
  readHave(text: string, lang: NoteLang) {
    return haveWithAi(this.ai(), this.aiKey(), text, lang);
  }

  /** "What can I cook?" (#249, part 2): recipe ideas for what is at home, from the own AI (only on the user's click). */
  suggestRecipes(items: string[], given: string[]) {
    return suggestWithAi(this.ai(), this.aiKey(), items, this.noteFormat().lang, given);
  }

  /** Saves a recipe idea as a new note with the full recipe from the own AI; returns its path. */
  saveIdea(idea: Idea) {
    return saveIdea(this, idea);
  }

  /** What to ask before the first picture of the own AI (its price); undefined: nothing to ask (ADR 0013). */
  pictureQuestion() {
    return pictureQuestion(this.ai(), pictureChoice(this.ai(), this.settings).mode);
  }

  /** The user's answer to the cost question: remembered in the setting "Pictures from your AI". */
  async answerPictures(on: boolean) {
    await this.save(pictureAnswer(this.ai(), this.settings, on));
  }

  /** Translates a recipe note with the own AI into a new note; returns its path. */
  translateRecipe(original: Recipe, language: string) {
    return translateRecipe(this, original, language);
  }

  /** Start a new recipe: read a recipe website itself, ask the own AI, or send a job to Claude or GitHub (src/recipeImport.ts). */
  importRecipe(input: string, recipes: { source?: string }[] = []): Promise<ImportResult> {
    return importRecipe(this, input, recipes);
  }

  /** Sends a job to Claude or GitHub and remembers it until its note arrives. */
  sendJob(
    e: Detection,
    input: string,
    processor: "claude" | "github",
    local?: LocalMiss & { detail?: string },
    improve?: { id?: string; feedback?: string },
  ): Promise<SentJob> {
    return sendJob(this, e, input, processor, local, improve);
  }

  /** Remember the cover address of a new note, so "Fetch again" loads a new image only when it changed (#63). */
  async rememberCover(path: string, url?: string) {
    await rememberCoverUrl(this, path, url);
  }

  /** Start a job again (src/jobRetry.ts); the old one disappears only once the new one was accepted. */
  retry(id: string) {
    return retryJob(this, id);
  }

  reconcileJobs(recipes: Recipe[]) {
    return reconcileJobs(this, recipes);
  }

  /** Keep the screen on in cooking mode (Screen Wake Lock, also held while a timer runs); false if the device cannot do it. */
  keepAwake(an: boolean): Promise<boolean> {
    return this.timers.wake.hold("cooking", an);
  }
}
