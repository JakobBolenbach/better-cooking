// The last two pages of the first-start guide (#195): the first recipe (paste a link, an example recipe or an empty
// folder), then a closing page (#218) that says the setup is done and what happens next, and lists where to find what.
// The link is tried at once (#225): the import dialog opens over the guide and a successful send comes back here.
import { useState } from "preact/hooks";
import { USER_GUIDE_URL } from "../setup";
import { noteName } from "../parse";
import { tr } from "../i18n";
import { StepHead, StepNav } from "./setupNav";
import type { StepProps } from "./setupSteps";
import type { SetupThen } from "./setupPage";

const FIND = ["setupFindShopping", "setupFindPlan", "setupFindTimers", "setupFindSettings"] as const;

/** The first recipe: each choice is tried here and leads to the closing page; the cards are the only ways on. */
export function FirstStep(
  p: StepProps & { total: number; onChoose: (then?: SetupThen) => void; tryImport: () => Promise<string | null> },
) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const link = async () => {
    setBusy(true);
    const message = await p.tryImport();
    setBusy(false);
    // Closed without a send: the step stays, nothing is chosen.
    if (message !== null) p.onChoose({ imported: message });
  };
  const example = async () => {
    setBusy(true);
    setError("");
    const r = await p.host.addExample();
    setBusy(false);
    if (r.ok) p.onChoose({ open: r.path });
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
            <button type="button" class="rz-knopf rz-knopf-haupt" disabled={busy} onClick={() => void link()}>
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
            <button type="button" class="rz-knopf" onClick={() => p.onChoose()}>
              {p.total > 0 ? tr("setupFirstOwn") : tr("setupFirstEmpty")}
            </button>
          </div>
        </div>
      </div>
      <StepNav onBack={p.onBack} busy={busy} />
    </>
  );
}

/** The closing page: the setup is done, with what happens next; its main button opens the example or the recipes. */
export function DoneStep(p: { then?: SetupThen; onBack: () => void; onDone: (then?: SetupThen) => void }) {
  const t = p.then;
  const main = t && "open" in t ? tr("setupDoneOpenExample") : t && "imported" in t ? tr("setupFirstOwn") : undefined;
  return (
    <>
      <StepHead title={tr("setupDoneTitle")}>
        {t && (
          <p class="rz-ordner-hinweis" role="status">
            {"open" in t ? tr("setupExampleAdded", { title: noteName(t.open) }) : t.imported}
          </p>
        )}
        <p>{tr("setupDoneText")}</p>
      </StepHead>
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
      <StepNav onBack={p.onBack} onNext={() => p.onDone(t)} nextLabel={main ?? tr("setupDone")} />
    </>
  );
}
