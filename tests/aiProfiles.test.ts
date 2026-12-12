// Several own AIs (ADR 0022), the data model: the check of an untrusted data.json, the names of the stored keys, the
// migration of the one AI of earlier versions, the mirror for older versions and the edit through the flat keys.
import { describe, expect, it } from "vitest";
import {
  MAIN_ID,
  MAX_PROFILES,
  NO_FLAT_AI,
  bindingKeyOf,
  cleanAiProfiles,
  defaultProfile,
  profileEdit,
  keptKeyProfile,
  mirrorOf,
  newProfile,
  duplicateProfile,
  newProfileId,
  profileOfSecret,
  profileFromFlat,
  profileIdValid,
  secretIdOf,
  type AiProfile,
  type FlatAi,
} from "../src/aiProfiles";
import { migrateSettings } from "../src/migrate";
import { DEFAULTS, type Settings } from "../src/settings";
import { applyExternal, merge3 } from "../src/settingsMerge";

const gemini: FlatAi = {
  ...NO_FLAT_AI,
  aiPreset: "gemini",
  aiProvider: "openai",
  aiEndpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
  aiModel: "gemini-flash",
  aiPictures: "on",
  aiPicturesFor: "https://generativelanguage.googleapis.com",
};

const profile = (id: string, o: Partial<AiProfile> = {}): AiProfile => ({
  ...profileFromFlat(gemini, id),
  ...o,
});

describe("ids and stored names", () => {
  it("accepts 8 characters of a-z0-9 and main, nothing else", () => {
    expect(profileIdValid("main")).toBe(true);
    expect(profileIdValid("ab12cd34")).toBe(true);
    for (const bad of ["AB12CD34", "ab12cd3", "ab12cd345", "../x", "", 5, null, "__proto__"])
      expect(profileIdValid(bad), String(bad)).toBe(false);
  });

  it("makes a new id unlike the given ones", () => {
    let n = 0;
    // The first draw repeats a taken id, the second does not.
    const draws = [0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0, 0, 0];
    const id = newProfileId(["aaaaaaaa"], () => draws[n++ % draws.length]);
    expect(id).not.toBe("aaaaaaaa");
    expect(profileIdValid(id)).toBe(true);
  });

  it("makes a new profile main while no profile has that id, else a random id", () => {
    expect(newProfile([]).id).toBe(MAIN_ID);
    expect(newProfile([profileFromFlat(gemini, "ab12cd34")]).id).toBe(MAIN_ID);
    const next = newProfile([profileFromFlat(gemini, MAIN_ID)]);
    expect(next.id).not.toBe(MAIN_ID);
    expect(profileIdValid(next.id)).toBe(true);
  });

  it("copies a profile under a new id that is never main, with the next free number in its name", () => {
    const list = [{ ...profileFromFlat(gemini, "main"), name: "Mine" }, profileFromFlat(gemini, "ab12cd34")];
    const copy = duplicateProfile(list, "ab12cd34")!;
    expect(copy).toEqual({ ...list[1], id: copy.id, name: "Google Gemini 2" });
    expect(profileIdValid(copy.id)).toBe(true);
    expect([MAIN_ID, "ab12cd34"]).not.toContain(copy.id);
    expect(duplicateProfile(list, "main")?.name).toBe("Mine 2");
    // Even when `main` was removed, its id is not handed out again.
    expect(duplicateProfile([list[1]], "ab12cd34")!.id).not.toBe(MAIN_ID);
    expect(duplicateProfile(list, "zzzzzzzz")).toBeUndefined();
  });

  it("takes the first free number, from a numbered source, and keeps the name within its limit", () => {
    const named = (id: string, name: string) => ({ ...profileFromFlat(gemini, id), name });
    const list = [named("main", "Kitchen"), named("ab12cd34", "Kitchen 2"), named("cd34ef56", "Kitchen 4")];
    expect(duplicateProfile(list, "ab12cd34")?.name).toBe("Kitchen 3");
    const long = [named("main", "x".repeat(40))];
    const name = duplicateProfile(long, "main")!.name;
    expect(name.length).toBeLessThanOrEqual(40);
    expect(name.endsWith(" 2")).toBe(true);
    // A name of its own that is not set up yet stays empty (the list numbers it).
    expect(duplicateProfile([{ ...profileFromFlat(NO_FLAT_AI, "main"), name: "" }], "main")?.name).toBe("");
  });

  it("tells the profile a secret belongs to, and none for any other secret", () => {
    expect(profileOfSecret("better-cooking-ai-key")).toBe(MAIN_ID);
    expect(profileOfSecret("better-cooking-ai-key-ab12cd34")).toBe("ab12cd34");
    // A profile that is not valid, `main` in the long form, and secrets of other features.
    for (const other of [
      "better-cooking-ai-key-AB12",
      "better-cooking-ai-key-main",
      "better-cooking-ai-key-",
      "rezepte-claude-token",
      "",
    ])
      expect(profileOfSecret(other), other).toBeUndefined();
    for (const id of [MAIN_ID, "ab12cd34"]) expect(profileOfSecret(secretIdOf(id))).toBe(id);
  });

  it("keeps the old secret and binding names for main, one per id for the others", () => {
    expect(secretIdOf(MAIN_ID)).toBe("better-cooking-ai-key");
    expect(bindingKeyOf(MAIN_ID)).toBe("better-cooking-ai-key-host");
    expect(secretIdOf("ab12cd34")).toBe("better-cooking-ai-key-ab12cd34");
    expect(bindingKeyOf("ab12cd34")).toBe("better-cooking-ai-key-host-ab12cd34");
  });
});

describe("cleanAiProfiles: data.json is untrusted", () => {
  it("keeps well-formed profiles and drops the rest", () => {
    const list = cleanAiProfiles([
      profile("main"),
      profile("ab12cd34", { name: "x".repeat(80) }),
      { ...profile("zz99zz99"), provider: "gemini" },
      { ...profile("yy88yy88"), endpoint: "https://user:pw@example.test/v1" },
      { ...profile("xx77xx77"), endpoint: "file:///etc/passwd" },
      { ...profile("../evil") },
      profile("main"),
      "text",
      null,
    ]);
    expect(list.map((p) => p.id)).toEqual(["main", "ab12cd34"]);
    expect(list[1].name).toHaveLength(40);
  });

  it("falls back for a bad picture mode and an unknown preset", () => {
    const [p] = cleanAiProfiles([{ ...profile("main"), pictures: "always", preset: "nope", model: 7 }]);
    expect(p.pictures).toBe("ask");
    expect(p.preset).toBe("");
    expect(p.model).toBe("");
  });

  it("keeps at most the limit on reading", () => {
    const many = ["a", "b", "c", "d", "e", "f", "g"].map((c) => profile(c.repeat(8)));
    expect(cleanAiProfiles(many)).toHaveLength(MAX_PROFILES);
  });

  it("reads anything that is not a list as no profiles", () => {
    expect(cleanAiProfiles({ main: profile("main") })).toEqual([]);
    expect(cleanAiProfiles(undefined)).toEqual([]);
  });

  it("finds the default, else the first", () => {
    const list = [profile("main"), profile("ab12cd34")];
    expect(defaultProfile(list, "ab12cd34")?.id).toBe("ab12cd34");
    expect(defaultProfile(list, "gone0000")?.id).toBe("main");
    expect(defaultProfile([], "main")).toBeUndefined();
  });
});

describe("migration (ADR 0022 decision 1)", () => {
  it("makes main from the flat keys while aiProfiles is absent, with the name of the preset", () => {
    const s = migrateSettings({ ...gemini });
    expect(s.aiProfiles).toEqual([
      {
        id: "main",
        name: "Google Gemini",
        preset: "gemini",
        provider: "openai",
        endpoint: gemini.aiEndpoint,
        model: "gemini-flash",
        pictures: "on",
        imageModel: "",
        picturesFor: gemini.aiPicturesFor,
      },
    ]);
    expect(s.aiDefault).toBe("main");
  });

  it("makes no profile when nothing of an AI was set up", () => {
    const s = migrateSettings({ folder: "Recipes" });
    expect("aiProfiles" in s).toBe(false);
    expect("aiDefault" in s).toBe(false);
  });

  it("keeps an empty list empty: a removed AI does not come back from the flat keys", () => {
    expect(migrateSettings({ ...gemini, aiProfiles: [] }).aiProfiles).toEqual([]);
  });

  it("does not import an edit of the flat keys once the list exists", () => {
    const s = migrateSettings({ ...gemini, aiModel: "changed-on-old-device", aiProfiles: [profile("main")] });
    expect(s.aiProfiles?.[0].model).toBe("gemini-flash");
  });

  it("names an address of the user's own by its host", () => {
    const s = migrateSettings({ aiPreset: "other", aiProvider: "openai", aiEndpoint: "http://box.local:8080/v1" });
    expect(s.aiProfiles?.[0].name).toBe("box.local:8080");
  });

  it("does not migrate a flat AI whose address is not valid", () => {
    expect(migrateSettings({ aiEndpoint: "javascript:alert(1)", aiModel: "m" }).aiProfiles).toBeUndefined();
  });

  it("points a bad default at the first profile", () => {
    const s = migrateSettings({ aiProfiles: [profile("ab12cd34"), profile("main")], aiDefault: "gone0000" });
    expect(s.aiDefault).toBe("ab12cd34");
  });

  it("keeps a key it does not know (an older version keeps aiProfiles the same way)", () => {
    const s = migrateSettings({ folder: "R", futureKey: { a: 1 } }) as Record<string, unknown>;
    expect(s.futureKey).toEqual({ a: 1 });
  });
});

describe("merge between devices", () => {
  const settings = (o: Partial<Settings>): Settings => ({ ...DEFAULTS, ...o });

  it("keeps a profile added on each device", () => {
    const base = settings({ aiProfiles: [profile("main")] });
    const here = settings({ aiProfiles: [profile("main"), profile("aaaa1111")] });
    const file = settings({ aiProfiles: [profile("main"), profile("bbbb2222")] });
    expect(merge3(base, here, file).aiProfiles?.map((p) => p.id)).toEqual(["main", "bbbb2222", "aaaa1111"]);
  });

  it("drops a profile removed on the other device", () => {
    const base = settings({ aiProfiles: [profile("main"), profile("aaaa1111")] });
    const file = settings({ aiProfiles: [profile("main")] });
    expect(merge3(base, base, file).aiProfiles?.map((p) => p.id)).toEqual(["main"]);
  });

  it("takes the profile changed only here", () => {
    const base = settings({ aiProfiles: [profile("main")] });
    const here = settings({ aiProfiles: [profile("main", { model: "mine" })] });
    expect(merge3(base, here, base).aiProfiles?.[0].model).toBe("mine");
  });

  it("keeps a profile made here when the file has no list yet", () => {
    const here = settings({ aiProfiles: [profile("main")] });
    expect(merge3(DEFAULTS, here, DEFAULTS).aiProfiles?.map((p) => p.id)).toEqual(["main"]);
  });

  it("keeps an unknown key of another version", () => {
    const file = { ...DEFAULTS, futureKey: 1 } as Settings;
    expect((merge3(DEFAULTS, DEFAULTS, file) as unknown as Record<string, unknown>).futureKey).toBe(1);
  });

  it("leaves the list absent when no side has one", () => {
    expect(merge3(DEFAULTS, DEFAULTS, DEFAULTS).aiProfiles).toBeUndefined();
  });
});

describe("mirror and edits through the flat keys", () => {
  const settings = (o: Partial<Settings>): Settings => ({ ...DEFAULTS, ...o });

  it("mirrors main, and nothing without it", () => {
    expect(mirrorOf([profile("ab12cd34", { model: "other" }), profile("main")]).aiModel).toBe("gemini-flash");
    expect(mirrorOf([profile("ab12cd34")])).toEqual(NO_FLAT_AI);
  });

  it("changes the default profile and the mirror", () => {
    const s = settings({ ...gemini, aiProfiles: [profile("main")], aiDefault: "main" });
    const out = profileEdit(s, "main", { aiModel: "gemini-pro" });
    expect(out.aiProfiles?.[0].model).toBe("gemini-pro");
    expect(out.aiModel).toBe("gemini-pro");
    expect(out.aiProfiles?.[0].name).toBe("Google Gemini");
  });

  it("lets a suggested name follow a new preset, but keeps a name the user gave", () => {
    const mistral = { aiPreset: "mistral", aiProvider: "openai" as const, aiEndpoint: "https://api.mistral.ai/v1" };
    const s = settings({ ...gemini, aiProfiles: [profile("main")], aiDefault: "main" });
    expect(profileEdit(s, "main", mistral).aiProfiles?.[0].name).toBe("Mistral");
    const named = settings({ ...gemini, aiProfiles: [profile("main", { name: "Kitchen AI" })], aiDefault: "main" });
    expect(profileEdit(named, "main", mistral).aiProfiles?.[0].name).toBe("Kitchen AI");
  });

  it("makes main when there is no profile and the change sets an AI up", () => {
    const out = profileEdit(settings({ aiProfiles: [] }), "main", {
      aiPreset: "gemini",
      aiProvider: "openai",
      aiModel: "g",
    });
    expect(out.aiProfiles?.map((p) => p.id)).toEqual(["main"]);
    expect(out.aiDefault).toBe("main");
  });
});

describe("a key of an earlier version without an AI in the settings", () => {
  it("makes main only while the list is absent and a key is there", () => {
    const s: Settings = { ...DEFAULTS };
    expect(keptKeyProfile(s, true).aiProfiles?.map((p) => p.id)).toEqual(["main"]);
    expect(keptKeyProfile(s, true).aiDefault).toBe("main");
    expect(keptKeyProfile(s, false)).toBe(s);
    const none: Settings = { ...DEFAULTS, aiProfiles: [] };
    expect(keptKeyProfile(none, true)).toBe(none);
  });
});

describe("review round 1 of #565", () => {
  const settings = (o: Partial<Settings>): Settings => ({ ...DEFAULTS, ...o });

  it("edits main, the profile the flat keys mirror, also when another profile is the default", () => {
    const s = settings({ ...gemini, aiProfiles: [profile("ab12cd34"), profile("main")], aiDefault: "ab12cd34" });
    const out = profileEdit(s, "main", { aiModel: "gemini-pro" });
    expect(out.aiProfiles?.find((p) => p.id === "main")?.model).toBe("gemini-pro");
    expect(out.aiProfiles?.find((p) => p.id === "ab12cd34")?.model).toBe("gemini-flash");
    expect(out.aiModel).toBe("gemini-pro");
    expect(out.aiDefault).toBe("ab12cd34");
  });

  it("makes no profile of a kept key whose flat address is not valid", () => {
    const s: Settings = { ...DEFAULTS, aiEndpoint: "javascript:alert(1)", aiModel: "m" };
    expect(keptKeyProfile(s, true)).toBe(s);
  });

  it("a file from before 1.4 and main made here: the merge keeps main and takes the file's other changes", () => {
    const base: Settings = { ...DEFAULTS, ...migrateSettings({ folder: "R" }) };
    const here = keptKeyProfile(base, true);
    const file = { folder: "Recipes" };
    const out = applyExternal(base, { ...DEFAULTS, ...here }, file);
    expect(out?.settings.aiProfiles?.map((p) => p.id)).toEqual(["main"]);
    expect(out?.settings.folder).toBe("Recipes");
    expect(out?.behind).toBe(true);
  });
});
