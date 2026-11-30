// The first-start guide (#195), pure rules: when it is due, which way of importing the settings mean, which settings a
// choice writes and which steps the guide has. Tests in tests/setup.test.ts. The page is src/ui/setupPage.tsx, what it
// writes is src/setupService.ts.
import { currentPreset, presetById, presetSettings, OTHER_PRESET } from "./aiPresets";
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

/** Step "Your own AI" ends with "Use this AI": the setting is written only when the AI can be used. */
export const aiUseWay = (current: Processor, aiReady: boolean): Processor | null =>
  aiReady && current !== "ai" ? "ai" : null;

/** The steps of the guide; "ai" only when the own AI was chosen. */
export type SetupStep = "welcome" | "recipes" | "imports" | "ai" | "first";

export function stepsFor(way: ImportWay): SetupStep[] {
  return way === "ai" ? ["welcome", "recipes", "imports", "ai", "first"] : ["welcome", "recipes", "imports", "first"];
}

/** "Step 2 of 5" and the neighbours of a step; a step that is not part of the steps (the AI step after a change of mind) counts as the one before it. */
export function stepPosition(step: SetupStep, way: ImportWay) {
  const steps = stepsFor(way);
  const i = Math.max(0, steps.indexOf(step));
  return { n: i + 1, of: steps.length, back: steps[i - 1], next: steps[i + 1] };
}

/**
 * The settings written when a provider was chosen in the guide (null: nothing). A preset fills address and model, but
 * only when the choice differs from what the settings show or no model is set yet, so a model the user typed stays.
 */
export function aiPresetWrite(
  s: { aiPreset?: string; aiProvider: AiProvider; aiEndpoint: string; aiModel: string },
  chosen: string,
): ReturnType<typeof presetSettings> | null {
  const preset = presetById(chosen);
  if (!preset || preset.id === OTHER_PRESET) return null;
  if (currentPreset(s).id === preset.id && s.aiModel.trim()) return null;
  return presetSettings(preset);
}

/** Where the guide links to; opened only when the user clicks. */
export const USER_GUIDE_URL = "https://github.com/JakobBolenbach/better-cooking/blob/main/docs/user-guide.md";
export const PROCESSOR_GUIDE_URL = `${USER_GUIDE_URL}#processors`;
