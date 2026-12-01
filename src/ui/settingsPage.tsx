// The page "Settings" (#219, #250): every option of the plugin inside the view, also on a phone, so Obsidian's settings tab is not
// needed. First a list of categories, each with a line in plain words; a category opens a page of its own (back arrow). The guided
// changes of the first-start guide (change AI, import way, recipe folder: SetupPage with `only`, the same step components) stand at
// the top of the category they belong to; "Run the setup again" is an option of "Advanced". All options come from the one
// definition the settings tab uses (src/settingsSpec.ts); opening or going back saves nothing, a field saves as it is changed.
import { useEffect, useRef, useState } from "preact/hooks";
import { CHANGE_STEPS, changeFacts, changeLine, type ChangeStep } from "../setupChange";
import { CATEGORIES, GUIDED, type Category } from "../settingsCategories";
import { specsIn } from "../settingsSpecs";
import type { SettingsStore } from "../settingsStore";
import { tr } from "../i18n";
import { Icon, type IconName } from "./icons";
import { PageTitle } from "./pageTitle";
import { SetupPage, type SetupPageProps } from "./setupPage";
import { SettingField } from "./settingsFields";

const STEP_ICONS: Record<ChangeStep, IconName> = { ai: "funken", imports: "plus", recipes: "buch" };

export type SettingsPageProps = SetupPageProps & { store: SettingsStore; initial?: Category };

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

/** The page of one category: its guided changes, then its options. */
function CategoryPage(
  p: SettingsPageProps & { category: Category; onBack: () => void; onOpen: (s: ChangeStep) => void },
) {
  const [, again] = useState(0);
  const c = CATEGORIES.find((x) => x.id === p.category)!;
  const steps = GUIDED[p.category];
  return (
    <div class="rz-uebersicht rz-setup rz-setup-aendern">
      <PageTitle title={tr(c.name)} onBack={p.onBack} backAlways />
      <p class="rz-ue-info">{tr(c.desc)}</p>
      {steps && <GuidedRows {...p} steps={steps} />}
      <div class="rz-set-felder">
        {specsIn(p.category).map((s) => (
          <SettingField key={s.id} spec={s} store={p.store} onSaved={() => again((n) => n + 1)} onSetup={p.onWhole} />
        ))}
      </div>
    </div>
  );
}

export function SettingsPage(p: SettingsPageProps) {
  const [category, setCategory] = useState<Category | null>(p.initial ?? null);
  const [step, setStep] = useState<ChangeStep | null>(null);
  const [saved, setSaved] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // Back: the focus returns to the row the page was opened from.
  const from = useRef<string | null>(null);
  const first = useRef(true);
  useEffect(() => {
    const el = root.current;
    if (first.current) {
      first.current = false;
      return;
    }
    if (step) return;
    if (from.current) {
      el?.querySelector<HTMLElement>(`[data-row="${from.current}"]`)?.focus();
      from.current = null;
    } else el?.querySelector<HTMLElement>("#rz-titel")?.focus();
  }, [category, step]);

  const row = CHANGE_STEPS.find((r) => r.step === step);
  return (
    <div ref={root}>
      {/* Always there, so that the screen reader announces the text when it appears; the visible line is the one below. */}
      <p class="rz-sr" role="status" aria-live="polite">
        {saved && !row ? tr("setupChangeSaved") : ""}
      </p>
      {row ? (
        <SetupPage
          {...p}
          onSettings={(c) => {
            setStep(null);
            setCategory(c);
          }}
          only={{
            step: row.step,
            title: tr(row.label),
            leave: (ok) => {
              setSaved(ok);
              from.current = row.step;
              setStep(null);
            },
          }}
        />
      ) : category ? (
        <CategoryPage
          {...p}
          category={category}
          onBack={() => {
            from.current = category;
            setSaved(false);
            setCategory(null);
          }}
          onOpen={(s) => {
            setSaved(false);
            setStep(s);
          }}
        />
      ) : (
        <div class="rz-uebersicht rz-setup rz-setup-aendern">
          <PageTitle title={tr("settingsTitle")} onBack={() => p.onDone()} />
          <p class="rz-ue-info">{tr("settingsText")}</p>
          <ul class="rz-nav">
            {CATEGORIES.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  class="rz-nav-zeile"
                  data-row={c.id}
                  aria-describedby={`rz-kat-${c.id}`}
                  onClick={() => {
                    from.current = null;
                    setCategory(c.id);
                  }}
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
        </div>
      )}
    </div>
  );
}
