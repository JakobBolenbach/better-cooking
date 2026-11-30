// The AI key is bound to the host it was saved for (#197): there is one secret slot, and a preset change (or a settings
// change that arrives from another device through data.json) must not send the key to another provider. The host is
// remembered per device in Obsidian's local storage, never in data.json. Pure functions, tested in tests/aiKeyBinding.test.ts.
import { endpointOf, endpointValid, type AiSettings } from "./ai";

/** Local storage key (per device and vault) for the host the saved AI key belongs to. */
export const AI_KEY_HOST_STORAGE = "better-cooking-ai-key-host";

/** Host (with port) the settings send requests to, lower case; "" if the address is not valid. */
export function keyHost(s: AiSettings): string {
  if (!endpointValid(s.endpoint)) return "";
  try {
    return new URL(endpointOf(s)).host.toLowerCase();
  } catch {
    return "";
  }
}

export interface KeyUse {
  /** The key to send, or null: none saved, or it belongs to another host. */
  key: string | null;
  state: "none" | "ok" | "foreign";
  /** The host the saved key belongs to (for the message). */
  host: string;
  /** The key had no host yet: remember this one (a key saved before this rule was set up for the current address). */
  bindTo?: string;
}

/** May the saved key go to the address in `s`? `bound`: the host remembered for the key, if any. */
export function keyUse(secret: string | null, bound: unknown, s: AiSettings): KeyUse {
  if (!secret) return { key: null, state: "none", host: "" };
  const here = keyHost(s);
  const was = typeof bound === "string" ? bound.toLowerCase() : "";
  if (!was) return { key: secret, state: "ok", host: here, ...(here ? { bindTo: here } : {}) };
  return was === here ? { key: secret, state: "ok", host: was } : { key: null, state: "foreign", host: was };
}
