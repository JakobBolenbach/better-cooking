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

import { ListNotes } from "../src/listNotes";
import { DEFAULTS } from "../src/settings";
import { fakeVault } from "./vaultFake";

const RECIPE = (title: string) => `---\ntitle: ${title}\n---\n\n## Zutaten\n\n- 1 Ei\n`;

function setup() {
  const v = fakeVault({
    "Wochenplan.md": "## 2099-01-01 · Do\n\n- [[Suppe]]\n",
    "Recipes/Suppe.md": RECIPE("Suppe"),
    "Recipes/Teil1, Teil2.md": RECIPE("Teil1, Teil2"),
  });
  const plugin = {
    app: {
      vault: { ...v.vault, getMarkdownFiles: () => [...v.files.values()] },
      metadataCache: {
        getFirstLinkpathDest: (target: string) => v.files.get(`Recipes/${target}.md`) ?? null,
      },
    },
    settings: { ...DEFAULTS },
    resolvedFolder: () => "Recipes",
    noteLang: () => "de" as const,
    noteFormat: () => ({ fields: {} }),
    stores: { path: () => "Läden.md" },
    save: vi.fn(async () => {}),
  };
  const notes = new ListNotes(plugin as never);
  const add = vi.spyOn(notes, "addToShoppingList").mockResolvedValue(undefined);
  return { notes, add };
}

describe("plan to shopping list", () => {
  it("passes the recipes it was given, so old lines of other recipes are checked against all titles", async () => {
    const { notes, add } = setup();
    const known = [{ path: "Recipes/Teil1, Teil2.md", title: "Teil1, Teil2", ingredients: [] }];
    await notes.planToShoppingList("2099-01-01", known);
    expect(add).toHaveBeenCalledTimes(1);
    expect(add.mock.calls[0][1]).toBe(known);
  });

  it("reads the recipe folder when it was given none (the command)", async () => {
    const { notes, add } = setup();
    await notes.planToShoppingList("2099-01-01");
    const titles = (add.mock.calls[0][1] ?? []).map((r) => r.title);
    expect(titles).toContain("Teil1, Teil2");
  });
});
