// Open import jobs and the layout (ADR 0015 point 2): the folder the notes of a job are looked for in is the resolved one, a job stays open while its
// note is not found after the layout changed, and is closed again once the notes are found. Self-written notes.
import { describe, expect, it, vi } from "vitest";

const notices: string[] = [];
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
    constructor(message?: string) {
      notices.push(message ?? "");
    }
  }
  return { TFile, Notice, normalizePath: (p: string) => p };
});

import { failureCandidates } from "../src/failureService";
import { isRecipeFile } from "../src/folder";
import { reconcileJobs } from "../src/jobReconcile";
import { layoutSetup } from "./layoutHarness";

const JOB = {
  id: "rz-m1-0001",
  input: "https://example.org/r",
  kind: "webseite",
  since: Date.now(),
  processor: "claude",
  key: "example.org/r",
};

/** A vault of a new install (the tree) in which a processor note and a first old note arrive: the layout flips to the old one. */
function flipped() {
  const r = layoutSetup([], { newInstall: true, lang: "de" });
  expect(r.plugin.resolvedFolder()).toBe("Better Cooking/Recipes");
  const frontmatter: Record<string, Record<string, unknown>> = {};
  const meta = r.plugin.app.metadataCache as { getFileCache: (f: { path: string }) => unknown };
  meta.getFileCache = (f) => ({ frontmatter: frontmatter[f.path] });
  const save = vi.fn(async (c: { jobs?: unknown[] }) => void Object.assign(r.plugin.settings, c));
  const p = Object.assign(r.plugin, {
    save,
    lists: r.lists,
    improve: { proposals: () => [], afterReconcile: async () => undefined },
    app: Object.assign(r.plugin.app, { loadLocalStorage: () => null, saveLocalStorage: () => undefined }),
  });
  p.settings.jobs = [JOB] as never;
  Object.assign(r.plugin.app.vault, {
    getMarkdownFiles: () => [...r.files.values()].filter((x) => x.path.endsWith(".md")),
  });
  const note = async (path: string, fm: Record<string, unknown>) => {
    for (let i = path.indexOf("/"); i > 0; i = path.indexOf("/", i + 1)) r.folders.add(path.slice(0, i));
    await r.vault.create(path, "");
    frontmatter[path] = fm;
    r.lists.vaultEvent("other", path);
  };
  /** What the view reads: the notes of the resolved folder, as `reconcileJobs` gets them. */
  const recipes = () =>
    [...r.files.keys()]
      .filter((f) => isRecipeFile(f, p.resolvedFolder()))
      .map((path) => ({
        path,
        job: frontmatter[path]?.auftrag,
        source: undefined,
        modified: Date.now(),
        importState: "fertig",
      }));
  return { r, p, note, recipes };
}

describe("an open job after the layout flips", () => {
  it("stays open while its note is not found, and is closed again when the notes are found", async () => {
    const f = flipped();
    // The first old note makes the layout old: the folder is the top-level one now, nothing of the job is in it.
    await f.note("Recipes/Alt.md", {});
    expect(f.p.resolvedFolder()).toBe("Recipes");
    await reconcileJobs(f.p as never, f.recipes() as never);
    expect(f.p.settings.jobs).toHaveLength(1);
    expect(f.p.save).not.toHaveBeenCalled();
    // The processor's note arrives where the folder is now: the job is found by its ID and closed.
    await f.note("Recipes/Neu.md", { auftrag: JOB.id, import: "fertig" });
    await reconcileJobs(f.p as never, f.recipes().filter((x) => x.path === "Recipes/Neu.md") as never);
    expect(f.p.settings.jobs).toEqual([]);
    expect(notices).toHaveLength(1);
  });

  it("looks for the failure notes of a job in the resolved folder, before and after the flip", async () => {
    const f = flipped();
    await f.note("Better Cooking/Recipes/Fehler.md", { auftrag: JOB.id, import: "fehler" });
    expect(failureCandidates(f.p as never)).toEqual([{ path: "Better Cooking/Recipes/Fehler.md", job: JOB.id }]);
    await f.note("Recipes/Alt.md", {});
    expect(f.p.resolvedFolder()).toBe("Recipes");
    // The note of the tree is outside the folder in use now; a failure note at the top is found.
    expect(failureCandidates(f.p as never)).toEqual([]);
    await f.note("Recipes/Fehler2.md", { auftrag: "rz-m1-0002", import: "fehler" });
    expect(failureCandidates(f.p as never)).toEqual([{ path: "Recipes/Fehler2.md", job: "rz-m1-0002" }]);
  });
});
