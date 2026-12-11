// The reader of "What can I cook?" (#264): which language goes to the AI, and no reader without an own AI.
import { describe, expect, it, vi } from "vitest";
import { cookReader } from "../src/cookReader";
import type { NoteLang } from "../src/noteFormat";

const host = (ai: boolean, lang: NoteLang) => ({
  aiAvailable: () => ai,
  noteFormat: () => ({ lang }),
  readHave: vi.fn(async () => ({ ok: true as const, items: ["Ei"] })),
});

describe("cookReader", () => {
  it("hands the language of the notes on, not the interface language", async () => {
    const h = host(true, "en");
    await cookReader(h)!("Eier und Butter", undefined);
    expect(h.readHave).toHaveBeenCalledWith("Eier und Butter", "en", undefined);
    const d = host(true, "de");
    await cookReader(d)!("eggs", undefined);
    expect(d.readHave).toHaveBeenCalledWith("eggs", "de", undefined);
  });
  it("hands the AI the user chose on to the request", async () => {
    const h = host(true, "de");
    await cookReader(h)!("Eier", "ab12cd34");
    expect(h.readHave).toHaveBeenCalledWith("Eier", "de", "ab12cd34");
  });
  it("is unset without an own AI", () => {
    expect(cookReader(host(false, "de"))).toBeUndefined();
  });
});
