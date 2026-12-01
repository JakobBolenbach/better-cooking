// The first three steps of the first-start guide (#195): welcome, recipe folder and the way of importing. Each writes
// the same settings the settings tab writes (through the host).
import { useState } from "preact/hooks";
import type { ImportWay } from "../setup";
import { PROCESSOR_GUIDE_URL } from "../setup";
import { folderLabel, folderName } from "../setupFolders";
import { tr, type Key, type LanguageSetting, type NoteLangSetting } from "../i18n";
import { Select, StepHead, StepNav } from "./setupNav";
import type { SetupHost } from "./setupHost";
import type { SettingsStart } from "../settingsCategories";
import { specName, specOptions } from "../settingsSpecs";

export interface StepProps {
  host: SetupHost;
  onBack?: () => void;
  /** Moves on, or (alone) leaves; `saved` false: nothing was written, so no confirmation (#219). */
  onNext: (saved?: boolean) => void;
  /** Not given in the single-step mode (#219): a step that is changed from the view cannot be skipped. */
  onSkip?: () => void;
  /** A step opened alone from the page "Setup" (#219): it holds only what is saved with its own button. */
  alone?: boolean;
  /** The AI step opened alone from "Change AI": it must not change the way of importing. */
  keepWay?: boolean;
  /** Goes to a category of the page "Settings" (the options the step only points to). */
  onSettings: (category: SettingsStart) => void;
  /** The text of the main button; without it "Next". */
  nextLabel?: string;
}

export function WelcomeStep(p: StepProps) {
  const h = p.host;
  return (
    <>
      <StepHead title={tr("setupWelcomeTitle")}>
        <p>{tr("setupWelcomeText")}</p>
        {h.returning && <p class="rz-ordner-hinweis">{tr("setupWelcomeReturning")}</p>}
      </StepHead>
      <Select
        label={specName("language")}
        value={h.language}
        options={specOptions("language")}
        onChange={(v) => h.setLanguage(v as LanguageSetting)}
      />
      <StepNav onNext={p.onNext} onSkip={p.onSkip} nextLabel={p.nextLabel} />
    </>
  );
}

/** "Your recipe folder: Recipes, 34 recipes" (`recipes`: how many it holds). */
function folderSummary(path: string, exists: boolean, recipes: number): string {
  const name = folderName(path);
  if (!exists) return tr("setupFolderMissing", { path: name });
  if (recipes === 0) return tr("setupFolderCountNone", { path: name });
  return recipes === 1
    ? tr("setupFolderCountOne", { path: name })
    : tr("setupFolderCountMany", { path: name, n: recipes });
}

/** The recipe folder is a choice that is applied with Next (only if it changed); Skip and Back leave the settings alone. */
export function RecipesStep(p: StepProps & { total: number }) {
  const h = p.host;
  const [chosen, setChosen] = useState(h.folder);
  const [busy, setBusy] = useState(false);
  // Read at every draw: the vault changes (a folder is created, notes arrive) and a stored list would be wrong.
  const folders = h.folders();
  const offer = h.createOffer(p.total);
  const current = folders.find((f) => f.path === chosen);
  // The view counts the recipes of the folder of the settings; the others come from the list.
  const recipes = chosen === h.folder ? p.total : (current?.recipes ?? 0);
  // Alone (#219) the folder that is set but missing is created with Save too; in the guide Next never does it silently.
  const change = chosen !== h.folder || (!!p.alone && !current?.exists);
  const next = async () => {
    setBusy(true);
    // A folder that does not exist yet is created, never switched to silently as a missing one.
    let ok = true;
    if (change) ok = await h.setFolder(chosen, !current?.exists);
    setBusy(false);
    // Alone: nothing written (unchanged, or creating failed) is no "Saved".
    if (ok) p.onNext(change);
  };
  const create = async () => {
    if (offer === null) return;
    setBusy(true);
    const ok = await h.setFolder(offer, true);
    if (ok) setChosen(offer);
    setBusy(false);
    // Alone (#219) the folder is saved by this: leave with "Saved."
    if (ok && p.alone) p.onNext(true);
  };
  return (
    <>
      <StepHead title={tr("setupRecipesTitle")}>
        <p>{tr("setupRecipesText")}</p>
      </StepHead>
      <Select
        label={specName("folder")}
        value={chosen}
        options={folders.map((f) => [f.path, folderLabel(f)])}
        onChange={setChosen}
      />
      <p class="rz-ordner-hinweis" role="status">
        {folderSummary(chosen, current?.exists ?? false, recipes)}
      </p>
      {offer !== null && (
        <div>
          <button type="button" class="rz-knopf" disabled={busy} onClick={() => void create()}>
            {tr("setupCreateFolder", { path: offer })}
          </button>
        </div>
      )}
      {!p.alone && (
        <Select
          label={specName("noteFormat")}
          hint={tr("setupNoteLanguageHint")}
          value={h.noteFormat}
          options={specOptions("noteFormat")}
          onChange={(v) => h.setNoteFormat(v as NoteLangSetting)}
        />
      )}
      <StepNav
        onBack={p.onBack}
        onNext={p.alone && !change ? undefined : () => void next()}
        onSkip={p.onSkip}
        nextLabel={p.nextLabel}
        busy={busy}
      />
    </>
  );
}

const WAYS: { id: ImportWay; title: Key; text: Key }[] = [
  { id: "none", title: "setupWayNone", text: "setupWayNoneText" },
  { id: "ai", title: "setupWayAi", text: "setupWayAiText" },
  { id: "processor", title: "setupWayProcessor", text: "setupWayProcessorText" },
];

export function ImportsStep(p: StepProps & { way: ImportWay; touched: boolean; onWay: (way: ImportWay) => void }) {
  const h = p.host;
  // Only a choice the user made is written, and only "Without AI" over another way; the own AI is written by its step.
  const writes = p.touched && p.way === "none" && (!p.alone || h.way !== "none");
  const next = () => {
    if (writes) h.useNone();
    p.onNext(writes);
  };
  // Alone (#219) a button only where there is something to do: Without AI over another way, or on to the AI step. Claude or
  // GitHub is set up in the settings (the card says where), and a way that is the current one needs no saving.
  const action = !p.alone || p.way === "ai" || writes;
  return (
    <>
      <StepHead title={tr("setupImportsTitle")}>
        <p>{tr("setupImportsText")}</p>
      </StepHead>
      <div class="rz-setup-wege" role="radiogroup" aria-labelledby="rz-setup-ueberschrift">
        {WAYS.map((w) => (
          <div key={w.id} class={`rz-setup-karte${p.way === w.id ? " an" : ""}`}>
            {/* Title and text are one label: a tap anywhere on them chooses the way (#218, a phone's finger lands on the text). */}
            <label class="rz-setup-karte-wahl">
              <span class="rz-setup-karte-kopf">
                <input
                  type="radio"
                  name="rz-setup-weg"
                  value={w.id}
                  checked={p.way === w.id}
                  aria-describedby={`rz-setup-weg-${w.id}`}
                  onChange={() => p.onWay(w.id)}
                />
                <span class="rz-setup-karte-titel">{tr(w.title)}</span>
                {h.way === w.id && <span class="rz-setup-marke">{tr("setupCurrent")}</span>}
              </span>
              <span id={`rz-setup-weg-${w.id}`} class="rz-setup-karte-text">
                {tr(w.text)}
              </span>
            </label>
            {p.touched && p.way === w.id && w.id === "none" && h.way !== "none" && (
              <p class="rz-leise rz-setup-hinweis">{tr("setupWayKeeps")}</p>
            )}
            {p.way === w.id && w.id === "processor" && (
              <div class="rz-setup-karte-aktionen">
                <a class="rz-knopf rz-knopf-klein" href={PROCESSOR_GUIDE_URL} target="_blank" rel="noopener">
                  {tr("setupWayProcessorGuide")}
                </a>
                <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => p.onSettings("ai")}>
                  {tr("setupWayProcessorSettings")}
                </button>
                <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => p.onSettings("video")}>
                  {tr("videoHelpImportLink")}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      <StepNav
        onBack={p.onBack}
        onNext={action ? next : undefined}
        onSkip={p.onSkip}
        nextLabel={p.alone ? (p.way === "ai" ? tr("next") : tr("setupSave")) : p.nextLabel}
      />
    </>
  );
}
