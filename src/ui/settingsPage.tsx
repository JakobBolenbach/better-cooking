// The page "Settings" (#219, #250): every option of the plugin inside the view, also on a phone, so Obsidian's settings tab is not
// needed. First a list of categories, each with a line in plain words; a category opens a page of its own (back arrow). The guided
// changes of the first-start guide (change AI, import way, recipe folder: SetupPage with `only`, the same step components) stand at
// the top of the category they belong to; "Run the setup again" is an option of "Advanced". All options come from the one
// definition the settings tab uses (src/settingsSpec.ts); opening or going back saves nothing, a field saves as it is changed.
import { AiList } from "./aiList";
import { useEffect, useRef, useState } from "preact/hooks";
import { Disclosure } from "./disclosure";
import { CHANGE_STEPS, changeFacts, changeLine, type ChangeStep } from "../setupChange";
import { CATEGORIES, GUIDED, type Category, type SettingsStart } from "../settingsCategories";
import { specsIn } from "../settingsSpecs";
import { drawnInView, type SettingSpec } from "../settingsSpec";
import type { SettingsStore } from "../settingsStore";
import { tr } from "../i18n";
import { Icon, type IconName } from "./icons";
import { PageTitle } from "./pageTitle";
import { SetupPage, type SetupPageProps } from "./setupPage";
import { SettingField } from "./settingsFields";
import { VideoHelpPage } from "./videoHelp";

const STEP_ICONS: Record<ChangeStep, IconName> = { ai: "funken", imports: "plus", recipes: "buch" };

export type SettingsPageProps = SetupPageProps & {
  store: SettingsStore;
  initial?: SettingsStart;
  /** Opens the page "Stores & prices". */
  onStores: () => void;
  /** Opens the page "What's new" with every release. */
  onNews: () => void;
  /** The installed version for the quiet line at the end of the list ("Better Cooking 1.3.0 · What's new"); unset: no line. */
  version?: string;
  /** Gives the App the way back one level while a category or a step is open (Esc), null when none is. */
  registerBack?: (back: (() => void) | null) => void;
  /** Goes to the page Cards (a link under the options of the shopping list); unset: no link. */
  onCards?: () => void;
  /** Goes to the page Receipts (a link under the options of the shopping list, ADR 0014); unset: no link. */
  onReceipts?: () => void;
  /** A quiet line under the buttons when a run of receipts goes on or waits for the user (#601); unset: none. */
  receiptsHint?: string;
  /** Goes to the page Purchase history (a link next to the receipt import, ADR 0014); unset: no link. Given only while the price comparison is off, which hides the other way in (the button on Stores & prices). */
  onHistory?: () => void;
};

/** The guided changes of a category: rows that open one step each, with what is set now. */
function GuidedRows(p: SettingsPageProps & { steps: readonly ChangeStep[]; onOpen: (s: ChangeStep) => void }) {
  const facts = changeFacts(p.host, p.total);
  return (
    <section aria-labelledby="rz-set-gefuehrt">
      <h2 id="rz-set-gefuehrt" class="rz-setup-unter">
        {tr("settingsGuided")}
      </h2>
      <p class="rz-ue-info">{tr("settingsGuidedHint")}</p>
      <ul class="rz-nav">
        {CHANGE_STEPS.filter((r) => p.steps.includes(r.step)).map((r) => (
          <li key={r.step}>
            <button
              type="button"
              class="rz-nav-zeile"
              data-row={r.step}
              aria-label={tr(r.label)}
              aria-describedby={`rz-aendern-${r.step}`}
              onClick={() => p.onOpen(r.step)}
            >
              <Icon n={STEP_ICONS[r.step]} />
              <span class="rz-setup-zeile-text">
                <span class="rz-nav-name">{tr(r.label)}</span>
                <span id={`rz-aendern-${r.step}`} class="rz-leise rz-setup-zeile-wert">
                  {changeLine(r.step, facts)}
                </span>
              </span>
              <Icon n="rechts" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The entry that opens the explanation of video reading (ADR 0011). */
function VideoHelpRow(p: { onOpen: () => void }) {
  return (
    <ul class="rz-nav">
      <li>
        <button
          type="button"
          class="rz-nav-zeile"
          data-row="video"
          aria-describedby="rz-video-zeile"
          onClick={p.onOpen}
        >
          <Icon n="funken" />
          <span class="rz-setup-zeile-text">
            <span class="rz-nav-name">{tr("videoHelpRow")}</span>
            <span id="rz-video-zeile" class="rz-leise rz-setup-zeile-wert">
              {tr("videoHelpRowDesc")}
            </span>
          </span>
          <Icon n="rechts" />
        </button>
      </li>
    </ul>
  );
}

/** The page of one category: its guided changes, then its options. */
function CategoryPage(
  p: SettingsPageProps & {
    category: Category;
    saved: boolean;
    onBack: () => void;
    onOpen: (s: ChangeStep) => void;
    onVideo: () => void;
    /** The list "My AIs" tells Esc how to close its open question (it comes before the way back). */
    registerAsk: (close: (() => void) | null) => void;
  },
) {
  const [, again] = useState(0);
  const c = CATEGORIES.find((x) => x.id === p.category)!;
  const steps = GUIDED[p.category];
  const field = (s: SettingSpec) => (
    <SettingField
      key={s.id}
      spec={s}
      store={p.store}
      onSaved={() => again((n) => n + 1)}
      onSetup={p.onWhole}
      onStores={p.onStores}
      onNews={p.onNews}
    />
  );
  const more = specsIn(p.category).filter((s) => s.more && drawnInView(s, p.store));
  return (
    <div class="rz-uebersicht rz-seite-schmal rz-setup rz-setup-aendern">
      <PageTitle title={tr(c.name)} onBack={p.onBack} backAlways backLabel={tr("settingsTitle")} />
      <p class="rz-ue-info">{tr(c.desc)}</p>
      <p class="rz-setup-ergebnis ok" aria-hidden="true">
        {p.saved ? tr("setupChangeSaved") : ""}
      </p>
      {p.category === "ai" && (
        <AiList api={p.store.aiList?.()} onChanged={() => again((n) => n + 1)} registerAsk={p.registerAsk} />
      )}
      {steps && <GuidedRows {...p} steps={steps} />}
      {p.category === "ai" && <VideoHelpRow onOpen={p.onVideo} />}
      <div class="rz-set-felder">
        {specsIn(p.category)
          .filter((s) => !s.more)
          .map(field)}
      </div>
      {more.length > 0 && (
        <Disclosure class="rz-set-weitere" closedLabel={tr("settingsMoreGroup")} openLabel={tr("settingsLessGroup")}>
          <div class="rz-set-felder">{more.map(field)}</div>
        </Disclosure>
      )}
      {p.category === "shopping" && (p.onCards || p.onReceipts || p.onHistory) && (
        <div class="rz-bon-wahl">
          {p.onCards && (
            <button type="button" class="rz-knopf" onClick={p.onCards}>
              <Icon n="etikett" large={16} />
              {tr("cardsSettingsOpen")}
            </button>
          )}
          {p.onReceipts && (
            <button type="button" class="rz-knopf" onClick={p.onReceipts}>
              <Icon n="notiz" large={16} />
              {tr("receiptsImportButton")}
            </button>
          )}
          {p.onHistory && (
            <button type="button" class="rz-knopf" onClick={p.onHistory}>
              <Icon n="verlauf" large={16} />
              {tr("pageReceiptHistory")}
            </button>
          )}
          {p.receiptsHint && (
            <p class="rz-leise" role="status">
              {p.receiptsHint}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** The list of categories, each with its line in plain words. */
function CategoryList(p: { onBack: () => void; onOpen: (c: Category) => void; version?: string; onNews: () => void }) {
  return (
    <div class="rz-uebersicht rz-seite-schmal rz-setup rz-setup-aendern">
      <PageTitle title={tr("settingsTitle")} onBack={p.onBack} />
      <p class="rz-ue-info">{tr("settingsText")}</p>
      <ul class="rz-nav">
        {CATEGORIES.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              class="rz-nav-zeile"
              data-row={c.id}
              aria-describedby={`rz-kat-${c.id}`}
              onClick={() => p.onOpen(c.id)}
            >
              <Icon n={c.icon} />
              <span class="rz-setup-zeile-text">
                <span class="rz-nav-name">{tr(c.name)}</span>
                <span id={`rz-kat-${c.id}`} class="rz-leise rz-setup-zeile-wert">
                  {tr(c.desc)}
                </span>
              </span>
              <Icon n="rechts" />
            </button>
          </li>
        ))}
      </ul>
      {p.version && (
        <button type="button" class="rz-link rz-set-fuss" onClick={p.onNews}>
          {tr("whatsNewLine", { version: p.version })}
        </button>
      )}
    </div>
  );
}

/** Where the focus goes after a change of the shown part: back to the row it was opened from, else to the title. */
function useFocusAfterChange(root: { current: HTMLElement | null }, shown: unknown) {
  const from = useRef<string | null>(null);
  const first = useRef(true);
  useEffect(() => {
    // A step opened alone puts the focus on its own heading.
    if (first.current || shown === "step") {
      first.current = false;
      return;
    }
    const row = from.current;
    from.current = null;
    if (row) root.current?.querySelector<HTMLElement>(`[data-row="${row}"]`)?.focus();
    else root.current?.querySelector<HTMLElement>("#rz-titel")?.focus();
  }, [shown]);
  return from;
}

/** Which category or step is open, the way back one level (also for Esc) and the focus that follows it. */
function useSettingsNav(p: SettingsPageProps, root: { current: HTMLElement | null }) {
  const [category, setCategory] = useState<Category | null>(p.initial === "video" ? "ai" : (p.initial ?? null));
  const [video, setVideo] = useState(p.initial === "video");
  const [step, setStep] = useState<ChangeStep | null>(null);
  const [saved, setSaved] = useState(false);
  /** Closes the open question of the list "My AIs"; Esc closes that before it goes back a level. */
  const ask = useRef<(() => void) | null>(null);
  const from = useFocusAfterChange(root, step || video ? "step" : category);
  // Opened again on the explanation (the link of the import dialog) while the page is already shown.
  useEffect(() => {
    if (p.initial !== "video") return;
    setStep(null);
    setCategory("ai");
    setVideo(true);
  }, [p.initial]);
  const back = () => {
    if (video) {
      from.current = "video";
      setVideo(false);
    } else if (step) {
      from.current = step;
      setStep(null);
    } else {
      from.current = category;
      setSaved(false);
      setCategory(null);
    }
  };
  // The AI chosen in the list "My AIs" is for this category only: leaving it (or the page) goes back to the default AI.
  useEffect(() => {
    if (category !== "ai") return;
    return () => p.store.aiList?.().leave();
  }, [category]);
  // Esc goes back one level (step, category, list) before it leaves the page.
  const inside = !!(step || category || video);
  useEffect(() => {
    p.registerBack?.(inside ? () => (ask.current ? ask.current() : back()) : null);
    return () => p.registerBack?.(null);
  }, [inside, step, category, video]);
  return {
    category,
    step,
    video,
    saved,
    back,
    registerAsk: (close: (() => void) | null) => {
      ask.current = close;
    },
    openVideo: () => setVideo(true),
    openCategory: (c: Category) => {
      from.current = null;
      setCategory(c);
    },
    openStep: (s: ChangeStep) => {
      setSaved(false);
      setStep(s);
    },
    /** A step is left; `ok`: it saved. */
    leaveStep: (ok: boolean) => {
      setSaved(ok);
      from.current = step;
      setStep(null);
    },
    /** A step points to the options of a category. */
    showCategory: (c: SettingsStart) => {
      setStep(null);
      setCategory(c === "video" ? "ai" : c);
      setVideo(c === "video");
    },
  };
}

export function SettingsPage(p: SettingsPageProps) {
  const root = useRef<HTMLDivElement>(null);
  const nav = useSettingsNav(p, root);
  const row = CHANGE_STEPS.find((r) => r.step === nav.step);
  return (
    <div ref={root}>
      {/* Always there, so that the screen reader announces the text when it appears; the visible line is on the category page. */}
      <p class="rz-sr" role="status" aria-live="polite">
        {nav.saved && !row ? tr("setupChangeSaved") : ""}
      </p>
      {row ? (
        <SetupPage
          {...p}
          onSettings={nav.showCategory}
          only={{ step: row.step, title: tr(row.label), leave: nav.leaveStep }}
        />
      ) : nav.video ? (
        <VideoHelpPage
          onBack={nav.back}
          backLabel={tr(CATEGORIES.find((x) => x.id === (nav.category ?? "ai"))!.name)}
        />
      ) : nav.category ? (
        <CategoryPage
          {...p}
          category={nav.category}
          saved={nav.saved}
          onBack={nav.back}
          onOpen={nav.openStep}
          onVideo={nav.openVideo}
          registerAsk={nav.registerAsk}
        />
      ) : (
        <CategoryList onBack={() => p.onDone()} onOpen={nav.openCategory} version={p.version} onNews={p.onNews} />
      )}
    </div>
  );
}
