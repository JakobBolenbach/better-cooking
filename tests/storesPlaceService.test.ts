// Place, radius and stops through the Stores note service (#322): front matter by processFrontMatter (only the place keys), the stops the planner
// sees, and the toggle of Use through the edit path.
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
import { StoresNotes } from "../src/storesService";
import { fakeVault } from "./vaultFake";

const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";

function service(
  existing: Record<string, string>,
  fm: Record<string, Record<string, unknown>> = {},
  lang: "de" | "en" = "en",
) {
  const v = fakeVault(existing);
  const front = new Map(Object.entries(fm));
  const touched: string[][] = [];
  const plugin = {
    app: {
      vault: v.vault,
      metadataCache: {
        getFileCache: (f: { path: string }) => (front.has(f.path) ? { frontmatter: front.get(f.path) } : null),
      },
      fileManager: {
        processFrontMatter: async (f: { path: string }, change: (fm: Record<string, unknown>) => void) => {
          const now = front.get(f.path) ?? {};
          const before = structuredClone(now);
          change(now);
          front.set(f.path, now);
          // like Obsidian, the text carries the front matter afterwards (flat keys, lists as block lists)
          const body = (v.texts.get(f.path) ?? "").replace(/^---\n[\s\S]*?\n---\n/, "");
          const yaml = Object.entries(now).map(([k, x]) =>
            Array.isArray(x)
              ? `${k}:\n${x.map((i) => `  - ${JSON.stringify(i)}`).join("\n")}`
              : `${k}: ${JSON.stringify(x)}`,
          );
          if (JSON.stringify(now["stops-search"]) !== JSON.stringify(before["stops-search"]))
            v.texts.set(f.path, yaml.length ? `---\n${yaml.join("\n")}\n---\n${body}` : body);
          touched.push(Object.keys(now).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(before[k])));
        },
      },
    },
    settings: { ...DEFAULTS, storesNote: "", shoppingList: "" },
    noteLang: () => lang,
    noteFormat: () => ({ fields: { type: "typ" } }),
    save: vi.fn(async () => {}),
  };
  const lists = new ListNotes(plugin as never);
  const s = new StoresNotes({ app: plugin.app as never, noteLang: plugin.noteLang, lists, pin: () => {} });
  return { ...v, s, front, touched };
}

describe("place and radius", () => {
  it("are the defaults without a note", async () => {
    expect(await service({}).s.place()).toEqual({ radius: 15, invalid: [] });
  });
  it("are read from the front matter of the note", async () => {
    const r = service(
      { "Stores.md": "# Stores\n" },
      { "Stores.md": { place: "10115 Berlin", "place-coordinates": [52.52, 13.41], radius: 10 } },
    );
    expect(await r.s.place()).toEqual({
      text: "10115 Berlin",
      coords: { lat: 52.52, lng: 13.41 },
      radius: 10,
      invalid: [],
    });
  });
  it("are written through processFrontMatter, only the keys of the fields given, and the body stays", async () => {
    const r = service(
      { "Stores.md": "# Stores\n\n## Lidl\n" },
      { "Stores.md": { title: "Mine", tags: ["a"], place: "alt" } },
    );
    const res = await r.s.setPlace({ coords: { lat: 52.5234, lng: 13.4098 }, radius: 20 });
    expect(res).toEqual({ written: true, pruned: 0 });
    expect(r.front.get("Stores.md")).toEqual({
      title: "Mine",
      tags: ["a"],
      place: "alt",
      "place-coordinates": [52.52, 13.41],
      radius: 20,
    });
    expect(r.touched[0].sort()).toEqual(["place-coordinates", "radius"]);
    expect(r.texts.get("Stores.md")).toBe("# Stores\n\n## Lidl\n");
  });
  it("use the German keys in a German note", async () => {
    const r = service({ "Läden.md": "# Läden\n" }, {}, "de");
    await r.s.setPlace({ text: "Köln", radius: 5 });
    expect(r.front.get("Läden.md")).toEqual({ ort: "Köln", umkreis: 5 });
  });
  it("create the note with its title when there is none, and write nothing for a value that is not allowed", async () => {
    const r = service({});
    expect(await r.s.setPlace({ radius: 99999 })).toEqual({ written: false, invalid: "radius" });
    expect(r.files.size).toBe(0);
    expect(await r.s.setPlace({ radius: 10 })).toEqual({ written: true, pruned: 0 });
    expect(r.texts.get("Stores.md")).toBe("# Stores\n");
    expect(r.front.get("Stores.md")).toEqual({ radius: 10 });
  });
  it("read the metadata cache (real YAML) first, and the note text when the cache has no entry", async () => {
    const text = '---\nort: "10115 Berlin"\nort-koordinaten:\n  - 52.52\n  - 13.41\numkreis: 10\n---\n# Stores\n';
    const cached = service({ "Stores.md": text }, { "Stores.md": { place: "From cache", radius: 5 } });
    expect(await cached.s.place()).toEqual({ text: "From cache", radius: 5, invalid: [] });
    const fresh = service({ "Stores.md": text });
    expect(await fresh.s.place()).toEqual({
      text: "10115 Berlin",
      coords: { lat: 52.52, lng: 13.41 },
      radius: 10,
      invalid: [],
    });
  });
  it("take no place from the text when the cache has an entry without front matter (YAML Obsidian rejects)", async () => {
    const r = service({ "Stores.md": "---\nort: Halle: Saale\n---\n# Stores\n" }, { "Stores.md": undefined as never });
    expect(await r.s.place()).toEqual({ radius: 15, invalid: [] });
  });
  it("report a value in the note that cannot be used", async () => {
    const r = service(
      { "Stores.md": "# Stores\n" },
      { "Stores.md": { radius: 99999, "place-coordinates": [48.85, 2.35] } },
    );
    expect(await r.s.place()).toEqual({ radius: 15, invalid: ["coordinates", "radius"] });
  });
});

describe("a search merge", () => {
  const found = (id: string, lat = 52.53) => ({
    chain: "Penny",
    name: `Penny ${id}`,
    address: "Weg",
    lat,
    lng: 13.41,
    id,
  });
  const base = { home: { lat: 52.52, lng: 13.405 }, radius: 15, searched: ["Penny"] };
  it("writes the table, records only the ids it added in stops-search, and keeps the other front matter", async () => {
    const r = service(
      { "Stores.md": `---\ntitle: Mine\n---\n# Stores\n\n## Branches\n\n${HEAD}| Penny | Hand | | | 3333 | auto |\n` },
      { "Stores.md": { title: "Mine" } },
    );
    const res = await r.s.mergeSearch({ ...base, found: [found("1111"), found("3333")] });
    expect(res?.result.counts).toMatchObject({ added: 1, filled: 1 });
    expect(r.front.get("Stores.md")).toEqual({ title: "Mine", "stops-search": ["penny|1111"] });
    expect(r.touched.at(-1)).toEqual(["stops-search"]);
  });
  it("removes later only the rows in the list: the hand row filled by a search survives a smaller radius", async () => {
    const r = service(
      { "Stores.md": `# Stores\n\n## Branches\n\n${HEAD}| Penny | Hand | | | 3333 | auto |\n` },
      { "Stores.md": {} },
    );
    await r.s.mergeSearch({ ...base, found: [found("1111"), found("3333", 52.6)] });
    await r.s.mergeSearch({ ...base, radius: 5, found: [] });
    const text = r.texts.get("Stores.md")!;
    expect(text).toContain("| 3333 | auto |");
    expect(text).not.toContain("| 1111 |");
    expect(r.front.get("Stores.md")).toEqual({});
  });
});

describe("rows of earlier places (#689)", () => {
  const FM =
    '---\nplace-coordinates: [52.52, 13.405]\nradius: 15\nstops-search:\n  - "penny|1111"\n  - "penny|2222"\n---\n';
  const NOTE = `${FM}# Stores\n\n## Branches\n\n${HEAD}| Penny | Penny A | | 52.53000, 13.41000 | 1111 | auto |\n| Penny | Penny B | | 53.55000, 10.00000 | 2222 | auto |\n| Penny | Penny C | | 53.55000, 10.00000 | 3333 | yes |\n`;
  const fm = { "place-coordinates": [52.52, 13.405], radius: 15, "stops-search": ["penny|1111", "penny|2222"] };
  it("a change of the place removes the leftovers and their ids in stops-search, and nothing else", async () => {
    const r = service({ "Stores.md": NOTE }, { "Stores.md": structuredClone(fm) });
    await r.s.setPlace({ radius: 15 });
    const text = r.texts.get("Stores.md")!;
    expect(text).not.toContain("| 2222 |");
    expect(text).toContain("| 1111 |");
    expect(text).toContain("| 3333 | yes |");
    expect(r.front.get("Stores.md")?.["stops-search"]).toEqual(["penny|1111"]);
  });
  it("says how many rows went, and a change of the radius alone removes only rows outside both the old and the new radius", async () => {
    // Penny B and Penny D lie far away: outside every radius below.
    const mid = "| Penny | Penny D | | 51.30000, 6.96000 | 4444 | auto |\n";
    const text = NOTE.replace(FM, FM.replace('  - "penny|2222"\n', '  - "penny|2222"\n  - "penny|4444"\n')) + mid;
    const f = { ...structuredClone(fm), "stops-search": ["penny|1111", "penny|2222", "penny|4444"] };
    const a = service({ "Stores.md": text }, { "Stores.md": structuredClone(f) });
    expect(await a.s.setPlace({ radius: 10 })).toEqual({ written: true, pruned: 2 });
    // A wider radius than before: the rows between the two stay for now.
    const b = service(
      { "Stores.md": text.replace("radius: 15", "radius: 5") },
      { "Stores.md": { ...structuredClone(f), radius: 5 } },
    );
    expect(await b.s.setPlace({ radius: 10 })).toEqual({ written: true, pruned: 2 });
    const c = service({ "Stores.md": text }, { "Stores.md": structuredClone(f) });
    expect(await c.s.setPlace({ text: "Elsewhere" })).toEqual({ written: true, pruned: 2 });
  });
  it("a smaller radius leaves the rows between the new and the old radius for later", async () => {
    const mid = "| Penny | Penny M | | 52.60000, 13.40500 | 5555 | auto |\n";
    const text = NOTE + mid;
    const r = service(
      { "Stores.md": text },
      { "Stores.md": { ...structuredClone(fm), "stops-search": ["penny|1111", "penny|2222", "penny|5555"] } },
    );
    expect(await r.s.setPlace({ radius: 5 })).toEqual({ written: true, pruned: 1 });
    expect(r.texts.get("Stores.md")).toContain("| 5555 |");
  });
  it("a place that did not write says so and removes nothing; a removal that fails does not turn a written place into a failure", async () => {
    const r = service({ "Stores.md": NOTE }, { "Stores.md": structuredClone(fm) });
    expect(await r.s.setPlace({ radius: 99999 })).toEqual({ written: false, invalid: "radius" });
    expect(r.texts.get("Stores.md")).toBe(NOTE);
    const broken = service({ "Stores.md": NOTE }, { "Stores.md": structuredClone(fm) });
    broken.vault.read = () => Promise.reject(new Error("disk"));
    expect(await broken.s.setPlace({ radius: 15 })).toEqual({ written: true, pruned: 0 });
  });
  it("writes the note only when a row goes (no vault.process for nothing)", async () => {
    const note = NOTE.replace("53.55000, 10.00000 | 2222 | auto", "53.55000, 10.00000 | 2222 | no");
    const r = service({ "Stores.md": note }, { "Stores.md": structuredClone(fm) });
    const process = vi.spyOn(r.vault, "process");
    await r.s.setPlace({ radius: 15 });
    expect(process).not.toHaveBeenCalled();
  });
  it("reading writes nothing: place, text and stops leave the note as it is", async () => {
    const r = service({ "Stores.md": NOTE }, { "Stores.md": structuredClone(fm) });
    await r.s.place();
    await r.s.read();
    await r.s.stops();
    expect(r.texts.get("Stores.md")).toBe(NOTE);
    expect(r.touched).toEqual([]);
  });
  it("a change of the place with nothing to remove leaves the table and the list alone", async () => {
    const note = NOTE.replace("53.55000, 10.00000 | 2222 | auto", "53.55000, 10.00000 | 2222 | no");
    const r = service({ "Stores.md": note }, { "Stores.md": structuredClone(fm) });
    await r.s.setPlace({ radius: 15 });
    expect(r.texts.get("Stores.md")).toBe(note);
  });
});

describe("stops", () => {
  const NOTE = `# Stores\n\n## Aldi Nord\n- Chain: aldi-nord\n\n## Branches\n\n${HEAD}| Penny | Penny A | | 52.53000, 13.41000 | 1111 | auto |\n`;
  it("lists what the planner sees", async () => {
    const r = service({ "Stores.md": NOTE });
    expect((await r.s.stops()).stops.map((x) => x.stop.name)).toEqual(["Penny A", "Aldi Nord"]);
  });
  it("switches Use of one row, nothing else in the note changes", async () => {
    const r = service({ "Stores.md": NOTE });
    const row = (await r.s.stops()).stops[0];
    const raw = NOTE.split("\n").find((l) => l.includes("Penny A"))!;
    const res = await r.s.setStopUse({ raw, nth: 0 }, "yes");
    expect(res?.reason).toBe("written");
    expect(r.texts.get("Stores.md")).toBe(NOTE.replace("| auto |", "| yes |"));
    expect(row.stop.use).toBe("auto");
  });
  it("says why nothing was written when the row moved on", async () => {
    const r = service({ "Stores.md": NOTE });
    const res = await r.s.setStopUse({ raw: "| Penny | gone |", nth: 0 }, "no");
    expect(res?.reason).toBe("notFound");
    expect(r.texts.get("Stores.md")).toBe(NOTE);
  });
});
