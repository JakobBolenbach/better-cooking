import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => {
  class TFile {
    name: string;
    extension: string;
    stat = { mtime: 1 };
    constructor(public path: string) {
      this.name = path.split("/").pop()!;
      this.extension = this.name.split(".").pop()!;
    }
  }
  class Notice {
    constructor(_message?: string) {}
  }
  return { TFile, Notice, normalizePath: (p: string) => p };
});

import { StoresNotes } from "../src/storesService";
import { fakeVault } from "./vaultFake";

function service(existing: Record<string, string>, o: { own?: string; list?: string; lang?: "de" | "en" } = {}) {
  const v = fakeVault(existing);
  const s = new StoresNotes({
    app: { vault: v.vault } as never,
    noteLang: () => o.lang ?? "en",
    shoppingListPath: () => o.list ?? "Shopping list.md",
    own: () => o.own ?? "",
  });
  return { ...v, s };
}

describe("StoresNotes path", () => {
  it("is the default of the note language next to the shopping list", () => {
    expect(service({}).s.path()).toBe("Stores.md");
    expect(service({}, { lang: "de", list: "Küche/Einkaufsliste.md" }).s.path()).toBe("Küche/Läden.md");
  });
  it("takes an existing default note of either language, next to the shopping list", () => {
    expect(service({ "Läden.md": "# x" }).s.path()).toBe("Läden.md");
    expect(service({ "Küche/Stores.md": "" }, { list: "Küche/Liste.md" }).s.path()).toBe("Küche/Stores.md");
  });
  it("takes the path of the setting, with .md added", () => {
    expect(service({}, { own: "Shops/Preise" }).s.path()).toBe("Shops/Preise.md");
  });
});

describe("StoresNotes edit", () => {
  it("creates the note with its title on the first change that writes", async () => {
    const { s, texts } = service({});
    const r = await s.edit({ kind: "saveStore", name: "Lidl", km: 2 });
    expect(r).toEqual({ text: "# Stores\n\n## Lidl\n- Distance: 2 km\n", changed: true });
    expect(texts.get("Stores.md")).toBe(r?.text);
  });
  it("creates no note for a change that does nothing", async () => {
    const { s, texts } = service({});
    expect(await s.edit({ kind: "removeStore", name: "Lidl" })).toEqual({ text: "", changed: false });
    expect(texts.has("Stores.md")).toBe(false);
  });
  it("changes only its lines of an existing note and reads the text back", async () => {
    const note = "# Stores\n\nMy text\n\n## Lidl\n- Tip: x\n";
    const { s, texts } = service({ "Stores.md": note });
    const r = await s.edit({ kind: "saveStore", name: "Lidl", place: "Berlin" });
    expect(r?.changed).toBe(true);
    expect(texts.get("Stores.md")).toBe("# Stores\n\nMy text\n\n## Lidl\n- Place: Berlin\n- Tip: x\n");
    expect(await s.read()).toContain("My text");
  });
  it("writes in the note language", async () => {
    const { s, texts } = service({}, { lang: "de" });
    await s.edit({ kind: "saveStore", name: "Aldi", place: "Hamburg" });
    expect(texts.get("Läden.md")).toBe("# Läden\n\n## Aldi\n- Ort: Hamburg\n");
  });
});
