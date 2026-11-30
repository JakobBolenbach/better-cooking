// The first three steps of the first-start guide (#195): welcome, recipe folder and the way of importing. Each writes
// the same settings the settings tab writes (through the host).
import { useMemo } from "preact/hooks";
import type { ImportWay } from "../setup";
import { PROCESSOR_GUIDE_URL } from "../setup";
import { tr, type Key, type LanguageSetting, type NoteLangSetting } from "../i18n";
import { Select, StepHead, StepNav } from "./setupNav";
import type { FolderChoice, SetupHost } from "./setupHost";

export interface StepProps {
  host: SetupHost;
  onBack?: () => void;
  onNext: () => void;
  onSkip: () => void;
}

const folderName = (path: string) => path || tr("setupFolderTop");

/** The option text of a folder: its name and how many recipes it holds. */
export function folderLabel(f: FolderChoice): string {
  const path = folderName(f.path);
  if (!f.exists) return tr("setupFolderOptionMissing", { path });
  if (f.recipes === 0) return tr("setupFolderOptionNone", { path });
  return f.recipes === 1 ? tr("setupFolderOptionOne", { path }) : tr("setupFolderOptionMany", { path, n: f.recipes });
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
        label={tr("setLanguage")}
        value={h.language}
        options={[
          ["auto", tr("languageAuto")],
          ["de", "Deutsch"],
          ["en", "English"],
        ]}
        onChange={(v) => h.setLanguage(v as LanguageSetting)}
      />
      <StepNav onNext={p.onNext} onSkip={p.onSkip} />
    </>
  );
}

/** "Your recipe folder: Recipes, 34 recipes" for the folder of the settings (`total`: what the view found in it). */
function folderSummary(path: string, exists: boolean, total: number): string {
  const name = folderName(path);
  if (!exists) return tr("setupFolderMissing", { path: name });
  if (total === 0) return tr("setupFolderCountNone", { path: name });
  return total === 1 ? tr("setupFolderCountOne", { path: name }) : tr("setupFolderCountMany", { path: name, n: total });
}

export function RecipesStep(p: StepProps & { total: number }) {
  const h = p.host;
  const folders = useMemo(() => h.folders(), [h.folder, p.total]);
  const offer = h.createOffer();
  const current = folders.find((f) => f.path === h.folder);
  return (
    <>
      <StepHead title={tr("setupRecipesTitle")}>
        <p>{tr("setupRecipesText")}</p>
      </StepHead>
      <Select
        label={tr("setFolder")}
        value={h.folder}
        options={folders.map((f) => [f.path, folderLabel(f)])}
        onChange={(v) => void h.setFolder(v)}
      />
      <p class="rz-ordner-hinweis" role="status">
        {folderSummary(h.folder, current?.exists ?? false, p.total)}
      </p>
      {offer !== null && (
        <div>
          <button type="button" class="rz-knopf" onClick={() => void h.setFolder(offer, true)}>
            {tr("setupCreateFolder", { path: offer })}
          </button>
        </div>
      )}
      <Select
        label={tr("setNoteFormat")}
        hint={tr("setupNoteLanguageHint")}
        value={h.noteFormat}
        options={[
          ["ui", tr("setNoteFormatUi")],
          ["de", tr("setNoteFormatDe")],
          ["en", tr("setNoteFormatEn")],
        ]}
        onChange={(v) => h.setNoteFormat(v as NoteLangSetting)}
      />
      <StepNav onBack={p.onBack} onNext={p.onNext} onSkip={p.onSkip} />
    </>
  );
}

const WAYS: { id: ImportWay; title: Key; text: Key }[] = [
  { id: "none", title: "setupWayNone", text: "setupWayNoneText" },
  { id: "ai", title: "setupWayAi", text: "setupWayAiText" },
  { id: "processor", title: "setupWayProcessor", text: "setupWayProcessorText" },
];

export function ImportsStep(p: StepProps & { way: ImportWay; onWay: (way: ImportWay) => void }) {
  const h = p.host;
  const next = () => {
    // "Without AI" over another way is written now; the own AI is written by its own step once it can be used.
    if (p.way === "none") h.useNone();
    p.onNext();
  };
  return (
    <>
      <StepHead title={tr("setupImportsTitle")}>
        <p>{tr("setupImportsText")}</p>
      </StepHead>
      <div class="rz-setup-wege" role="radiogroup" aria-labelledby="rz-setup-ueberschrift">
        {WAYS.map((w) => (
          <div key={w.id} class={`rz-setup-karte${p.way === w.id ? " an" : ""}`}>
            <label class="rz-setup-karte-kopf">
              <input
                type="radio"
                name="rz-setup-weg"
                value={w.id}
                checked={p.way === w.id}
                onChange={() => p.onWay(w.id)}
              />
              <span class="rz-setup-karte-titel">{tr(w.title)}</span>
              {h.way === w.id && <span class="rz-setup-marke">{tr("setupCurrent")}</span>}
              <span class="rz-setup-karte-text">{tr(w.text)}</span>
            </label>
            {p.way === w.id && w.id === "none" && h.way !== "none" && (
              <p class="rz-leise rz-setup-hinweis">{tr("setupWayKeeps")}</p>
            )}
            {p.way === w.id && w.id === "processor" && (
              <div class="rz-setup-karte-aktionen">
                <a class="rz-knopf rz-knopf-klein" href={PROCESSOR_GUIDE_URL} target="_blank" rel="noopener">
                  {tr("setupWayProcessorGuide")}
                </a>
                <button type="button" class="rz-knopf rz-knopf-klein" onClick={h.openSettings}>
                  {tr("setupWayProcessorSettings")}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      <StepNav onBack={p.onBack} onNext={next} onSkip={p.onSkip} />
    </>
  );
}
