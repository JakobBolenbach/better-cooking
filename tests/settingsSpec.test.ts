// The one definition of the settings (#250): every setting is in a category, and the tab and the view share the values.
import { describe, expect, it } from "vitest";
import { DEFAULTS } from "../src/settings";
import { CATEGORIES, INTERNAL_KEYS } from "../src/settingsCategories";
import { commitSetting, settingDesc, settingValue, settingVisible } from "../src/settingsSpec";
import { SETTING_SPECS, specsIn } from "../src/settingsSpecs";
import { DEFAULT_REPO, DEFAULT_ROUTINE } from "../src/processor";
import { setLanguage, tr } from "../src/i18n";
import { fakeStore } from "./settingsStoreFake";

const spec = (id: string) => SETTING_SPECS.find((s) => s.id === id)!;

describe("the mapping to categories", () => {
  it("every key of the settings is a setting of a category or an internal one (fails for a new key without a category)", () => {
    const covered = new Set<string>([...SETTING_SPECS.flatMap((s) => s.keys), ...INTERNAL_KEYS]);
    const missing = Object.keys(DEFAULTS).filter((k) => !covered.has(k));
    expect(missing).toEqual([]);
  });

  it("no internal key is also an option, and no definition names a key that does not exist", () => {
    for (const k of INTERNAL_KEYS) expect(SETTING_SPECS.flatMap((s) => s.keys)).not.toContain(k);
    for (const s of SETTING_SPECS) for (const k of s.keys) expect(Object.keys(DEFAULTS)).toContain(k);
  });

  it("every definition has a known category, ids are unique, and every category has settings", () => {
    const ids = CATEGORIES.map((c) => c.id) as string[];
    for (const s of SETTING_SPECS) expect(ids).toContain(s.category);
    expect(new Set(SETTING_SPECS.map((s) => s.id)).size).toBe(SETTING_SPECS.length);
    for (const c of CATEGORIES) expect(specsIn(c.id).length).toBeGreaterThan(0);
  });

  it("every name and description exists in both languages", () => {
    const st = fakeStore({}, { claude: true, github: true });
    for (const lang of ["en", "de"]) {
      setLanguage(lang);
      for (const s of SETTING_SPECS) {
        expect(tr(s.name)).not.toBe("");
        expect(settingDesc(s, st)).not.toContain("undefined");
      }
      for (const c of CATEGORIES) expect(tr(c.desc).length).toBeGreaterThan(10);
    }
    setLanguage("en");
  });

  it("a setting the view does not draw as a field names the guided change that covers it", () => {
    const guided = SETTING_SPECS.filter((s) => s.viewStep).map((s) => `${s.id}:${s.viewStep}`);
    expect(guided.sort()).toEqual(["aiPreset:ai", "aiTest:ai", "better-cooking-ai-key:ai", "folder:recipes"]);
  });
});

describe("one store for the tab and the view", () => {
  it("a value saved through the definition is what the other place reads", async () => {
    const st = fakeStore();
    await commitSetting(spec("mode"), st, "dunkel");
    await commitSetting(spec("openOnStartup"), st, true);
    await commitSetting(spec("stores"), st, "Rewe: Mehl");
    expect(settingValue(spec("mode"), st)).toBe("dunkel");
    expect(settingValue(spec("openOnStartup"), st)).toBe(true);
    expect(settingValue(spec("stores"), st)).toBe("Rewe: Mehl");
    expect(st.settings().mode).toBe("dunkel");
  });

  it("a value that another device changed (the store's settings) is what the definition shows", () => {
    const st = fakeStore();
    void st.save({ palette: "calm", shoppingList: "Lists/Buy.md" });
    expect(settingValue(spec("palette"), st)).toBe("calm");
    expect(settingValue(spec("shoppingList"), st)).toBe("Lists/Buy.md");
  });

  it("text values are checked once: a bad address is not saved and says why", async () => {
    const st = fakeStore();
    const bad = await commitSetting(spec("aiEndpoint"), st, "not a url");
    expect(bad.saved).toBe(false);
    expect(bad.hint).toBe(tr("setAiEndpointInvalid"));
    expect(st.saves).toEqual([]);
    expect((await commitSetting(spec("aiEndpoint"), st, " https://example.test/v1 ")).saved).toBe(true);
    expect(st.settings().aiEndpoint).toBe("https://example.test/v1");
  });

  it("an empty routine or repository falls back to the default and shows empty", async () => {
    const st = fakeStore({ routine: "trig_abcdefghij1", repo: "me/vault" });
    expect(settingValue(spec("routine"), st)).toBe("trig_abcdefghij1");
    await commitSetting(spec("routine"), st, "");
    await commitSetting(spec("repo"), st, "");
    expect(st.settings().routine).toBe(DEFAULT_ROUTINE);
    expect(st.settings().repo).toBe(DEFAULT_REPO);
    expect(settingValue(spec("routine"), st)).toBe("");
    expect((await commitSetting(spec("routine"), st, "nonsense")).hint).toBe(tr("setInvalid"));
  });

  it("the provider of an own server also marks the preset as chosen", async () => {
    const st = fakeStore();
    await commitSetting(spec("aiProvider"), st, "openai");
    expect(st.settings()).toMatchObject({ aiProvider: "openai", aiPreset: "other" });
  });

  it("the timer volume is per device and goes through the store, not the settings", async () => {
    const st = fakeStore();
    await commitSetting(spec("timerVolume"), st, "loud");
    expect(settingValue(spec("timerVolume"), st)).toBe("loud");
    expect(st.saves).toEqual([]);
  });

  it("settings that only make sense with another one are hidden until then", () => {
    expect(settingVisible(spec("syncWhileImporting"), fakeStore())).toBe(false);
    expect(settingVisible(spec("syncWhileImporting"), fakeStore({}, { claude: true, github: false }))).toBe(true);
    expect(settingVisible(spec("openJobs"), fakeStore())).toBe(false);
    expect(settingVisible(spec("aiProvider"), fakeStore())).toBe(false);
    expect(settingVisible(spec("aiProvider"), fakeStore({ aiPreset: "other" }))).toBe(true);
  });

  it("the list note descriptions name the file in use", () => {
    expect(settingDesc(spec("shoppingList"), fakeStore())).toContain("Shopping list.md");
  });
});
