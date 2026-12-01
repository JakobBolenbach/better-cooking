// The page "Setup" (#219): where to change what the first-start guide set, from the view itself (also on a phone). Each row opens one
// step of the guide on its own (SetupPage with `only`: the same step components, state and connection test, a bar with Back and the
// step's own save button); the last row starts the whole guide, like the command "Run the setup again". Opening or going back saves
// nothing; after saving the page says so and shows the new value.
import { useEffect, useRef, useState } from "preact/hooks";
import { CHANGE_STEPS, changeFacts, changeLine, type ChangeStep } from "../setupChange";
import { tr } from "../i18n";
import { Icon, type IconName } from "./icons";
import { PageTitle } from "./pageTitle";
import { SetupPage, type SetupPageProps } from "./setupPage";

const ICONS: Record<ChangeStep, IconName> = { ai: "funken", imports: "plus", recipes: "buch" };

export function SetupChangePage(p: SetupPageProps) {
  const [open, setOpen] = useState<ChangeStep | null>(null);
  const [saved, setSaved] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const from = useRef<ChangeStep | null>(null);
  // Back from a step: the focus returns to the row it was opened from.
  useEffect(() => {
    if (open || !from.current) return;
    root.current?.querySelector<HTMLElement>(`[data-row="${from.current}"]`)?.focus();
    from.current = null;
  }, [open]);
  const row = CHANGE_STEPS.find((r) => r.step === open);
  const facts = changeFacts(p.host, p.total);
  return (
    <div ref={root}>
      {/* Always there, so that the screen reader announces the text when it appears; the visible line is the one below. */}
      <p class="rz-sr" role="status" aria-live="polite">
        {saved && !row ? tr("setupChangeSaved") : ""}
      </p>
      {row ? (
        <SetupPage
          {...p}
          only={{
            step: row.step,
            title: tr(row.label),
            leave: (ok) => {
              setSaved(ok);
              from.current = row.step;
              setOpen(null);
            },
          }}
        />
      ) : (
        <div class="rz-uebersicht rz-setup rz-setup-aendern">
          <PageTitle title={tr("setupChangeTitle")} onBack={() => p.onDone()} />
          <p class="rz-ue-info">{tr("setupChangeText")}</p>
          <p class="rz-setup-ergebnis ok" aria-hidden="true">
            {saved ? tr("setupChangeSaved") : ""}
          </p>
          <ul class="rz-nav">
            {CHANGE_STEPS.map((r) => (
              <li key={r.step}>
                <button
                  type="button"
                  class="rz-nav-zeile"
                  data-row={r.step}
                  aria-label={tr(r.label)}
                  aria-describedby={`rz-aendern-${r.step}`}
                  onClick={() => {
                    setSaved(false);
                    setOpen(r.step);
                  }}
                >
                  <Icon n={ICONS[r.step]} />
                  <span class="rz-setup-zeile-text">
                    <span class="rz-nav-name">{tr(r.label)}</span>
                    <span id={`rz-aendern-${r.step}`} class="rz-leise rz-setup-zeile-wert">
                      {changeLine(r.step, facts)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" class="rz-nav-zeile" aria-describedby="rz-aendern-ganz" onClick={p.onWhole}>
                <Icon n="nochmal" />
                <span class="rz-setup-zeile-text">
                  <span class="rz-nav-name">{tr("setupCommand")}</span>
                  <span id="rz-aendern-ganz" class="rz-leise rz-setup-zeile-wert">
                    {tr("setupChangeWholeLine")}
                  </span>
                </span>
              </button>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
