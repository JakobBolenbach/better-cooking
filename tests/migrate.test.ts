import { describe, expect, it } from "vitest";
import { cleanCoverUrls, cleanListRecipes, migrateSettings, needsMigrationWrite } from "../src/migrate";
import { DEFAULTS } from "../src/settings";

describe("migrateSettings", () => {
  it("maps settings saved with German keys (0.2.1 and earlier)", () => {
    const old = {
      ordner: "Kitchen/Recipes",
      modus: "dunkel",
      beimStartOeffnen: true,
      weg: "claude",
      lokalZuerst: false,
      zusatz: "context: private",
      routine: "trig_0123456789abc",
      repo: "owner/vault",
      liste: "bewaehrt",
      auftraege: [
        {
          id: "rz-1",
          eingabe: "https://example.org/r",
          art: "webseite",
          schluessel: "example.org/r",
          seit: 5,
          weg: "github",
          sitzung: "https://example.org/s",
          fehler: "x",
        },
      ],
    };
    expect(migrateSettings(old)).toEqual({
      folder: "Kitchen/Recipes",
      mode: "dunkel",
      openOnStartup: true,
      processor: "claude",
      readWebsitesLocally: false,
      extraProperties: "context: private",
      routine: "trig_0123456789abc",
      repo: "owner/vault",
      list: "bewaehrt",
      noteFormat: "de",
      folderAuto: false,
      shopCostsReset: true,
      shopKmCostBack: true,
      jobs: [
        {
          id: "rz-1",
          input: "https://example.org/r",
          kind: "webseite",
          key: "example.org/r",
          since: 5,
          processor: "github",
          session: "https://example.org/s",
          error: "x",
        },
      ],
    });
  });

  it("leaves current settings unchanged and prefers current keys", () => {
    const current = {
      folder: "Recipes",
      processor: "auto",
      noteFormat: "en",
      jobs: [{ id: "rz-2", input: "t", kind: "text", since: 1 }],
    };
    // An existing data.json without `folderAuto` keeps its folder as an explicit path (ADR 0015).
    expect(migrateSettings(current)).toEqual({
      ...current,
      folderAuto: false,
      shopCostsReset: true,
      shopKmCostBack: true,
    });
    expect(migrateSettings({ ...current, folderAuto: true })).toEqual({
      ...current,
      folderAuto: true,
      shopCostsReset: true,
      shopKmCostBack: true,
    });
    expect(migrateSettings({ folder: "New", ordner: "Old" })).toEqual({
      folder: "New",
      noteFormat: "de",
      folderAuto: false,
      shopCostsReset: true,
      shopKmCostBack: true,
    });
  });

  it("copes with missing or broken data", () => {
    expect(migrateSettings(null)).toEqual({});
    expect(migrateSettings("x")).toEqual({});
    expect(migrateSettings({ auftraege: [null, 3, { eingabe: "a" }] })).toEqual({
      jobs: [{ input: "a" }],
      noteFormat: "de",
      folderAuto: false,
      shopCostsReset: true,
      shopKmCostBack: true,
    });
  });

  it("keeps German notes for installations from before the note format setting", () => {
    expect(migrateSettings({ folder: "Recipes" }).noteFormat).toBe("de");
    expect(migrateSettings({ noteFormat: "en" }).noteFormat).toBe("en");
  });

  it("turns stored texts of known job errors into an error key, in either language", () => {
    const jobs = [
      { id: "a", fehler: "Nach 20 Minuten kein Rezept angekommen. Warum, steht im Lauf; sonst Sync prüfen." },
      { id: "b", error: "No recipe arrived after 20 minutes. The run shows why; otherwise check the sync." },
      { id: "c", error: "Workflow failed (422)" },
      { id: "d", errorKey: "noRecipeArrived" },
    ];
    const migrated = migrateSettings({ jobs }).jobs as unknown as Record<string, unknown>[];
    expect(migrated[0]).toEqual({ id: "a", errorKey: "noRecipeArrived" });
    expect(migrated[1]).toEqual({ id: "b", errorKey: "noRecipeArrived" });
    expect(migrated[2]).toEqual({ id: "c", error: "Workflow failed (422)" });
    expect(migrated[3]).toEqual({ id: "d", errorKey: "noRecipeArrived" });
    // Migrating again changes nothing.
    expect(migrateSettings({ jobs: migrated }).jobs).toEqual(migrated);
  });
});

describe("listRecipes", () => {
  it("keeps well-formed records and drops the rest", () => {
    const part = { factor: 2, skipped: ["0-1", 3], sig: "x" };
    const s = migrateSettings({
      listRecipes: {
        "L.md": {
          "a.md": { parts: [part, { factor: -1, skipped: [], sig: "y" }, "x"], title: "T", at: 5 },
          "b.md": { parts: [] },
          "c.md": 7,
        },
        "M.md": "no",
      },
    });
    expect(s.listRecipes).toEqual({
      "L.md": { "a.md": { parts: [{ factor: 2, skipped: ["0-1"], sig: "x" }], title: "T", at: 5 } },
    });
  });
});

describe("keys that would change prototypes", () => {
  const evil = (o: string) => JSON.parse(o) as unknown;
  const plain = (x: object) => Object.getPrototypeOf(x) === Object.prototype;
  it("cleanListRecipes drops __proto__, constructor and prototype at both levels", () => {
    const rec = '{"parts":[{"factor":1,"skipped":[],"sig":"x"}],"title":"T","at":1}';
    const x = evil(
      `{"__proto__":{"a.md":${rec}},"constructor":{"a.md":${rec}},"L.md":{"__proto__":${rec},"prototype":${rec},"ok.md":${rec}}}`,
    );
    const out = cleanListRecipes(x);
    expect(Object.keys(out)).toEqual(["L.md"]);
    expect(Object.keys(out["L.md"])).toEqual(["ok.md"]);
    expect(plain(out)).toBe(true);
    expect(plain(out["L.md"])).toBe(true);
    expect(({} as Record<string, unknown>)["a.md"]).toBeUndefined();
  });
  it("cleanCoverUrls drops them too", () => {
    const out = cleanCoverUrls(
      evil('{"__proto__":"https://e.org/x","constructor":"https://e.org/y","a.md":"https://e.org/z"}'),
    );
    expect(Object.keys(out)).toEqual(["a.md"]);
  });
  it("migrateSettings does not let a key set the prototype of the settings or of a job", () => {
    const s = migrateSettings(
      evil(
        '{"__proto__":{"polluted":"yes","folder":"X"},"jobs":[{"__proto__":{"polluted":"yes"},"id":"a","eingabe":"https://e.org"}]}',
      ),
    ) as Record<string, unknown>;
    expect(plain(s)).toBe(true);
    expect(s.polluted).toBeUndefined();
    expect(s.folder).toBeUndefined();
    const job = (s.jobs as Record<string, unknown>[])[0];
    expect(plain(job)).toBe(true);
    expect(job.polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("retryOf of a job", () => {
  const job = (retryOf: unknown) => ({ id: "rz-2", input: "x", kind: "text", since: 1, processor: "claude", retryOf });
  const jobsOf = (retryOf: unknown) =>
    migrateSettings({ jobs: [job(retryOf)] }).jobs?.[0] as unknown as Record<string, unknown>;
  it("keeps the entries of the right shape", () => {
    expect(jobsOf([{ job: "rz-1", note: "a.md" }, { job: "rz-0" }]).retryOf).toEqual([
      { job: "rz-1", note: "a.md" },
      { job: "rz-0" },
    ]);
  });
  it("drops entries of the wrong shape and extra fields", () => {
    expect(
      jobsOf([{ job: 5 }, { note: "a.md" }, "x", null, { job: "", note: "b.md" }, { job: "rz-1", note: 3, extra: 1 }])
        .retryOf,
    ).toEqual([{ job: "rz-1" }]);
  });
  it("drops a field that is no list, or only damaged entries", () => {
    expect("retryOf" in jobsOf("rz-1")).toBe(false);
    expect("retryOf" in jobsOf({ job: "rz-1" })).toBe(false);
    expect("retryOf" in jobsOf([{ job: 1 }])).toBe(false);
  });
});

describe("local of a job (#156)", () => {
  const jobsOf = (local: unknown) =>
    migrateSettings({ jobs: [{ id: "rz-2", input: "x", kind: "instagram", since: 1, processor: "claude", local }] })
      .jobs?.[0] as unknown as Record<string, unknown>;
  it("keeps a known reason, with only its own fields", () => {
    expect(jobsOf({ why: "network", instant: true, extra: 1 }).local).toEqual({ why: "network", instant: true });
    expect(jobsOf({ why: "unreadable" }).local).toEqual({ why: "unreadable" });
  });
  it("drops an unknown reason and anything that is no object", () => {
    for (const bad of [{ why: "weird" }, { instant: true }, "unreadable", 5, null, []])
      expect("local" in jobsOf(bad)).toBe(false);
  });
});

describe("the note of a job (#171)", () => {
  it("is kept as a path and dropped when it is anything else", () => {
    const s = migrateSettings({
      jobs: [
        { id: "a", note: "Rezepte/A.md" },
        { id: "b", note: 5 },
        { id: "c", note: "" },
        { id: "d", note: { path: "x" } },
        { id: "e" },
      ],
    });
    expect(s.jobs?.map((j) => j.note)).toEqual(["Rezepte/A.md", undefined, undefined, undefined, undefined]);
    expect(s.jobs?.map((j) => "note" in j)).toEqual([true, false, false, false, false]);
  });
});

describe("shopReference (reference prices, ADR 0012 D9)", () => {
  const merged = (saved: unknown) => ({ ...DEFAULTS, ...migrateSettings(saved) });
  it("is on by default", () => {
    expect(DEFAULTS.shopReference).toBe(true);
  });
  it("a saved data.json without the key gets the default, a new installation too", () => {
    expect(merged({ shopMaxStores: 2 }).shopReference).toBe(true);
    expect(merged(null).shopReference).toBe(true);
  });
  it("a saved false stays false: whoever turned it off keeps it off", () => {
    expect(merged({ shopReference: false }).shopReference).toBe(false);
  });
});

describe("the recipe folder marker folderAuto (ADR 0015)", () => {
  const load = (saved: unknown) => ({ ...DEFAULTS, ...migrateSettings(saved) });

  it("a new install is automatic and stores the legacy Recipes, which an older version reads as before", () => {
    expect(DEFAULTS.folderAuto).toBe(true);
    expect(DEFAULTS.folder).toBe("Recipes");
    // The file an older version reads is the settings object as stored: `folder` is still a string it understands.
    expect(typeof (JSON.parse(JSON.stringify(DEFAULTS)) as { folder: unknown }).folder).toBe("string");
  });

  it("an existing data.json never turns automatic: the top level, Recipes and another path stay as they are, also after a save", () => {
    for (const folder of ["", "Recipes", "Rezepte", "Küche/Rezepte"]) {
      const first = load({ folder, processor: "auto" });
      expect([first.folder, first.folderAuto]).toEqual([folder, false]);
      // A save writes the whole object; reading it again changes nothing.
      const again = load(JSON.parse(JSON.stringify(first)));
      expect([again.folder, again.folderAuto]).toEqual([folder, false]);
    }
  });

  it("a data.json of the German keys, and one without a folder at all, count as an explicit folder", () => {
    expect(load({ ordner: "Rezepte" })).toMatchObject({ folder: "Rezepte", folderAuto: false });
    expect(load({ processor: "auto" })).toMatchObject({ folder: "Recipes", folderAuto: false });
  });

  it("a data.json from a new install keeps its marker, and a value that is no boolean counts as explicit", () => {
    expect(load({ folder: "Recipes", folderAuto: true }).folderAuto).toBe(true);
    expect(load({ folder: "Recipes", folderAuto: "yes" }).folderAuto).toBe(false);
  });

  it("the unfinished-move mark is a string; anything else is dropped", () => {
    expect(load({ moveUnfinished: "Preise" }).moveUnfinished).toBe("Preise");
    expect(load({ moveUnfinished: true }).moveUnfinished).toBe("");
  });
});

describe("old hidden costs (ADR 0016)", () => {
  const merged = (saved: unknown) => ({ ...DEFAULTS, ...migrateSettings(saved) });
  it("has no default cost per store or per km", () => {
    expect(DEFAULTS.shopStoreCost).toBe(0);
    expect(DEFAULTS.shopKmCost).toBe(0.3);
  });
  it("sets the saved old defaults 2 and 0.3 to 0 once and marks it done", () => {
    const m = merged({ shopStoreCost: 2, shopKmCost: 0.3 });
    expect(m).toMatchObject({ shopStoreCost: 0, shopKmCost: 0.3, shopCostsReset: true });
  });
  it("keeps every other saved value", () => {
    expect(merged({ shopStoreCost: 2.5, shopKmCost: 0.35 })).toMatchObject({ shopStoreCost: 2.5, shopKmCost: 0.35 });
    expect(merged({ shopStoreCost: 1, shopKmCost: 0.5 })).toMatchObject({ shopStoreCost: 1, shopKmCost: 0.5 });
  });
  it("resets each value on its own", () => {
    expect(merged({ shopStoreCost: 2, shopKmCost: 0.5 })).toMatchObject({ shopStoreCost: 0, shopKmCost: 0.5 });
  });
  it("does not touch a value the user sets after the reset, also 2", () => {
    expect(merged({ shopStoreCost: 2, shopKmCost: 0.3, shopCostsReset: true })).toMatchObject({
      shopStoreCost: 2,
      shopKmCost: 0.3,
    });
  });
  it("a new installation and a file without the keys stay at 0 and are marked", () => {
    expect(merged(null)).toMatchObject({ shopStoreCost: 0, shopKmCost: 0.3, shopCostsReset: true });
    expect(merged({ shopMaxStores: 2 })).toMatchObject({ shopStoreCost: 0, shopKmCost: 0.3, shopCostsReset: true });
  });
});

describe("cost per km back to 0.30 (ADR 0016, amendment of 14.12.2026)", () => {
  const merged = (saved: unknown) => ({ ...DEFAULTS, ...migrateSettings(saved) });
  it("a saved 0 from the earlier reset becomes 0.30 once and is marked", () => {
    expect(merged({ shopCostsReset: true, shopKmCost: 0 })).toMatchObject({ shopKmCost: 0.3, shopKmCostBack: true });
  });
  it("a saved old 0.3 ends at 0.30, the cost per store at 0", () => {
    expect(merged({ shopStoreCost: 2, shopKmCost: 0.3 })).toMatchObject({ shopStoreCost: 0, shopKmCost: 0.3 });
  });
  it("any other saved value stays", () => {
    expect(merged({ shopCostsReset: true, shopKmCost: 0.5 })).toMatchObject({ shopKmCost: 0.5, shopKmCostBack: true });
  });
  it("nothing saved reads 0.30", () => {
    expect(merged(null).shopKmCost).toBe(0.3);
    expect(merged({ shopCostsReset: true }).shopKmCost).toBe(0.3);
  });
  it("runs once: a 0 the user sets afterwards stays, the cost per store is untouched", () => {
    expect(merged({ shopCostsReset: true, shopKmCostBack: true, shopKmCost: 0, shopStoreCost: 0 })).toMatchObject({
      shopKmCost: 0,
      shopStoreCost: 0,
    });
  });
  it("a 0 without the flag of the first reset stays: it was chosen while 0.30 was the default", () => {
    expect(merged({ shopKmCost: 0 })).toMatchObject({ shopKmCost: 0, shopKmCostBack: true, shopCostsReset: true });
  });
  it("asks for one write at load only while the marker is not in the file", () => {
    expect(needsMigrationWrite({ shopCostsReset: true, shopKmCost: 0 })).toBe(true);
    expect(needsMigrationWrite({ shopKmCostBack: true })).toBe(false);
    expect(needsMigrationWrite(null)).toBe(false);
  });
});
