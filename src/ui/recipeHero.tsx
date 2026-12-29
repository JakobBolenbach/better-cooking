// Header of the recipe page: image, category, language switch, title, description, key facts, source and hints.
import type { RecipeView } from "../types";
import { Inline, importStateLabel } from "./shared";
import { Icon } from "./icons";
import { LanguageSwitch } from "./recipeToolbar";
import { tr } from "../i18n";
import { findingsText } from "../importCheck";
import { ImproveBanner } from "./improveBanner";
import { ImprovingLine } from "./improvingLine";
import { ImproveFailedLine } from "./improveFailedLine";
import { shownError } from "../improveOffer";
import type { SyncRun } from "../importSync";
import { HeroFacts, HeroImage, HeroSource } from "./heroParts";
import { AssumptionActions, AssumptionLine, assumptionsText } from "./assumptionLine";
import { firstAssumedStep } from "../assumptionState";

export function RecipeHero(p: {
  r: RecipeView;
  faktor: number;
  languages?: { path: string; label: string }[];
  onOpen: (path: string) => void;
  /** A proposal for an improved version waits for a look (ADR 0007). */
  improve?: { onClick?: () => void; other?: boolean };
  /** "Pull now" for the improvement job of a first version (#133). */
  onSyncNow?: SyncRun;
  /** The improvement could not be started (#171): "Retry" and closing the line. */
  onFailed?: { retry: () => Promise<void>; close: () => void };
  /** "Improve with …" next to the line that says how the recipe was read (#171). */
  improveNow?: { processor: "claude" | "github"; onClick: () => void };
  /** "That's right" (ADR 0011). */
  onConfirmAssumptions?: () => Promise<unknown>;
}) {
  const { r } = p;
  const box = !r.improving && !r.improveCard && !!r.importState && r.importState !== "fertig";
  const pending = !!r.assumptions && !r.assumptions.confirmed;
  // The reasons of others. The plugin's own sentence is not in it: the page says it from the markers as they are now.
  const reasons = shownError(r);
  // Added steps alone are no warning: a calm box. With other reasons they share the warning box (one box per page).
  const calm = pending && (!box || (!r.assumptions!.others && !reasons));
  const step = pending ? firstAssumedStep(r.steps) : -1;
  // Not while an improvement runs or a proposal waits for a look: the proposal may replace the steps.
  const assumptionsBusy = !!r.improving || r.importState === "offen" || !!r.improvement || !!r.improveCard;
  return (
    <header class="rz-held">
      <HeroImage r={r} />
      <div class="rz-held-text">
        {r.category && <span class="rz-oberzeile">{r.category}</span>}
        {p.languages && <LanguageSwitch r={r} languages={p.languages} onOpen={p.onOpen} />}
        <h1 id="rz-rezept-titel" class="rz-rezept-titel">
          {r.title}
        </h1>
        {r.description && (
          <p class="rz-beschreibung">
            <Inline text={r.description} />
          </p>
        )}
        <HeroFacts r={r} faktor={p.faktor} />
        <HeroSource r={r} improveNow={p.improveNow} />
        {r.improveFailed && !r.improving && p.onFailed && (
          <ImproveFailedLine failed={r.improveFailed} onRetry={p.onFailed.retry} onClose={p.onFailed.close} />
        )}
        {r.improving && <ImprovingLine improving={r.improving} onSyncNow={p.onSyncNow} />}
        {box && !calm && (
          <div class="rz-hinweis rz-hinweis-warn">
            <Icon n="warnung" large={16} />
            <div class="rz-annahmen-inhalt">
              <span>
                {tr("importState", { state: importStateLabel(r.importState) })}
                {reasons ? `: ${reasons}` : ""}
              </span>
              {pending && (
                <>
                  <span>{assumptionsText(r.assumptions!)}</span>
                  <AssumptionActions busy={assumptionsBusy} onConfirm={p.onConfirmAssumptions} step={step} />
                </>
              )}
            </div>
          </div>
        )}
        {r.assumptions && (r.assumptions.confirmed || calm) && (
          <AssumptionLine a={r.assumptions} busy={assumptionsBusy} onConfirm={p.onConfirmAssumptions} step={step} />
        )}
        {p.improve && <ImproveBanner onView={p.improve.onClick} other={p.improve.other} />}
        {r.findings && (
          <p class="rz-hinweis rz-hinweis-warn">
            <Icon n="warnung" large={16} />
            {tr("findingsHint", { what: findingsText(r.findings) })}
          </p>
        )}
      </div>
    </header>
  );
}
