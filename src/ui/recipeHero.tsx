// Header of the recipe page: image, category, language switch, title, description, key facts, source and hints.
import type { RecipeView } from "../types";
import { Inline } from "./shared";
import { ImportStatus } from "./importStatus";
import { Icon } from "./icons";
import { LanguageSwitch } from "./recipeToolbar";
import { tr } from "../i18n";
import { findingsText } from "../importCheck";
import { ImproveBanner } from "./improveBanner";
import { ImprovingLine } from "./improvingLine";
import { ImproveFailedLine } from "./improveFailedLine";
import type { SyncRun } from "../importSync";
import { HeroFacts, HeroImage, HeroSource } from "./heroParts";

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
        <ImportStatus r={r} onConfirm={p.onConfirmAssumptions} />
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
