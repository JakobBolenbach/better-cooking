// Presets for the own AI (#197): pure data (and the translated name of "Other"). A preset only fills the existing settings (provider, address, model);
// the one thing saved besides is which preset was chosen (`aiPreset`), so the settings tab can show it again.
// The request is the same for all of them (src/ai.ts): no response_format is sent, the answer's JSON comes from
// the instructions, so no preset needs a flag for a provider that cannot do a JSON mode.
import { DEFAULT_ENDPOINT, type AiProvider } from "./ai";
import { tr } from "./i18n";

export interface AiPreset {
  id: string;
  /** Name in the list; not translated (a product name), except "Other / own server". */
  name: string;
  provider: AiProvider;
  /** Base address as the settings hold it. Empty for "other": the user's own. */
  endpoint: string;
  /** A suggestion: a current, cheap model that answers JSON reliably. Empty: the user's own (a local server's loaded model). */
  model: string;
  needsKey: boolean;
  /** Where to get the key (or, for a local server, where to get the program). Opened only when the user clicks. */
  url?: string;
  /** Present when the provider's images endpoint can make a picture for a recipe (ADR 0013); a preset without it cannot. */
  image?: ImageSupport;
}

/** What a preset needs to ask for a picture on `{address}/images/generations` (src/aiImage.ts). */
export interface ImageSupport {
  /** A suggested model; the setting "Image model" can replace it. */
  model: string;
  /** `openai`: size, quality and format are sent; `gemini`: only model, prompt and the answer format (its compatibility layer rejects the rest). */
  style: "openai" | "gemini";
  /** About what one picture costs, in cents (lowest and highest; equal for one number): the question names it in the user's language. */
  cents: readonly [number, number];
}

export const OTHER_PRESET = "other";

export const AI_PRESETS: AiPreset[] = [
  {
    id: "openai",
    name: "OpenAI",
    provider: "openai",
    endpoint: "https://api.openai.com/v1",
    model: "gpt-6-luna",
    needsKey: true,
    url: "https://platform.openai.com/api-keys",
    image: { model: "gpt-image-2", style: "openai", cents: [1, 4] },
  },
  {
    id: "anthropic",
    name: "Anthropic",
    provider: "anthropic",
    endpoint: "https://api.anthropic.com",
    model: "claude-haiku-5-5",
    needsKey: true,
    url: "https://platform.claude.com/settings/keys",
  },
  {
    id: "gemini",
    name: "Google Gemini",
    provider: "openai",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-3.5-flash-lite",
    needsKey: true,
    url: "https://aistudio.google.com/apikey",
    image: { model: "gemini-2.5-flash-image", style: "gemini", cents: [4, 4] },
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
    model: "google/gemma-4-31b-it:free",
    needsKey: true,
    url: "https://openrouter.ai/keys",
  },
  {
    id: "groq",
    name: "Groq",
    provider: "openai",
    endpoint: "https://api.groq.com/openai/v1",
    model: "openai/gpt-oss-120b",
    needsKey: true,
    url: "https://console.groq.com/keys",
  },
  {
    id: "cohere",
    name: "Cohere",
    provider: "openai",
    endpoint: "https://api.cohere.ai/compatibility/v1",
    model: "command-a-plus-05-2026",
    needsKey: true,
    url: "https://dashboard.cohere.com/api-keys",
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

/** The name in the list: the product name, only "Other / own server" is translated. */
export const presetName = (p: AiPreset): string => (p.id === OTHER_PRESET ? tr("setAiOther") : p.name);

export const presetById = (id: string): AiPreset | undefined => AI_PRESETS.find((p) => p.id === id);

const sameAddress = (a: string, b: string) => a.trim().replace(/\/+$/, "").toLowerCase() === b.toLowerCase();

/** The preset that fits provider and address (an empty address is the provider's default), else "other". */
export function detectPreset(provider: AiProvider, endpoint: string): AiPreset {
  const address = endpoint.trim() || DEFAULT_ENDPOINT[provider];
  return (
    AI_PRESETS.find((p) => p.id !== OTHER_PRESET && p.provider === provider && sameAddress(address, p.endpoint)) ??
    (presetById(OTHER_PRESET) as AiPreset)
  );
}

/**
 * The preset the settings show: "other" if chosen (any interface type); a chosen preset only while the address still
 * fits it (a changed address, also from another device, makes the choice obsolete); else the one that fits.
 */
export function currentPreset(s: { aiPreset?: string; aiProvider: AiProvider; aiEndpoint: string }): AiPreset {
  const chosen = s.aiPreset ? presetById(s.aiPreset) : undefined;
  if (chosen?.id === OTHER_PRESET) return chosen;
  const found = detectPreset(s.aiProvider, s.aiEndpoint);
  return chosen && chosen.id === found.id ? chosen : found;
}

/**
 * Whether a key is needed, from the address (not from the choice): a known cloud address needs one, a local preset
 * does not; an address of the user's own only needs one for the Anthropic interface.
 */
export function aiKeyNeeded(s: { aiProvider: AiProvider; aiEndpoint: string }): boolean {
  const p = detectPreset(s.aiProvider, s.aiEndpoint);
  return p.id === OTHER_PRESET ? !(s.aiProvider === "openai" && !!s.aiEndpoint.trim()) : p.needsKey;
}

/**
 * The picture settings a provider change starts over with (ADR 0013): the consent was given for one provider's price and
 * the image model belongs to its images endpoint, so neither carries over. The empty model means "the preset's own".
 */
export const PICTURE_RESET = { aiPictures: "ask", aiImageModel: "", aiPicturesFor: "" } as const;

/** The settings a preset fills. "Other" changes nothing but the choice (the user's own values stay). */
export function presetSettings(
  p: AiPreset,
):
  | { aiPreset: string }
  | ({ aiPreset: string; aiProvider: AiProvider; aiEndpoint: string; aiModel: string } & typeof PICTURE_RESET) {
  return p.id === OTHER_PRESET
    ? { aiPreset: p.id }
    : { aiPreset: p.id, aiProvider: p.provider, aiEndpoint: p.endpoint, aiModel: p.model, ...PICTURE_RESET };
}

/** Every address a preset can reach (for the README's list of network use). */
export const presetAddresses = (): string[] => AI_PRESETS.filter((p) => p.endpoint).map((p) => p.endpoint);
