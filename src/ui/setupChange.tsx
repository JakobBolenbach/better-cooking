// The page "Setup" (#219): where to change what the first-start guide set, from the view itself (also on a phone). Each row opens one
// step of the guide on its own (SetupPage with `only`: the same step components, state and connection test, a bar with Back and the
// step's own save button); the last row starts the whole guide, like the command "Run the setup again". Opening or going back saves
// nothing; after saving the page says so and shows the new value.
import { useState } from "preact/hooks";
import { CHANGE_STEPS, changeFacts, changeLine, type ChangeStep } from "../setupChange";
import { tr } from "../i18n";
import { Icon, type IconName } from "./icons";
import { SetupPage, type SetupPageProps } from "./setupPage";

const ICONS: Record<ChangeStep, IconName> = { ai: "funken", imports: "plus", recipes: "buch" };

export function SetupChangePage(p: SetupPageProps) {
  const [open, setOpen] = useState<ChangeStep | null>(null);
  const [saved, setSaved] = useState(false);
  const row = CHANGE_STEPS.find((r) => r.step === open);
  if (row)
    return (
      <SetupPage
        {...p}
        only={{
          step: row.step,
          title: tr(row.label),
          leave: (ok) => {
            setSaved(ok);
            setOpen(null);
          },
        }}
      />
    );
  const facts = changeFacts(p.host, p.total);
  return (
    <div class="rz-uebersicht rz-setup rz-setup-aendern">
      <header class="rz-ue-kopf">
        <div class="rz-ue-titelzeile">
          <h1 id="rz-titel" class="rz-ue-titel rz-setup-titel" tabIndex={-1}>
            {tr("setupChangeTitle")}
          </h1>
        </div>
        <p class="rz-ue-info">{tr("setupChangeText")}</p>
      </header>
      <p class={`rz-setup-ergebnis${saved ? " ok" : ""}`} role="status" aria-live="polite">
        {saved ? tr("setupChangeSaved") : ""}
      </p>
      <ul class="rz-nav">
        {CHANGE_STEPS.map((r) => (
          <li key={r.step}>
            <button
              type="button"
              class="rz-nav-zeile"
              onClick={() => {
                setSaved(false);
                setOpen(r.step);
              }}
            >
              <Icon n={ICONS[r.step]} />
              <span class="rz-setup-zeile-text">
                <span class="rz-nav-name">{tr(r.label)}</span>
                <span class="rz-leise rz-setup-zeile-wert">{changeLine(r.step, facts)}</span>
              </span>
            </button>
          </li>
        ))}
        <li>
          <button type="button" class="rz-nav-zeile" onClick={p.onWhole}>
            <Icon n="nochmal" />
            <span class="rz-setup-zeile-text">
              <span class="rz-nav-name">{tr("setupCommand")}</span>
              <span class="rz-leise rz-setup-zeile-wert">{tr("setupChangeWholeLine")}</span>
            </span>
          </button>
        </li>
      </ul>
    </div>
  );
}
