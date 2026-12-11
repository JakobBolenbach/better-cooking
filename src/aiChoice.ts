// Which own AI an action uses (ADR 0022 decisions 2 and 4): the kinds of action, the AIs that fit a kind, the choice per
// kind (the one remembered on this device if it still fits, else the default, else the first that fits, and why the
// default was not taken), and what the picker shows. The choice is kept per device in the local storage under
// `LOCAL_KEYS.aiChoice`, one JSON object with an entry per kind; what is read from there is untrusted. Pure, tested in
// tests/aiChoice.test.ts.
import { profileIdValid } from "./aiProfiles";
import type { VisionSupport } from "./aiVision";

/** The kinds of AI action; the last choice is remembered per kind. */
export type AiKind = "import" | "translate" | "cook" | "receipt";
export const AI_KINDS: readonly AiKind[] = ["import", "translate", "cook", "receipt"];

/** What the choice needs to know of an AI: derived on demand, never stored (ADR 0022 decision 4). */
export interface AiInfo {
  id: string;
  /** The name shown (src/aiProfiles.ts `profileLabels`). */
  label: string;
  /** Usable on this device: a valid address, a key bound to it where one is needed. */
  ready: boolean;
  vision: VisionSupport;
}

/** An AI the picker offers; `unsure`: it may not take pictures ("not sure", only for receipts). */
export interface AiOption {
  id: string;
  label: string;
  unsure: boolean;
}

/** Why the default was not taken: no key or no valid address on this device, or a model that takes no pictures. */
export type SkipReason = "notReady" | "noVision";

export interface AiPick {
  kind: AiKind;
  /** The AI the action uses when it starts now; when none fits, the first AI that is ready (else the default), so the existing messages stand and name the model that takes no pictures. */
  id: string;
  /** "none": nothing is shown (one AI set up, or none fits); "fixed": the line "with: X"; "select": the list. */
  show: "none" | "fixed" | "select";
  /** The AIs that fit, the default first, then the order of the list. */
  options: AiOption[];
  /** Set when the default does not fit and the choice was not the user's. */
  skipped?: { label: string; reason: SkipReason };
}

/** Whether an AI fits a kind (ADR 0022 decision 4): ready for all; for receipts also a model that does not refuse pictures. */
export const fits = (kind: AiKind, a: AiInfo): boolean => a.ready && (kind !== "receipt" || a.vision !== "no");

/**
 * The choice for a kind. `remembered` is the profile id kept for this kind (or undefined); it counts only if that AI is still
 * set up, ready and fits. `defaultId` is the default of the settings.
 */
export function pickFor(kind: AiKind, all: readonly AiInfo[], defaultId: string, remembered?: string): AiPick {
  const ordered = [...all.filter((a) => a.id === defaultId), ...all.filter((a) => a.id !== defaultId)];
  const options = ordered
    .filter((a) => fits(kind, a))
    .map((a) => ({ id: a.id, label: a.label, unsure: kind === "receipt" && a.vision === "unknown" }));
  const kept = options.find((o) => o.id === remembered);
  const chosen = kept ?? options.find((o) => o.id === defaultId) ?? options[0];
  const missed = all.find((a) => a.id === defaultId);
  const skipped =
    !kept && chosen && chosen.id !== defaultId && missed
      ? { label: missed.label, reason: missed.ready ? ("noVision" as const) : ("notReady" as const) }
      : undefined;
  // None fits: the id of the first AI that is ready (the one whose model takes no pictures, so the screen can say so), else the default's.
  const fallback = ordered.find((a) => a.ready)?.id ?? defaultId;
  const show = all.length <= 1 || options.length === 0 ? "none" : options.length === 1 ? "fixed" : "select";
  return { kind, id: chosen?.id ?? fallback, show, options, ...(skipped ? { skipped } : {}) };
}

/** The remembered choices of a stored value (untrusted: anything may be there): an id per kind, only well-formed ones. */
export function readChoices(raw: unknown): Partial<Record<AiKind, string>> {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Partial<Record<AiKind, string>> = {};
  for (const kind of AI_KINDS) {
    const id = (value as Record<string, unknown>)[kind];
    if (profileIdValid(id)) out[kind] = id;
  }
  return out;
}

/** The stored value after the user chose `id` for `kind` (the other kinds stay). */
export const withChoice = (raw: unknown, kind: AiKind, id: string): Partial<Record<AiKind, string>> => ({
  ...readChoices(raw),
  ...(profileIdValid(id) ? { [kind]: id } : {}),
});
