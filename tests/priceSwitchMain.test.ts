// The `enabled` closures of the plugin (ADR 0020): the gate, the price fetch, the radius search and the market search follow `settings.shopExperimental` as
// it is now, not as it was at start; and saving the setting off ends what is on. Built on a stand-in of Obsidian's `Plugin`.
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async () => {
  const fake = await import("./stubs/obsidianFake");
  class Plugin {
    constructor(
      public app: unknown,
      public manifest: unknown,
    ) {}
  }
  const other = class {};
  const classes = [
    "FuzzySuggestModal",
    "ItemView",
    "Modal",
    "PluginSettingTab",
    "Scope",
    "TAbstractFile",
    "Vault",
    "WorkspaceLeaf",
  ];
  return {
    ...fake,
    ...Object.fromEntries(classes.map((c) => [c, other])),
    Plugin,
    Platform: { isMobile: false, isDesktopApp: true },
    addIcon: () => undefined,
    debounce: <T>(f: T) => f,
    getLanguage: () => "en",
    loadPdfJs: () => undefined,
    normalizePath: (p: string) => p,
    requireApiVersion: () => true,
  };
});

import BetterCookingPlugin from "../src/main";

const app = {
  vault: { adapter: {}, getFiles: () => [], getMarkdownFiles: () => [], on: () => ({}) },
  workspace: { on: () => ({}), onLayoutReady: () => undefined },
  metadataCache: { on: () => ({}) },
  loadLocalStorage: () => null,
  saveLocalStorage: () => undefined,
};

describe("the plugin's switch", () => {
  it("is read at every request: the shared gate refuses once the setting is off", () => {
    const plugin = new BetterCookingPlugin(app as never, { version: "1.3.0" } as never);
    const gate = (plugin as unknown as { gate: { pace: { allowed?: () => boolean } } }).gate;
    expect(plugin.settings.shopExperimental).toBe(false);
    expect(gate.pace.allowed?.()).toBe(false);
    plugin.settings = { ...plugin.settings, shopExperimental: true };
    expect(gate.pace.allowed?.()).toBe(true);
    plugin.settings = { ...plugin.settings, shopExperimental: false };
    expect(gate.pace.allowed?.()).toBe(false);
  });

  it("sends nothing from the price services while off, and saving the setting off ends what is on", async () => {
    const plugin = new BetterCookingPlugin(app as never, { version: "1.3.0" } as never);
    expect(await plugin.priceFetch.largeSize("lidl")).toEqual({ kind: "none" });
    expect((await plugin.radius.geocode("50667 Köln")).status).toBe("failed");
    const stop = [vi.spyOn(plugin.priceFetch, "cancel"), vi.spyOn(plugin.radius, "cancel")];
    vi.spyOn(plugin.lists, "pinBeside").mockImplementation((c) => c);
    vi.spyOn(plugin.settingsSync, "write").mockResolvedValue(undefined);
    vi.spyOn(plugin.settingsViews, "refresh").mockImplementation(() => undefined);
    await plugin.save({ shopExperimental: true });
    expect(stop.map((f) => f.mock.calls.length)).toEqual([0, 0]);
    await plugin.save({ shopExperimental: false });
    expect(stop.map((f) => f.mock.calls.length)).toEqual([1, 1]);
    await plugin.save({ mode: "dunkel" });
    expect(stop.map((f) => f.mock.calls.length)).toEqual([1, 1]);
  });
});
