// @vitest-environment jsdom
// The explanation of video reading inside the page "Settings", category "AI and import" (ADR 0011).
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));

import { act } from "preact/test-utils";
import { setLanguage } from "../src/i18n";
import type { SettingsStart } from "../src/settingsCategories";
import { host, useGuide } from "./setupHarness";
import { fakeStore } from "./settingsStoreFake";

Object.assign(window, { activeDocument: document, activeWindow: window });
const g = useGuide();
const mount = (settingsStart?: SettingsStart, extra: object = {}) =>
  g.mount({
    setup: host({ due: false, way: "ai" }),
    settings: fakeStore(),
    start: { page: "settings" },
    settingsStart,
    ...extra,
  });
const click = (sel: string) => act(() => void g.root.querySelector<HTMLElement>(sel)!.click());
const title = () => g.root.querySelector("h1")?.textContent;

describe("How video reading works", () => {
  it("is an entry of the category AI and import that opens a plain page, and back returns to the category", async () => {
    await mount();
    await click('[data-row="ai"]');
    expect(g.root.querySelector('[data-row="video"] .rz-nav-name')?.textContent).toBe("How video reading works");
    await click('[data-row="video"]');
    expect(title()).toBe("How video reading works");
    expect(g.root.querySelectorAll("h2").length).toBeGreaterThanOrEqual(7);
    await click(".rz-ue-titelzeile button");
    expect(title()).toBe("AI and import");
  });

  it("opens directly (the link of the import dialog) and has its German name", async () => {
    setLanguage("de");
    await mount("video");
    expect(title()).toBe("So liest die KI Videos");
    expect(g.text()).toContain("Annahmen stimmen");
  });

  it("no other category has the entry", async () => {
    await mount();
    await click('[data-row="recipes"]');
    expect(g.root.querySelector('[data-row="video"]')).toBeNull();
  });
});
