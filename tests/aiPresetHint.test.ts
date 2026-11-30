import { beforeEach, describe, expect, it } from "vitest";
import { presetHint } from "../src/aiPresetHint";
import { presetById } from "../src/aiPresets";
import { setLanguage } from "../src/i18n";
import type { KeyUse } from "../src/aiKeyBinding";

beforeEach(() => setLanguage("en"));
const use = (state: KeyUse["state"], host = "https://x"): KeyUse => ({ key: null, state, host });
const hint = (id: string, u: KeyUse, needsKey = true) => presetHint(presetById(id)!, u, needsKey);

describe("presetHint", () => {
  it("says a cloud provider needs a key and links to where to get one", () => {
    const h = hint("openai", use("none"));
    expect(h.lines).toEqual(["Needs an API key from this provider (usage can cost money or use up a free quota)."]);
    expect(h.link).toEqual({ text: "Where to get a key", url: "https://platform.openai.com/api-keys" });
    expect(h.warning).toBeUndefined();
    expect(h.unconfirmed).toBeUndefined();
  });
  it("a local provider needs no key and warns about localhost on a phone; its link is the program", () => {
    const h = hint("ollama", use("none"), false);
    expect(h.lines).toHaveLength(2);
    expect(h.lines[0]).toContain("No key needed");
    expect(h.lines[1]).toContain("localhost");
    expect(h.link?.text).toBe("Get the program");
  });
  it("Other / own server explains itself and has no link", () => {
    const h = hint("other", use("none"), false);
    expect(h.lines[0]).toContain("Any server");
    expect(h.link).toBeUndefined();
  });
  it("warns about a key of another address and asks to confirm one that is not confirmed", () => {
    expect(hint("mistral", use("foreign", "https://api.openai.com")).warning).toBe(
      "The saved key belongs to https://api.openai.com. Enter the key for Mistral.",
    );
    expect(hint("mistral", use("unconfirmed", "https://api.mistral.ai")).unconfirmed).toContain(
      "not confirmed for https://api.mistral.ai",
    );
  });
  it("no warning when no key is needed", () => {
    expect(hint("ollama", use("foreign"), false).warning).toBeUndefined();
  });
});
