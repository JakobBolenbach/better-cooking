import { beforeEach, describe, expect, it, vi } from "vitest";

const notices: string[] = [];
vi.mock("obsidian", () => {
  class TFile {
    stat = { mtime: 1 };
    basename: string;
    name: string;
    extension: string;
    constructor(public path: string) {
      this.name = path.split("/").pop()!;
      this.basename = this.name.replace(/\.[^.]+$/, "");
      this.extension = this.name.split(".").pop()!;
    }
  }
  class Notice {
    constructor(text: string) {
      notices.push(text);
    }
  }
  return { TFile, Notice };
});

import { TFile } from "obsidian";
import { RecipeDeleter } from "../src/deleteService";
import { setLanguage } from "../src/i18n";
import { DEFAULT_FORMAT } from "../src/noteFormat";
import { applyPlanEdit, type PlanEdit } from "../src/planEdit";
import { todayIso } from "../src/parse";

const today = todayIso();
const later = "2999-01-02";
const earlier = "2000-01-02";

interface Setup {
  frontmatter?: Record<string, Record<string, unknown>>;
  resolved?: Record<string, Record<string, number>>;
  failing?: string[];
  plan?: string;
  /** Obsidian has not read the links yet. */
  indexing?: boolean;
  canvas?: string;
  /** Where the recipes are (default `Rezepte`); the stored setting stays the stale legacy value with `folderAuto` true. */
  root?: string;
  jobs?: { id: string; improve?: true; dropped?: true; review?: { proposal: string; target: string } }[];
}

const FILES = [
  "Rezepte/Brot.md",
  "Rezepte/Bread.md",
  "Rezepte/Kuchen.md",
  "Rezepte/Vorversionen/Brot (Vorversion 2026-01-02).md",
  "Rezepte/Vorversionen/Kuchen (Vorversion 2026-01-02).md",
  "Rezepte/Bilder/Brot Titelbild.jpg",
  "Rezepte/Bilder/Brot Ablauf.svg",
  "Rezepte/Verbesserungen/rz-m-0001.md",
  "Rezepte/Bilder/rz-m-0001 Titelbild.webp",
  "Rezepte/Bilder/Geteilt.jpg",
  "Fotos/privat.jpg",
  "Wochenplan.md",
  "Board.canvas",
];

function fake(o: Setup = {}) {
  const root = o.root ?? "Rezepte";
  const at = (p: string) => p.replace(/^Rezepte\//, `${root}/`);
  const tfiles = new Map(FILES.map((p) => [at(p), new (TFile as unknown as new (p: string) => TFile)(at(p))]));
  const trashed: string[] = [];
  let plan = o.plan ?? "";
  const edits: PlanEdit[] = [];
  const reads = { count: 0 };
  const plugin = {
    settings: { folder: "Recipes", folderAuto: true, jobs: o.jobs ?? [] },
    resolvedFolder: () => root,
    save: async (x: { jobs: NonNullable<Setup["jobs"]> }) => void (plugin.settings.jobs = x.jobs),
    noteFormat: () => DEFAULT_FORMAT,
    lists: {
      isListNote: (p: string) => p === "Wochenplan.md",
      mealPlanPath: () => "Wochenplan.md",
      readPlanText: async () => plan,
      editMealPlan: async (e: PlanEdit) => {
        edits.push(e);
        plan = applyPlanEdit(plan, e, "Wochenplan", "de");
        return { text: plan, changed: true };
      },
    },
    app: {
      workspace: { layoutReady: true },
      vault: {
        getAbstractFileByPath: (p: string) => tfiles.get(p) ?? null,
        getMarkdownFiles: () => [...tfiles.values()].filter((f) => f.path.endsWith(".md")),
        getFiles: () => [...tfiles.values()],
        cachedRead: async () => {
          reads.count++;
          return o.canvas ?? '{"nodes":[]}';
        },
      },
      metadataCache: {
        getFileCache: (f: { path: string }) =>
          o.indexing && f.path === at("Rezepte/Kuchen.md")
            ? null
            : {
                frontmatter: o.frontmatter?.[f.path],
                headings: [{ level: 1, heading: f.path.replace(/^.*\/|\.md$/g, "") }],
              },
        resolvedLinks: o.resolved ?? {},
        getFirstLinkpathDest: (t: string) =>
          tfiles.get(`${root}/${t.replace(/^Rezepte\//, "")}.md`) ?? tfiles.get(`${root}/Bilder/${t}`) ?? null,
      },
      fileManager: {
        trashFile: async (f: { path: string }) => {
          if (o.failing?.includes(f.path)) throw new Error("locked");
          trashed.push(f.path);
          tfiles.delete(f.path);
        },
      },
    },
  };
  return {
    deleter: new RecipeDeleter(plugin as never),
    jobs: () => plugin.settings.jobs,
    trashed,
    plan: () => plan,
    edits,
    reads,
  };
}

const setup: Setup = {
  frontmatter: {
    "Rezepte/Bread.md": { uebersetzung_von: [["Brot"]], sprache: "English" },
    "Rezepte/Kuchen.md": { uebersetzung_von: "Brot" },
    "Rezepte/Vorversionen/Brot (Vorversion 2026-01-02).md": { vorversion: "[[Brot]]" },
  },
  resolved: {
    "Rezepte/Brot.md": {
      "Rezepte/Bilder/Brot Titelbild.jpg": 2,
      "Rezepte/Bilder/Brot Ablauf.svg": 1,
      "Rezepte/Bilder/Geteilt.jpg": 1,
      "Fotos/privat.jpg": 1,
    },
    "Rezepte/Bread.md": { "Rezepte/Bilder/Brot Titelbild.jpg": 1 },
    "Rezepte/Kuchen.md": { "Rezepte/Bilder/Geteilt.jpg": 1 },
    "Rezepte/Vorversionen/Brot (Vorversion 2026-01-02).md": { "Rezepte/Bilder/Brot Titelbild.jpg": 1 },
  },
  plan: `# Wochenplan\n\n## ${earlier}\n- [[Brot]]\n\n## ${today}\n- [[Brot]] · 4\n\n## ${later}\n- [[Kuchen]]\n- [[Bread]]\n`,
};

/** What the dialog does: reads the preview, then deletes what it showed. */
async function ask(f: ReturnType<typeof fake>, translations: boolean, title?: string) {
  const p = await f.deleter.preview("Rezepte/Brot.md", translations);
  if (!p.ok) throw new Error(p.message);
  return f.deleter.run("Rezepte/Brot.md", { translations, title, shown: p.shown });
}

beforeEach(() => {
  setLanguage("de");
  notices.length = 0;
});

describe("RecipeDeleter.preview", () => {
  it("lists what goes: images no kept note uses, backups, plan entries from today on", async () => {
    const f = fake(setup);
    const p = await f.deleter.preview("Rezepte/Brot.md", false);
    expect(p).toMatchObject({
      ok: true,
      title: "Brot",
      images: ["Brot Ablauf.svg"],
      backups: 1,
      translations: [{ path: "Rezepte/Bread.md", title: "Bread", language: "English" }],
      plan: [{ date: today, titles: ["Brot"] }],
    });
    expect(f.trashed).toEqual([]);
  });

  it("takes the shared cover and the plan entries of the translations along when they go", async () => {
    const p = await fake(setup).deleter.preview("Rezepte/Brot.md", true);
    expect(p).toMatchObject({
      images: ["Brot Ablauf.svg", "Brot Titelbild.jpg"],
      plan: [
        { date: today, titles: ["Brot"] },
        { date: later, titles: ["Bread"] },
      ],
    });
  });

  it("refuses what is no recipe note of the folder", async () => {
    const f = fake(setup);
    expect(await f.deleter.preview("Wochenplan.md")).toMatchObject({ ok: false });
    expect(await f.deleter.preview("Rezepte/Vorversionen/Brot (Vorversion 2026-01-02).md")).toMatchObject({
      ok: false,
    });
    expect(await f.deleter.preview("Rezepte/Fehlt.md")).toMatchObject({ ok: false });
  });
});

describe("RecipeDeleter with the layout's folder (ADR 0015 point 2)", () => {
  it("deletes in a new install: the stored folder is the legacy value, the recipes are in Better Cooking/Recipes", async () => {
    const f = fake({ root: "Better Cooking/Recipes" });
    const p = await f.deleter.preview("Better Cooking/Recipes/Brot.md", false);
    expect(p).toMatchObject({ ok: true, title: "Brot", backups: 1 });
    expect(await f.deleter.preview("Recipes/Brot.md", false)).toMatchObject({ ok: false });
  });
});

describe("RecipeDeleter.run", () => {
  it("trashes the note first, then translations, backups and images, then edits the plan", async () => {
    const f = fake(setup);
    expect(await ask(f, true)).toMatchObject({ ok: true, deleted: f.trashed });
    expect(f.trashed).toEqual([
      "Rezepte/Brot.md",
      "Rezepte/Bread.md",
      "Rezepte/Vorversionen/Brot (Vorversion 2026-01-02).md",
      "Rezepte/Bilder/Brot Ablauf.svg",
      "Rezepte/Bilder/Brot Titelbild.jpg",
    ]);
    expect(f.trashed).not.toContain("Rezepte/Bilder/Geteilt.jpg");
    expect(f.trashed).not.toContain("Fotos/privat.jpg");
    expect(f.plan()).toBe(`# Wochenplan\n\n## ${earlier}\n- [[Brot]]\n\n## ${later}\n- [[Kuchen]]\n`);
    expect(notices).toEqual(["Gelöscht: Brot (+ 4 Dateien)"]);
  });

  it("marks the open improvement job of the deleted note as dropped, and no other job (ADR 0007)", async () => {
    const jobs = [
      { id: "rz-m-0001", improve: true as const },
      { id: "rz-m-0002", improve: true as const },
      { id: "rz-m-0003" },
    ];
    const f = fake({
      ...setup,
      jobs,
      frontmatter: { ...setup.frontmatter, "Rezepte/Brot.md": { auftrag: "rz-m-0001" } },
    });
    await ask(f, false);
    expect(f.jobs()).toEqual([{ id: "rz-m-0001", improve: true, dropped: true }, jobs[1], jobs[2]]);
  });

  it("takes a job with a review along: the job goes, the waiting proposal is deleted with its images", async () => {
    const review = { proposal: "Rezepte/Verbesserungen/rz-m-0001.md", target: "Rezepte/Brot.md" };
    const f = fake({
      ...setup,
      jobs: [{ id: "rz-m-0001", improve: true, review }],
      frontmatter: { ...setup.frontmatter, "Rezepte/Brot.md": { auftrag: "rz-m-0001" } },
    });
    await ask(f, false);
    expect(f.jobs()).toEqual([]);
    expect(f.trashed).toEqual(
      expect.arrayContaining([review.proposal, "Rezepte/Bilder/rz-m-0001 Titelbild.webp", "Rezepte/Brot.md"]),
    );
  });

  it("takes a review found by the path along when the note lost its job ID, so a new note under the path inherits nothing (#146)", async () => {
    const review = { proposal: "Rezepte/Verbesserungen/rz-m-0001.md", target: "Rezepte/Brot.md" };
    const f = fake({ ...setup, jobs: [{ id: "rz-m-0001", improve: true, review }] });
    await ask(f, false);
    expect(f.jobs()).toEqual([]);
    expect(f.trashed).toEqual(
      expect.arrayContaining([review.proposal, "Rezepte/Bilder/rz-m-0001 Titelbild.webp", "Rezepte/Brot.md"]),
    );
  });

  it("leaves the jobs alone when the note itself cannot be trashed", async () => {
    const jobs = [{ id: "rz-m-0001", improve: true as const }];
    const f = fake({
      ...setup,
      jobs,
      failing: ["Rezepte/Brot.md"],
      frontmatter: { "Rezepte/Brot.md": { auftrag: "rz-m-0001" } },
    });
    await ask(f, false);
    expect(f.jobs()).toEqual(jobs);
  });

  it("keeps the translations when the user unchecks them", async () => {
    const f = fake(setup);
    await ask(f, false, "Brot");
    expect(f.trashed).not.toContain("Rezepte/Bread.md");
    expect(f.trashed).not.toContain("Rezepte/Bilder/Brot Titelbild.jpg");
    expect(f.plan()).toContain("[[Bread]]");
  });

  it("stops without any change when the note itself cannot be trashed", async () => {
    const f = fake({ ...setup, failing: ["Rezepte/Brot.md"] });
    const r = await ask(f, true);
    expect(r.ok).toBe(false);
    expect(f.trashed).toEqual([]);
    expect(f.edits).toEqual([]);
    expect(notices).toEqual(["„Brot“ konnte nicht gelöscht werden, nichts wurde verändert: locked"]);
  });

  it("deletes only what the dialog showed", async () => {
    const f = fake(setup);
    const p = await f.deleter.preview("Rezepte/Brot.md", false);
    if (!p.ok) throw new Error("no preview");
    const shown = {
      files: p.shown.files.filter((x) => !x.endsWith(".svg")),
      targets: [],
    };
    await f.deleter.run("Rezepte/Brot.md", { translations: false, shown });
    expect(f.trashed).toEqual(["Rezepte/Brot.md", "Rezepte/Vorversionen/Brot (Vorversion 2026-01-02).md"]);
    expect(f.edits).toEqual([]);
    expect(f.plan()).toContain(`## ${today}`);
  });

  it("takes no image while Obsidian has not read all notes, and says so", async () => {
    const f = fake({ ...setup, indexing: true });
    const p = await f.deleter.preview("Rezepte/Brot.md", false);
    expect(p).toMatchObject({ ok: true, images: [], imagesKept: true, incomplete: true });
    await ask(f, false);
    expect(f.trashed.some((x) => x.includes("Bilder"))).toBe(false);
  });

  it("keeps an image a canvas shows, and all images when a canvas cannot be read", async () => {
    const shows = fake({ ...setup, canvas: JSON.stringify({ nodes: [{ file: "Rezepte/Bilder/Brot Ablauf.svg" }] }) });
    expect(await shows.deleter.preview("Rezepte/Brot.md", false)).toMatchObject({ images: [], imagesKept: false });
    const broken = fake({ ...setup, canvas: "{ kaputt" });
    expect(await broken.deleter.preview("Rezepte/Brot.md", false)).toMatchObject({ images: [], imagesKept: true });
  });

  it("keeps an image a text node of a canvas embeds, resolved from the canvas, and reads a canvas once per change", async () => {
    const f = fake({ ...setup, canvas: JSON.stringify({ nodes: [{ type: "text", text: "![[Brot Ablauf.svg]]" }] }) });
    const p = await f.deleter.preview("Rezepte/Brot.md", false);
    expect(p).toMatchObject({ images: [], imagesKept: false });
    await f.deleter.preview("Rezepte/Brot.md", true);
    expect(f.reads.count).toBe(1);
  });

  it("takes only translations that link to the recipe, not plain text", async () => {
    const p = await fake(setup).deleter.preview("Rezepte/Brot.md", true);
    expect(p).toMatchObject({ translations: [{ path: "Rezepte/Bread.md" }] });
  });

  it("goes on after a later failure and names what is left", async () => {
    const f = fake({ ...setup, failing: ["Rezepte/Bilder/Brot Ablauf.svg"] });
    expect(await ask(f, false)).toMatchObject({ ok: true });
    expect(f.trashed).toContain("Rezepte/Vorversionen/Brot (Vorversion 2026-01-02).md");
    expect(f.edits).toHaveLength(1);
    expect(notices).toEqual(["„Brot“ ist gelöscht. Nicht erledigt: Rezepte/Bilder/Brot Ablauf.svg"]);
  });

  it("works from the links it saw before the files went (they no longer resolve afterwards)", async () => {
    const f = fake(setup);
    await ask(f, false);
    expect(f.plan()).not.toContain(`## ${today}`);
    expect(f.plan()).toContain(`## ${earlier}\n- [[Brot]]`);
  });
});
