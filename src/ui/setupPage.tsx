// The first-start guide (#195): a page of the view (not a dialog), so it works on a phone, can be left and comes back with the
// command or the settings button. Five steps, each skippable, with Back, and a closing page (#218); the steps write the
// settings the settings tab writes.
import { useEffect, useRef, useState } from "preact/hooks";
import { stepPosition, type ImportWay, type SetupStep } from "../setup";
import { tr } from "../i18n";
import { AiStep } from "./setupAi";
import { DoneStep, FirstStep } from "./setupFirst";
import { ImportsStep, RecipesStep, WelcomeStep } from "./setupSteps";
import type { SetupHost } from "./setupHost";
import type { SettingsStart } from "../settingsCategories";

/** What the closing page says and does: the example recipe to open, or what happens with the import that was sent (#225). */
export type SetupThen = { open: string } | { imported: string } | undefined;

export interface SetupPageProps {
  host: SetupHost;
  /** Recipes the view found in the recipe folder. */
  total: number;
  /** The guide was finished or left (`seen` is told by the hook of the App); with the example, it opens. */
  onDone: (then?: SetupThen) => void;
  /** Opens the import dialog over the guide: the message of a successful send, or null when it closed without one. */
  tryImport: () => Promise<string | null>;
  /** The row "Run the setup again" of the page "Setup" (#219): the whole guide, like the command. */
  onWhole: () => void;
  /** The step points to options of the page "Settings" (#250): go to that category. */
  onSettings: (category: SettingsStart) => void;
}

/**
 * One step of the guide on its own (#219), opened from the page "Setup": the same step component and state, but the bar has
 * Back (nothing saved) and the step's own save action. `leave(true)` after saving, `leave(false)` for Back.
 */
export interface SingleStep {
  step: SetupStep;
  title: string;
  leave: (saved: boolean) => void;
}

export function SetupPage(p: SetupPageProps & { only?: SingleStep }) {
  const [step, setStep] = useState<SetupStep>(p.only?.step ?? p.host.startStep ?? "welcome");
  const [way, setWay] = useState<ImportWay>((p.only?.step ?? p.host.startStep) === "ai" ? "ai" : p.host.way);
  const [touched, setTouched] = useState(false);
  // What the closing page carries out: the choice of the first recipe.
  const [then, setThen] = useState<SetupThen>(undefined);
  const root = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  const pos = stepPosition(step, way);

  // A new step: the keyboard and screen readers follow to its heading, and a long step starts at its top.
  useEffect(() => {
    // Alone (#219) the step is opened by a tap on a row: its heading gets the focus at once.
    if (first.current && !p.only) {
      first.current = false;
      return;
    }
    first.current = false;
    root.current?.querySelector<HTMLElement>("#rz-setup-ueberschrift")?.focus();
  }, [step]);

  const only = p.only;
  // The guide moves on. Alone, "own AI" chosen on the imports step goes on to the AI step; anything else saves and leaves.
  const common = only
    ? {
        host: p.host,
        onSettings: p.onSettings,
        alone: true,
        onBack: () => (step === only.step ? only.leave(false) : setStep(only.step)),
        keepWay: only.step === "ai",
        // `saved` false: nothing was written (the step says so), back to the page without "Saved".
        onNext: (saved?: boolean) => (step === "imports" && way === "ai" ? setStep("ai") : only.leave(saved !== false)),
        nextLabel: step === "ai" ? undefined : tr("setupSave"),
      }
    : {
        host: p.host,
        onSettings: p.onSettings,
        onBack: pos.back ? () => setStep(pos.back) : undefined,
        onNext: () => pos.next && setStep(pos.next),
        onSkip: () => pos.next && setStep(pos.next),
      };
  return (
    <div class="rz-uebersicht rz-seite-schmal rz-setup" ref={root}>
      {only ? (
        // Alone: the step's own heading is the one that shows; this one is for the page landmark only.
        <h1 id="rz-titel" class="rz-sr" tabIndex={-1}>
          {only.title}
        </h1>
      ) : (
        <header class="rz-ue-kopf">
          <div class="rz-ue-titelzeile">
            <h1 id="rz-titel" class="rz-ue-titel rz-setup-titel" tabIndex={-1}>
              {tr("setupTitle")}
            </h1>
            {step !== "done" && (
              <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => p.onDone()}>
                {tr("setupSkipAll")}
              </button>
            )}
          </div>
          <p class="rz-ue-info rz-setup-schritt-nr" role="status">
            {tr("setupStep", { n: pos.n, of: pos.of })}
          </p>
          <div class="rz-setup-punkte" aria-hidden="true">
            {Array.from({ length: pos.of }, (_, i) => (
              <span key={i} class={i < pos.n ? "an" : ""} />
            ))}
          </div>
        </header>
      )}
      <section class="rz-setup-schritt" aria-labelledby="rz-setup-ueberschrift">
        {step === "welcome" && <WelcomeStep {...common} />}
        {step === "recipes" && <RecipesStep {...common} total={p.total} />}
        {step === "imports" && (
          <ImportsStep
            {...common}
            way={way}
            touched={touched}
            onWay={(w) => {
              setTouched(true);
              setWay(w);
            }}
          />
        )}
        {step === "ai" && <AiStep {...common} />}
        {step === "first" && (
          <FirstStep
            {...common}
            total={p.total}
            onChoose={(t) => {
              setThen(t);
              setStep("done");
            }}
            tryImport={p.tryImport}
          />
        )}
        {step === "done" && <DoneStep then={then} onBack={() => setStep("first")} onDone={p.onDone} />}
      </section>
    </div>
  );
}
