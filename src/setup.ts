// The first-start guide (#195), pure rules: when it is due, which way of importing the settings mean, which settings a
// choice writes and which steps the guide has. Tests in tests/setup.test.ts. The page is src/ui/setupPage.tsx, what it
// writes is src/setupService.ts.
import { currentPreset, presetById, OTHER_PRESET, PICTURE_RESET } from "./aiPresets";
import type { AiProvider } from "./ai";
import type { Processor, Ready } from "./processor";

/** Version of the guide. A guide with new content for everyone raises it; users who saw an older one see it again. */
export const SETUP_VERSION = 1;

/** The version stored for a user (a number; anything else, also a missing or damaged value, is "never"). */
export const seenVersion = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** Does the guide open by itself? Not seen yet, or only an older version of it. */
export const setupDue = (seen: unknown): boolean => seenVersion(seen) < SETUP_VERSION;

/**
 * May the hint "what is new" show? Not while the guide is due: it comes first, and the hint shows once the guide is left.
 * What is new is not marked as seen by the guide.
 */
export const newsMayShow = (enabled: boolean, guideDue: boolean): boolean => enabled && !guideDue;

/** The three ways of importing the guide offers (step "imports"). */
export type ImportWay = "none" | "ai" | "processor";

/**
 * Which way the settings mean. "Automatic" is the first of Claude, GitHub and the own AI that is set up, so with nothing
 * set up it is the same as "None": the card "Without AI" is the current one for it.
 */
export function importWay(processor: Processor, ready: Ready): ImportWay {
  if (processor === "claude" || processor === "github") return "processor";
  if (processor === "ai") return "ai";
  if (processor === "none") return "none";
  if (ready.claude || ready.github) return "processor";
  return ready.ai ? "ai" : "none";
}

/**
 * The processor setting a click on a card writes; null: leave it as it is. A way that already is the current one writes
 * nothing, so "Automatic" and a set up Claude or GitHub stay. "A processor" writes nothing either: it is set up in
 * the settings. "Your own AI" is written only once the key is saved and the AI is ready (see `aiUseWay`).
 */
export function processorForWay(way: ImportWay, current: Processor, ready: Ready): Processor | null {
  if (way === "none" && importWay(current, ready) !== "none") return "none";
  return null;
}

/**
 * "Use this AI" makes the own AI the way of importing, with the settings as they are after saving (`ready`). A way that
 * already means the own AI stays as it is: "Automatic" with a ready AI is not changed to "ai".
 */
export const aiUseWay = (current: Processor, ready: Ready): Processor | null =>
  importWay(current, ready) === "ai" ? null : "ai";

/** The steps of the guide; "ai" only when the own AI was chosen. "done" is the closing page after them (#218), not counted. */
export type SetupStep = "welcome" | "recipes" | "imports" | "ai" | "first" | "done";

export function stepsFor(way: ImportWay): SetupStep[] {
  return way === "ai" ? ["welcome", "recipes", "imports", "ai", "first"] : ["welcome", "recipes", "imports", "first"];
}

/** "Step 2 of 5" and the neighbours of a step; a step that is not part of the steps (the AI step after a change of mind) counts as the one before it. */
export function stepPosition(step: SetupStep, way: ImportWay) {
  const steps = stepsFor(way);
  // The closing page: every step is done, Back goes to the first recipe.
  if (step === "done") return { n: steps.length, of: steps.length, back: "first" as SetupStep, next: undefined };
  const i = Math.max(0, steps.indexOf(step));
  return { n: i + 1, of: steps.length, back: steps[i - 1], next: steps[i + 1] };
}

/** The settings of the own AI the guide looks at. */
export interface AiFields {
  aiPreset: string;
  aiProvider: AiProvider;
  aiEndpoint: string;
  aiModel: string;
}

/** What the AI step holds: the provider chosen, a key typed (never saved before "Use this AI") and a typed model. */
export interface AiDraft {
  preset: string;
  key: string;
  model?: string;
  /** "Use the key of …": the AI whose key goes to this one instead of a typed key (checked against the address of the draft). */
  keyFrom?: string;
}

/**
 * The settings the draft stands for, without writing anything. Like the settings tab: another provider brings its address
 * and suggested model. A model typed in the guide wins for every provider (#218: the field is filled with the suggestion
 * when the provider changes); without one the same provider keeps what is set (also a model typed in the settings), and
 * otherwise the suggestion counts. "Other" and unknown ids change nothing.
 */
export function aiCandidate(s: AiFields, draft: Pick<AiDraft, "preset" | "model">): AiFields {
  const preset = presetById(draft.preset);
  if (!preset || preset.id === OTHER_PRESET) return { ...s };
  const same = currentPreset(s).id === preset.id;
  const typed = draft.model?.trim() ?? "";
  const kept = same ? s.aiModel.trim() : "";
  const model = typed || kept || preset.model;
  return same
    ? { ...s, aiModel: model }
    : { aiPreset: preset.id, aiProvider: preset.provider, aiEndpoint: preset.endpoint, aiModel: model };
}

/** What has to be written for the draft (null: nothing): a changed provider writes all four fields and starts the picture settings over (consent and image model), the same one only a changed model. */
export function aiPresetWrite(
  s: AiFields,
  draft: Pick<AiDraft, "preset" | "model">,
): (Partial<AiFields> & Partial<typeof PICTURE_RESET>) | null {
  const c = aiCandidate(s, draft);
  if (c.aiPreset !== s.aiPreset || c.aiProvider !== s.aiProvider || c.aiEndpoint !== s.aiEndpoint)
    return { ...c, ...PICTURE_RESET };
  return c.aiModel === s.aiModel ? null : { aiModel: c.aiModel };
}

/** Where the guide links to; opened only when the user clicks. */
export const USER_GUIDE_URL = "https://github.com/JakobBolenbach/better-cooking/blob/main/docs/user-guide.md";
export const PROCESSOR_GUIDE_URL = `${USER_GUIDE_URL}#processors`;
