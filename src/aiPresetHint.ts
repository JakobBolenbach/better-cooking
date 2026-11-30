// The hint under the provider list (#197, #195): whether a key is needed, a warning for a saved key that must not go to
// this address, and the link to where to get one (opened only by a click). One pure function for the settings tab and the
// first-start guide; they only draw it (DOM or JSX). Tests in tests/aiPresetHint.test.ts.
import { OTHER_PRESET, presetName, type AiPreset } from "./aiPresets";
import type { KeyUse } from "./aiKeyBinding";
import { tr } from "./i18n";

export interface PresetHint {
  /** Plain lines: needs a key or not, what "other" means, the note on `localhost` on a phone. */
  lines: string[];
  /** The saved key belongs to another address. */
  warning?: string;
  /** The saved key is not confirmed for this address; the user can confirm it. */
  unconfirmed?: string;
  link?: { text: string; url: string };
}

export function presetHint(preset: AiPreset, use: KeyUse, needsKey: boolean): PresetHint {
  const other = preset.id === OTHER_PRESET;
  const lines = [other ? tr("setAiOtherHint") : preset.needsKey ? tr("setAiNeedsKey") : tr("setAiNoKey")];
  if (!other && !preset.needsKey) lines.push(tr("setAiLocalPhone"));
  return {
    lines,
    warning:
      needsKey && use.state === "foreign"
        ? tr("aiKeyForeign", { host: use.host, name: presetName(preset) })
        : undefined,
    unconfirmed: needsKey && use.state === "unconfirmed" ? tr("aiKeyUnconfirmed", { host: use.host }) : undefined,
    link: preset.url
      ? { text: preset.needsKey ? tr("setAiGetKey") : tr("setAiGetProgram"), url: preset.url }
      : undefined,
  };
}
