// @vitest-environment jsdom
// The row "Recipe folder" of the settings tab (ADR 0015): empty is automatic, a typed path is explicit, "/" is the top of the vault.
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));

import { Setting, type FakeControl } from "./stubs/obsidianFake";
import { folderRow } from "../src/settingsRows";
import { DEFAULTS, type Settings } from "../src/settings";

function row(settings: Partial<Settings>) {
  const plugin = {
    settings: { ...DEFAULTS, ...settings },
    resolvedFolder: () => (plugin.settings.folderAuto ? "Better Cooking/Recipes" : plugin.settings.folder),
    lists: { layout: { automaticFolder: () => "Better Cooking/Recipes" } },
    changeFolder: vi.fn(async (folder: string) => void Object.assign(plugin.settings, { folder, folderAuto: false })),
    useAutomaticFolder: vi.fn(async () => void Object.assign(plugin.settings, { folder: "Recipes", folderAuto: true })),
  };
  const ctx = { app: { vault: { getFolderByPath: () => ({}) } }, plugin, store: {} } as never;
  const setting = new Setting(document.createElement("div"));
  folderRow(ctx).render(setting as never);
  const control = (setting as unknown as { controls: FakeControl[] }).controls[0];
  /** The user types and leaves the field. */
  const type = async (value: string) => {
    control.value = value;
    control.inputEl.dispatchEvent(new Event("change"));
    await vi.waitFor(() =>
      expect(plugin.changeFolder.mock.calls.length + plugin.useAutomaticFolder.mock.calls.length).toBeGreaterThan(0),
    );
  };
  return { plugin, control, type };
}

describe("the recipe folder row", () => {
  it("shows an empty field with the automatic place as placeholder while the folder is automatic", () => {
    const r = row({ folderAuto: true });
    expect(r.control.value).toBe("");
    expect(r.control.placeholder).toBe("Better Cooking/Recipes");
  });

  it("shows an explicit folder as it is, and the top of the vault as /", () => {
    expect(row({ folderAuto: false, folder: "Rezepte" }).control.value).toBe("Rezepte");
    expect(row({ folderAuto: false, folder: "" }).control.value).toBe("/");
  });

  it("a typed path is stored and explicit, also a typed Recipes", async () => {
    const r = row({ folderAuto: true });
    await r.type("Rezepte");
    expect(r.plugin.changeFolder).toHaveBeenCalledWith("Rezepte");
    const same = row({ folderAuto: true });
    await same.type("Recipes");
    expect(same.plugin.changeFolder).toHaveBeenCalledWith("Recipes");
    expect(same.plugin.settings.folderAuto).toBe(false);
  });

  it("/ is the top level of the vault, an explicit choice", async () => {
    const r = row({ folderAuto: true });
    await r.type("/");
    expect(r.plugin.changeFolder).toHaveBeenCalledWith("");
    expect(r.control.value).toBe("/");
  });

  it("clearing the field goes back to automatic, and clearing an automatic field changes nothing", async () => {
    const r = row({ folderAuto: false, folder: "Rezepte" });
    await r.type("");
    expect(r.plugin.useAutomaticFolder).toHaveBeenCalledTimes(1);
    expect(r.plugin.settings.folderAuto).toBe(true);
    const auto = row({ folderAuto: true });
    auto.control.value = "";
    auto.control.inputEl.dispatchEvent(new Event("change"));
    await new Promise((x) => setTimeout(x, 20));
    expect(auto.plugin.useAutomaticFolder).not.toHaveBeenCalled();
    expect(auto.plugin.changeFolder).not.toHaveBeenCalled();
  });
});
