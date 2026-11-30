// Last step of the first-start guide (#195): the first recipe (paste a link, an example recipe or an empty folder) and a
// short list of where to find what.
import { useState } from "preact/hooks";
import { USER_GUIDE_URL } from "../setup";
import { tr } from "../i18n";
import { StepHead, StepNav } from "./setupNav";
import type { StepProps } from "./setupSteps";
import type { SetupThen } from "./setupPage";

const FIND = ["setupFindShopping", "setupFindPlan", "setupFindTimers", "setupFindSettings"] as const;

export function FirstStep(p: StepProps & { total: number; onDone: (then?: SetupThen) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const example = async () => {
    setBusy(true);
    setError("");
    const r = await p.host.addExample();
    setBusy(false);
    if (r.ok) p.onDone({ open: r.path });
    else setError(r.message);
  };
  return (
    <>
      <StepHead title={tr("setupFirstTitle")}>
        <p>{tr("setupFirstText")}</p>
        {p.total > 0 && (
          <p class="rz-ordner-hinweis">
            {p.total === 1 ? tr("setupFirstHaveOne") : tr("setupFirstHaveMany", { n: p.total })}
          </p>
        )}
      </StepHead>
      <div class="rz-setup-wege">
        <div class="rz-setup-karte">
          <span class="rz-setup-karte-titel">{tr("setupFirstImportTitle")}</span>
          <span class="rz-setup-karte-text">{tr("setupFirstImportText")}</span>
          <div class="rz-setup-karte-aktionen">
            <button type="button" class="rz-knopf rz-knopf-haupt" onClick={() => p.onDone({ import: true })}>
              {tr("setupFirstImport")}
            </button>
          </div>
        </div>
        <div class="rz-setup-karte">
          <span class="rz-setup-karte-titel">{tr("setupFirstExampleTitle")}</span>
          <span class="rz-setup-karte-text">{tr("setupFirstExampleText")}</span>
          <div class="rz-setup-karte-aktionen">
            <button type="button" class="rz-knopf" disabled={busy} onClick={() => void example()}>
              {tr("setupFirstExample")}
            </button>
          </div>
          <p class="rz-setup-warnung" role="alert">
            {error}
          </p>
        </div>
        <div class="rz-setup-karte">
          <span class="rz-setup-karte-titel">{tr("setupFirstLookTitle")}</span>
          <span class="rz-setup-karte-text">{tr("setupFirstLookText")}</span>
          <div class="rz-setup-karte-aktionen">
            <button type="button" class="rz-knopf" onClick={() => p.onDone()}>
              {p.total > 0 ? tr("setupFirstOwn") : tr("setupFirstEmpty")}
            </button>
          </div>
        </div>
      </div>
      <h3 class="rz-setup-unter">{tr("setupFindTitle")}</h3>
      <ul class="rz-setup-liste">
        {FIND.map((k) => (
          <li key={k}>{tr(k)}</li>
        ))}
      </ul>
      <p>
        <a href={USER_GUIDE_URL} target="_blank" rel="noopener">
          {tr("setupFindGuide")}
        </a>
      </p>
      <StepNav onBack={p.onBack} onNext={() => p.onDone()} nextLabel={tr("setupDone")} />
    </>
  );
}
