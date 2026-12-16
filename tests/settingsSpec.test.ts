// The one definition of the settings (#250): every setting is in a category, and the tab and the view share the values.
import { describe, expect, it } from "vitest";
import { DEFAULTS } from "../src/settings";
import { CATEGORIES, SETTING_CATEGORY } from "../src/settingsCategories";
import {
  commitSetting,
  drawnInView,
  settingDesc,
  settingMore,
  settingValue,
  settingVisible,
  type SettingSpec,
} from "../src/settingsSpec";
import { SETTING_SPECS, specsIn } from "../src/settingsSpecs";
import { DEFAULT_REPO, DEFAULT_ROUTINE } from "../src/processor";
import { setLanguage, tr } from "../src/i18n";
import { AI_KEY_ID } from "../src/ai";
import { fakeStore } from "./settingsStoreFake";

const spec = (id: string) => SETTING_SPECS.find((s) => s.id === id)!;

describe("what More adds in the view (#657)", () => {
  it("never says the short sentence again, for every setting in both languages", () => {
    const st = fakeStore();
    for (const lang of ["en", "de"] as const) {
      setLanguage(lang);
      for (const s of SETTING_SPECS) {
        if (!s.brief) continue;
        const more = settingMore(s, st);
        expect(more, `${s.id} (${lang})`).not.toBe(tr(s.brief));
        // A long text that only says the same with other words is no "More" either: it must not contain the short sentence.
        expect(more.includes(tr(s.brief)), `${s.id} (${lang}) contains its short sentence`).toBe(false);
      }
    }
    setLanguage("en");
  });
  it("is empty for a setting without a long explanation, which the settings tab then shows as its short sentence", () => {
    const st = fakeStore();
    expect(spec("shopOldDays").desc).toBeUndefined();
    expect(settingMore(spec("shopOldDays"), st)).toBe("");
    expect(settingDesc(spec("shopOldDays"), st)).toBe(tr("briefShopOld"));
    expect(settingMore(spec("shoppingList"), st)).toContain("Shopping list.md");
    expect(settingDesc(spec("shoppingList"), st)).toContain("Shopping list.md");
  });
});

describe("the mapping to categories", () => {
  it("every key of the settings has a category, and every non-internal key is written by a definition of that category", () => {
    const written = new Map<string, Set<string>>();
    for (const s of SETTING_SPECS)
      for (const k of s.keys) written.set(k, (written.get(k) ?? new Set()).add(s.category));
    for (const [key, category] of Object.entries(SETTING_CATEGORY)) {
      if (category === "internal") expect(written.has(key), `${key} is internal`).toBe(false);
      else expect([...(written.get(key) ?? [])], key).toContain(category);
    }
  });

  it("the category table and the settings have the same keys, and no definition names a key that does not exist", () => {
    expect(Object.keys(SETTING_CATEGORY).sort()).toEqual([...new Set([...Object.keys(DEFAULTS), "list"])].sort());
    for (const s of SETTING_SPECS) for (const k of s.keys) expect(Object.keys(SETTING_CATEGORY)).toContain(k);
  });

  it("what a definition writes stays within its keys", async () => {
    const samples = ["https://example.test/v1", "trig_abcdefghij1", "me/vault", "Rewe: Mehl", "x"];
    for (const s of SETTING_SPECS) {
      const st = fakeStore({}, { claude: true, github: true });
      const inputs: (string | boolean)[] =
        s.type === "toggle" ? [true, false] : s.type === "select" ? s.options().map(([v]) => v) : samples;
      if (s.type === "button") await s.run?.(st);
      else if (s.type === "toggle" || s.type === "select" || s.type === "text" || s.type === "lines")
        for (const input of inputs) await commitSetting(s, st, input);
      const keys = new Set<string>(s.keys);
      for (const patch of st.saves)
        for (const k of Object.keys(patch)) expect(keys.has(k), `${s.id} writes ${k}`).toBe(true);
    }
  });

  it("every definition has a known category, ids are unique, and every category has settings", () => {
    const ids = CATEGORIES.map((c) => c.id) as string[];
    for (const s of SETTING_SPECS) expect(ids).toContain(s.category);
    expect(new Set(SETTING_SPECS.map((s) => s.id)).size).toBe(SETTING_SPECS.length);
    for (const c of CATEGORIES) expect(specsIn(c.id).length).toBeGreaterThan(0);
  });

  it("every option the view draws has one short plain sentence in both languages (twenty words at most)", () => {
    for (const lang of ["en", "de"]) {
      setLanguage(lang);
      for (const s of SETTING_SPECS.filter((x) => !x.viewStep)) {
        expect(s.brief, `${s.id} has no brief`).toBeTruthy();
        const words = tr(s.brief!).split(/\s+/).length;
        expect(words, `${s.id} (${lang})`).toBeLessThanOrEqual(20);
      }
    }
    setLanguage("en");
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

  it("the automatic fetch switch is the device's, not data.json (ADR 0012 'When')", async () => {
    const st = fakeStore();
    expect(settingValue(spec("fetchAuto"), st)).toBe("off");
    await commitSetting(spec("fetchAuto"), st, "on");
    expect(settingValue(spec("fetchAuto"), st)).toBe("on");
    expect(st.fetchAuto()).toBe(true);
    expect(st.saves).toEqual([]);
    expect(spec("fetchAuto").category).toBe("shopping");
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

describe("drawnInView", () => {
  it("is false for a guided, a hidden and a custom setting, true for a visible field", () => {
    const st = fakeStore();
    const base = { id: "x" } as unknown as SettingSpec;
    expect(drawnInView({ ...base, type: "toggle" } as SettingSpec, st)).toBe(true);
    expect(drawnInView({ ...base, type: "toggle", viewStep: "ai" } as unknown as SettingSpec, st)).toBe(false);
    expect(drawnInView({ ...base, type: "toggle", visible: () => false } as SettingSpec, st)).toBe(false);
    expect(drawnInView({ ...base, type: "custom" }, st)).toBe(false);
  });
});

describe("secret fields of the view (#572)", () => {
  it("the page draws no field for the key of an AI, so its Remove cannot reach it without the question", () => {
    const st = fakeStore();
    expect(drawnInView(spec(AI_KEY_ID), st)).toBe(false);
    const drawn = SETTING_SPECS.filter((x) => x.type === "secret" && drawnInView(x, st)).map((x) => x.id);
    expect(drawn).not.toContain(AI_KEY_ID);
    expect(drawn.length).toBeGreaterThan(0);
  });
});
