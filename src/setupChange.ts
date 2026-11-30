// The page "Setup" (#219): the rows that open one step of the first-start guide on its own, and the short line that says
// what is set now. Pure, tests in tests/setupChange.test.ts. The page is src/ui/setupChange.tsx.
import { presetById, presetName } from "./aiPresets";
import type { Key } from "./i18n";
import { tr } from "./i18n";
import { folderLabel } from "./setupFolders";
import type { ImportWay, SetupStep } from "./setup";
import type { SetupHost } from "./ui/setupHost";

/** The steps that can be opened alone, in the order of the page. The welcome step is not one: it writes the language at once, so there is nothing to save or to leave unsaved. */
export const CHANGE_STEPS = [
  { step: "ai", label: "setupChangeAi" },
  { step: "imports", label: "setupChangeImports" },
  { step: "recipes", label: "setupChangeFolder" },
] as const satisfies readonly { step: SetupStep; label: Key }[];

export type ChangeStep = (typeof CHANGE_STEPS)[number]["step"];

/** What the settings hold, as far as the page shows it. */
export interface ChangeFacts {
  ai: { preset: string; model: string; ready: boolean; keySaved: boolean };
  way: ImportWay;
  folder: string;
  folderExists: boolean;
  /** Recipes the view found in the recipe folder. */
  total: number;
}

const WAY_NAMES: Record<ImportWay, Key> = {
  none: "setupWayNone",
  ai: "setupWayAi",
  processor: "setupWayProcessor",
};

/** "Google Gemini · gemini-3.5-flash-lite"; an AI that is not set up says so. */
export function aiLine(a: ChangeFacts["ai"]): string {
  const preset = presetById(a.preset);
  if (!preset || (!a.ready && !a.keySaved)) return tr("setupChangeAiNone");
  const model = a.model.trim() || preset.model;
  return model ? `${presetName(preset)} · ${model}` : presetName(preset);
}

/** The line under a row: the current value in one short line. */
export function changeLine(step: ChangeStep, f: ChangeFacts): string {
  if (step === "ai") return aiLine(f.ai);
  if (step === "imports") return tr(WAY_NAMES[f.way]);
  return folderLabel({ path: f.folder, recipes: f.total, exists: f.folderExists });
}

/** The facts the page shows, read from the host (asked at every draw: a step that saved changes them). */
export function changeFacts(host: SetupHost, total: number): ChangeFacts {
  const ai = host.ai();
  return {
    ai: { preset: ai.preset, model: ai.model, ready: ai.ready, keySaved: ai.state !== "none" },
    way: host.way,
    folder: host.folder,
    folderExists: host.folderExists,
    total,
  };
}
