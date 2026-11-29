import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => {
  class TFile {
    name: string;
    constructor(public path: string) {
      this.name = path.split("/").pop()!;
    }
  }
  return {
    TFile,
    normalizePath: (p: string) => p,
    requestUrl: async () => ({
      status: 200,
      headers: { "content-type": "image/jpeg" },
      arrayBuffer: new Uint8Array([1, 2, 3]).buffer,
    }),
  };
});

import { saveRecipe } from "../src/localImport";
import { ensureFolder, findFile, findFolder, pathTaken } from "../src/vaultNames";
import { fakeVault } from "./vaultFake";
import type { SchemaRecipe } from "../src/schemaorg";

const recipe: SchemaRecipe = {
  title: "Banana bread",
  ingredients: ["3 bananas"],
  steps: [{ text: "Bake." }],
  images: [],
};

function fakeApp(
  existing: string[],
  o: { failNote?: boolean; trashFails?: boolean; race?: string[]; secondFails?: boolean; caseSensitive?: boolean } = {},
) {
  const { vault, files, created } = fakeVault(existing, o);
  const trashed: string[] = [];
  const fileManager = {
    trashFile: async (f: { path: string }) => {
      if (o.trashFails) throw new Error("trash failed");
      trashed.push(f.path);
      files.delete(f.path);
    },
  };
  return { app: { vault, fileManager } as never, files, trashed, created };
}

const opts = { source: "https://example.org/r", coverUrl: "https://example.org/x.jpg" };

describe("free file names on case-insensitive file systems", () => {
  it("numbers the note and its image instead of colliding with a name that differs in case", async () => {
    const { app, files } = fakeApp(["Recipes/Banana Bread.md", "Recipes/Bilder/Banana Bread Titelbild.jpg"]);
    const saved = await saveRecipe(app, "Recipes", recipe, opts);
    expect(saved.path).toBe("Recipes/Banana bread 2.md");
    expect(files.has("Recipes/Bilder/Banana bread 2 Titelbild.jpg")).toBe(true);
  });

  it("removes the new image again when the note cannot be created", async () => {
    const { app, files, trashed } = fakeApp([], { failNote: true });
    await expect(saveRecipe(app, "Recipes", recipe, opts)).rejects.toThrow("Disk full.");
    expect(trashed).toEqual(["Recipes/Bilder/Banana bread Titelbild.jpg"]);
    expect([...files.keys()]).toEqual([]);
  });

  it("pathTaken ignores case and Unicode form, also at the top of the vault", () => {
    const { app } = fakeApp(["K\u00e4se.md", "Recipes/Straße.md"]);
    const v = (app as unknown as { vault: Parameters<typeof pathTaken>[0] }).vault;
    expect(pathTaken(v, "K\u00c4SE.md")).toBe(true);
    expect(pathTaken(v, "Ka\u0308se.md")).toBe(true);
    expect(pathTaken(v, "Recipes/strasse.md")).toBe(false);
    expect(pathTaken(v, "Recipes/STRAßE.md")).toBe(true);
    expect(pathTaken(v, "Recipes/Brot.md")).toBe(false);
  });

  it("writes into a folder that exists in another spelling instead of creating a second one", async () => {
    const { app, files, created } = fakeApp(["Recipes/bilder/Old.jpg"]);
    const saved = await saveRecipe(app, "Recipes", recipe, opts);
    expect(created).toEqual([]);
    expect(saved.path).toBe("Recipes/Banana bread.md");
    expect(files.has("Recipes/bilder/Banana bread Titelbild.jpg")).toBe(true);
  });

  it("keeps a given image when the note cannot be created", async () => {
    const { app, trashed } = fakeApp([], { failNote: true });
    await expect(saveRecipe(app, "Recipes", recipe, { source: "x", image: "Mine.jpg" })).rejects.toThrow("Disk full.");
    expect(trashed).toEqual([]);
  });

  it("lets the original error through when the trash fails too", async () => {
    const { app } = fakeApp([], { failNote: true, trashFails: true });
    await expect(saveRecipe(app, "Recipes", recipe, opts)).rejects.toThrow("Disk full.");
  });

  it("takes the next number when the name was taken between the check and create", async () => {
    const { app, files } = fakeApp([], { race: ["Recipes/BANANA BREAD.md"] });
    const saved = await saveRecipe(app, "Recipes", recipe, { source: "x" });
    expect(saved.path).toBe("Recipes/Banana bread 2.md");
    expect(files.size).toBe(2);
  });

  it("fails when the retry fails too", async () => {
    const { app } = fakeApp([], { race: ["Recipes/BANANA BREAD.md"], secondFails: true });
    await expect(saveRecipe(app, "Recipes", recipe, { source: "x" })).rejects.toThrow("File already exists.");
  });

  it("does not write into a recipe folder in another spelling (the overview reads the setting exactly)", async () => {
    const { app, files } = fakeApp(["recipes/Old.md"]);
    await expect(saveRecipe(app, "Recipes", recipe, opts)).rejects.toThrow("Folder already exists.");
    expect([...files.keys()]).toEqual(["recipes/Old.md"]);
  });

  it("finds a subfolder below the exact recipe folder, creating nothing", () => {
    const { app } = fakeApp(["Recipes/bilder/Old.jpg"]);
    const v = (app as unknown as { vault: Parameters<typeof findFolder>[0] }).vault;
    expect(findFolder(v, "Recipes/Bilder", "Recipes")).toBe("Recipes/bilder");
    expect(findFolder(v, "recipes/Bilder", "Recipes")).toBeNull();
  });

  it("prefers the exact name when two spellings exist", () => {
    const { app } = fakeApp(["Recipes/Bilder/A.jpg", "Recipes/bilder/B.jpg"]);
    const v = (app as unknown as { vault: Parameters<typeof findFolder>[0] }).vault;
    expect(findFolder(v, "Recipes/bilder")).toBe("Recipes/bilder");
    expect(findFolder(v, "recipes/BILDER", "")).toBe("Recipes/Bilder");
  });

  it("uses the folder that appeared while it was being created", async () => {
    const { app } = fakeApp([]);
    const vault = (
      app as unknown as { vault: Parameters<typeof ensureFolder>[0] & { createFolder: (p: string) => Promise<void> } }
    ).vault;
    const original = vault.createFolder;
    vault.createFolder = async (p) => {
      await original(p);
      throw new Error("Folder already exists.");
    };
    expect(await ensureFolder(vault, "Recipes/Bilder")).toBe("Recipes/Bilder");
  });

  it("takes the exact folder over another spelling, and the first by name among the others", () => {
    const exact = fakeApp(["Recipes/Bilder/A.jpg", "Recipes/bilder/B.jpg", "Recipes/BILDER/C.jpg"]);
    const v = (a: typeof exact) => (a.app as unknown as { vault: Parameters<typeof findFolder>[0] }).vault;
    expect(findFolder(v(exact), "Recipes/Bilder")).toBe("Recipes/Bilder");
    expect(findFolder(v(exact), "Recipes/bilder")).toBe("Recipes/bilder");
    const tie = fakeApp(["Recipes/bilder/B.jpg", "Recipes/BILDER/C.jpg"]);
    expect(findFolder(v(tie), "Recipes/Bilder")).toBe("Recipes/BILDER");
  });

  it("findFile takes the exact file, a file in another spelling, and nothing for a folder", () => {
    const { app } = fakeApp(["recipes/Brot.md", "recipes/Bilder/A.jpg"]);
    const v = (app as unknown as { vault: Parameters<typeof findFile>[0] }).vault;
    expect(findFile(v, "recipes/Brot.md")?.path).toBe("recipes/Brot.md");
    expect(findFile(v, "Recipes/BROT.md")?.path).toBe("recipes/Brot.md");
    expect(findFile(v, "recipes/bilder")).toBeNull();
  });

  it("findFile takes the exact file over another spelling, and the first by name among the others", () => {
    const v = (a: ReturnType<typeof fakeApp>) => (a.app as unknown as { vault: Parameters<typeof findFile>[0] }).vault;
    const both = fakeApp(["Recipes/Brot.md", "Recipes/BROT.md", "Recipes/brot.md"], { caseSensitive: true });
    expect(findFile(v(both), "Recipes/brot.md")?.path).toBe("Recipes/brot.md");
    expect(findFile(v(both), "Recipes/Brot.md")?.path).toBe("Recipes/Brot.md");
    expect(findFile(v(both), "Recipes/bROT.md")?.path).toBe("Recipes/BROT.md");
  });
});
