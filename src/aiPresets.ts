// Presets for the own AI (#197): pure data. A preset only fills the existing settings (provider, address, model);
// the one thing saved besides is which preset was chosen (`aiPreset`), so the settings tab can show it again.
// The request is the same for all of them (src/ai.ts): no response_format is sent, the answer's JSON comes from
// the instructions, so no preset needs a flag for a provider that cannot do a JSON mode.
import type { AiProvider } from "./ai";

export interface AiPreset {
  id: string;
  /** Name in the list; not translated (a product name), except "Other". */
  name: string;
  provider: AiProvider;
  /** Base address as the settings hold it. Empty for "other": the user's own. */
  endpoint: string;
  /** A suggestion: a current, cheap model that answers JSON reliably. Empty: the user's own (a local server's loaded model). */
  model: string;
  needsKey: boolean;
  /** Where to get the key (or, for a local server, where to get the program). Opened only when the user clicks. */
  url?: string;
}

export const OTHER_PRESET = "other";

export const AI_PRESETS: AiPreset[] = [
  {
    id: "openai",
    name: "OpenAI",
    provider: "openai",
    endpoint: "https://api.openai.com/v1",
    model: "gpt-4.1-mini",
    needsKey: true,
    url: "https://platform.openai.com/api-keys",
  },
  {
    id: "anthropic",
    name: "Anthropic",
    provider: "anthropic",
    endpoint: "https://api.anthropic.com",
    model: "claude-haiku-4-5",
    needsKey: true,
    url: "https://console.anthropic.com/settings/keys",
  },
  {
    id: "gemini",
    name: "Google Gemini",
    provider: "openai",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash",
    needsKey: true,
    url: "https://aistudio.google.com/apikey",
  },
  {
    id: "mistral",
    name: "Mistral",
    provider: "openai",
    endpoint: "https://api.mistral.ai/v1",
    model: "mistral-small-latest",
    needsKey: true,
    url: "https://console.mistral.ai/api-keys",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    provider: "openai",
    endpoint: "https://openrouter.ai/api/v1",
    model: "google/gemini-2.5-flash",
    needsKey: true,
    url: "https://openrouter.ai/keys",
  },
  {
    id: "groq",
    name: "Groq",
    provider: "openai",
    endpoint: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile",
    needsKey: true,
    url: "https://console.groq.com/keys",
  },
  {
    id: "ollama",
    name: "Ollama (local)",
    provider: "openai",
    endpoint: "http://localhost:11434/v1",
    model: "llama3.1:8b",
    needsKey: false,
    url: "https://ollama.com/download",
  },
  {
    id: "lmstudio",
    name: "LM Studio (local)",
    provider: "openai",
    endpoint: "http://localhost:1234/v1",
    model: "",
    needsKey: false,
    url: "https://lmstudio.ai/download",
  },
  { id: OTHER_PRESET, name: "", provider: "openai", endpoint: "", model: "", needsKey: false },
];

export const presetById = (id: string): AiPreset | undefined => AI_PRESETS.find((p) => p.id === id);

const sameAddress = (a: string, b: string) => a.trim().replace(/\/+$/, "").toLowerCase() === b.toLowerCase();

/** The preset that fits provider and address (an empty address is the provider's default), else "other". */
export function detectPreset(provider: AiProvider, endpoint: string): AiPreset {
  const fixed = AI_PRESETS.filter((p) => p.id !== OTHER_PRESET && p.provider === provider);
  const found = endpoint.trim()
    ? fixed.find((p) => sameAddress(endpoint, p.endpoint))
    : fixed.find((p) => p.id === provider);
  return found ?? (presetById(OTHER_PRESET) as AiPreset);
}

/**
 * The preset the settings show: the chosen one if it exists and still matches the interface type (the settings can
 * come from different devices), else the one that fits provider and address.
 */
export function currentPreset(s: { aiPreset?: string; aiProvider: AiProvider; aiEndpoint: string }): AiPreset {
  const chosen = s.aiPreset ? presetById(s.aiPreset) : undefined;
  return chosen && chosen.provider === s.aiProvider ? chosen : detectPreset(s.aiProvider, s.aiEndpoint);
}

/** The settings a preset fills. "Other" changes nothing but the choice (the user's own values stay). */
export function presetSettings(
  p: AiPreset,
): { aiPreset: string } | { aiPreset: string; aiProvider: AiProvider; aiEndpoint: string; aiModel: string } {
  return p.id === OTHER_PRESET
    ? { aiPreset: p.id }
    : { aiPreset: p.id, aiProvider: p.provider, aiEndpoint: p.endpoint, aiModel: p.model };
}

/** Every address a preset can reach (for the README's list of network use). */
export const presetAddresses = (): string[] => AI_PRESETS.filter((p) => p.endpoint).map((p) => p.endpoint);
