// The AI key is bound to the origin (scheme, host, port) it was saved for (#197): there is one secret slot, and a preset
// change (or a settings change that arrives from another device through data.json) must not send the key to another
// provider, nor from https to http. The origin is remembered per device and vault in Obsidian's local storage, never
// in data.json. Pure functions, tested in tests/aiKeyBinding.test.ts.
import { endpointOf, endpointValid, type AiSettings } from "./ai";

/** Local storage key (per device and vault) for the origin the saved AI key belongs to. */
export const AI_KEY_HOST_STORAGE = "better-cooking-ai-key-host";

/** Origin the settings send requests to, lower case ("https://api.mistral.ai"); "" if the address is not valid. */
export function keyOrigin(s: AiSettings): string {
  if (!endpointValid(s.endpoint)) return "";
  try {
    return new URL(endpointOf(s)).origin.toLowerCase();
  } catch {
    return "";
  }
}

/** A remembered value: an origin, or a bare host as the first state of this feature wrote it (read as https). */
function boundOrigin(bound: unknown): string {
  if (typeof bound !== "string" || !bound.trim()) return "";
  const b = bound.trim().toLowerCase();
  return b.includes("://") ? b : `https://${b}`;
}

/** Keys whose prefix names their provider: such a key must not be bound silently to another provider's address. */
const PREFIX_DOMAINS: [string, string][] = [
  ["sk-ant-", "anthropic.com"],
  ["gsk_", "groq.com"],
  ["AIza", "googleapis.com"],
  ["sk-or-", "openrouter.ai"],
];

/** The key's prefix names a provider and the address belongs to another one. Other prefixes never contradict. */
export function prefixContradicts(secret: string, origin: string): boolean {
  const hit = PREFIX_DOMAINS.find(([prefix]) => secret.startsWith(prefix));
  if (!hit) return false;
  let host = "";
  try {
    host = new URL(origin).hostname;
  } catch {
    return true;
  }
  return !(host === hit[1] || host.endsWith(`.${hit[1]}`));
}

export interface KeyUse {
  /** The key to send, or null: none saved, it belongs to another origin, or it is not confirmed yet. */
  key: string | null;
  /** `foreign`: bound to another origin (`host` names it). `unconfirmed`: saved before keys were bound and it is unclear for whom. */
  state: "none" | "ok" | "foreign" | "unconfirmed";
  /** The origin the saved key belongs to (foreign), or would belong to (unconfirmed, ok). */
  host: string;
  /** Remember this origin for the key (the silent binding of a key saved before this rule). */
  bindTo?: string;
}

/**
 * May the saved key go to the address in `s`? `bound`: the origin remembered for the key, if any; `preset`: the saved
 * `aiPreset` setting. Without a remembered origin the key is bound silently only if the settings are from before presets
 * (`preset` empty: nobody chose a provider) and the key's prefix does not name another provider; otherwise the user
 * has to confirm it.
 */
export function keyUse(secret: string | null, bound: unknown, s: AiSettings, preset: string): KeyUse {
  if (!secret) return { key: null, state: "none", host: "" };
  const here = keyOrigin(s);
  const was = boundOrigin(bound);
  if (was) return was === here ? { key: secret, state: "ok", host: was } : { key: null, state: "foreign", host: was };
  if (!preset && here && !prefixContradicts(secret, here))
    return { key: secret, state: "ok", host: here, bindTo: here };
  return { key: null, state: "unconfirmed", host: here };
}

/**
 * The key for a candidate that is not saved yet (the connection test of the first-start guide): a key typed for it goes
 * to its address; otherwise the saved key only if it is bound to that address (`keyUse`, `preset`: the candidate's id,
 * so an unbound key is "unconfirmed" and is not sent).
 */
export function candidateKeyUse(
  secret: string | null,
  bound: unknown,
  ai: AiSettings,
  preset: string,
  typedKey: string,
): KeyUse {
  const typed = typedKey.trim();
  return typed ? { key: typed, state: "ok", host: keyOrigin(ai) } : keyUse(secret, bound, ai, preset);
}
