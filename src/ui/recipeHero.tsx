// Header of the recipe page: image, category, language switch, title, description, key facts, source and hints.
import { scaledResult } from "../quantities";
import type { RecipeView } from "../types";
import { Image, Inline, importStateLabel } from "./shared";
import { timeShort } from "../timeShort";
import { Icon } from "./icons";
import { LanguageSwitch } from "./recipeToolbar";
import { hostOf } from "../source";
import { tr } from "../i18n";
import { findingsText } from "../importCheck";
import { ImproveBanner } from "./improveBanner";
import { ImprovingLine } from "./improvingLine";
import { ImproveFailedLine } from "./improveFailedLine";
import { shownError } from "../improveOffer";
import { processorName } from "../processor";
import type { SyncRun } from "../importSync";
import { AssumptionActions, AssumptionLine, assumptionsText } from "./assumptionLine";
import { firstAssumedStep } from "../assumptionState";
import { readWayKey, wayOfNote } from "../readWay";
import { creditParts } from "../coverCredit";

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
  const host = r.source ? hostOf(r.source) : undefined;
  const way = wayOfNote(r);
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
      <div class="rz-held-bild">
        <Image src={r.imageSrc} alt={r.title} />
        {r.coverCredit && r.imageSrc && (
          <p class="rz-bildnachweis">
            {creditParts(r.coverCredit).map((c) =>
              c.href ? (
                <a href={c.href} target="_blank" rel="noopener">
                  {c.text}
                </a>
              ) : (
                c.text
              ),
            )}
          </p>
        )}
      </div>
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
        <ul class="rz-fakten">
          {r.timeTotal && (
            <li>
              <Icon n="uhr" />
              <span>
                <b>{timeShort(r.timeTotal)}</b> {tr("total")}
              </span>
            </li>
          )}
          {r.timeActive && (
            <li>
              <Icon n="besteck" />
              <span>
                <b>{timeShort(r.timeActive)}</b> {tr("active")}
              </span>
            </li>
          )}
          {r.result && (
            <li>
              <Icon n="personen" />
              <span>
                <b>{scaledResult(r.result, r.servings, p.faktor)}</b>
              </span>
            </li>
          )}
        </ul>
        {(r.author || r.source || way) && (
          <p class="rz-quelle">
            {r.author && <span>{r.author}</span>}
            {r.source && (
              <a href={r.source} target="_blank" rel="noopener">
                <Icon n="extern" large={14} />
                {host ?? tr("source")}
              </a>
            )}
            {way && (
              <span class="rz-weg">{tr(r.translationOf && way === "ai" ? "readTranslated" : readWayKey(way))}</span>
            )}
            {way && p.improveNow && (
              <button type="button" class="rz-knopf rz-knopf-klein" onClick={p.improveNow.onClick}>
                <Icon n="funken" large={14} />
                {tr("improveNowMenu", { processor: processorName(p.improveNow.processor) })}
              </button>
            )}
          </p>
        )}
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
