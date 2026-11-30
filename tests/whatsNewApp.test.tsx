// @vitest-environment jsdom
// The hint and page of what is new in the App (#196): shown once, closed with the button, Esc or the close button.
import { afterEach, describe, expect, it, vi } from "vitest";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { App, type AppProps } from "../src/ui/App";
import { setLanguage } from "../src/i18n";
import { parseRecipe } from "../src/parse";
import type { RecipeView } from "../src/types";

Element.prototype.scrollIntoView = () => undefined;
afterEach(() => setLanguage("en"));

const text = readFileSync(resolve(process.cwd(), "tests/fixtures/sauerteig.md"), "utf8");
const noop = () => undefined;
const recipe = (): RecipeView => ({ ...parseRecipe("Recipes/Brot.md", text, 1), imageSrcs: [] });
const forgotten: string[] = [];
const props = (recipes: RecipeView[], over: Partial<AppProps> = {}): AppProps =>
  ({
    recipes,
    theme: "hell",
    mode: "hell",
    jobs: [],
    processor: null,
    shopping: "",
    plan: "",
    onShoppingEdit: () => Promise.resolve(false),
    onPlanEdit: () => Promise.resolve(false),
    onPlan: noop,
    onPlanShopping: noop,
    onPlanExport: noop,
    onOpenShoppingNote: noop,
    onOpenPlanNote: noop,
    onList: noop,
    onMode: noop,
    onOpenNote: noop,
    onStatus: noop,
    onRating: noop,
    onMade: noop,
    onUndoMade: noop,
    onAttempt: () => Promise.resolve(true),
    onShop: noop,
    onImport: () => Promise.resolve({ ok: true }),
    onJobGone: noop,
    onRetry: () => Promise.resolve({ ok: true }),
    onHint: noop,
    onKeepAwake: () => Promise.resolve(false),
    resume: { startStep: () => 0, note: noop, forget: (p: string) => void forgotten.push(p) },
    timers: {
      get: () => [],
      subscribe: () => noop,
      start: noop,
      pause: noop,
      resume: noop,
      addMinute: noop,
      stop: noop,
    },
    ...over,
  }) as unknown as AppProps;

const releases = [{ version: "1.1.0", en: ["A new thing."], de: ["Etwas Neues."] }];
const host = (onSeen = vi.fn(), pending = releases) => ({
  version: "1.1.0",
  pending,
  all: releases,
  request: 0,
  onRequest: () => undefined,
  onSeen,
});
const press = (root: HTMLElement, key: string) =>
  act(
    () =>
      void root
        .querySelector(".rz-fenster")!
        .dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })),
  );
const mount = async (over: Partial<AppProps>) => {
  const root = document.createElement("div");
  document.body.appendChild(root);
  await act(() => render(h(App, props([recipe()], over)), root));
  return root;
};

describe("what is new in the App (#196)", () => {
  it("shows no hint when nothing is pending", async () => {
    const root = await mount({ whatsNew: host(vi.fn(), []) });
    expect(root.querySelector(".rz-neu")).toBeNull();
  });
  it("shows the hint, opens the page with the pending releases and stores the version when it is closed", async () => {
    const onSeen = vi.fn();
    const root = await mount({ whatsNew: host(onSeen) });
    expect(root.querySelector(".rz-neu")?.textContent).toContain("Better Cooking 1.1.0: what's new");
    expect(onSeen).not.toHaveBeenCalled();
    await act(() => (root.querySelector(".rz-neu .rz-knopf") as HTMLElement).click());
    expect(root.querySelector('[role="dialog"]')?.textContent).toContain("A new thing.");
    await act(() => (root.querySelector('[role="dialog"] button[aria-label="Close"]') as HTMLElement).click());
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(onSeen).toHaveBeenCalledTimes(1);
  });
  it("closing the hint with its button stores the version without opening the page", async () => {
    const onSeen = vi.fn();
    const root = await mount({ whatsNew: host(onSeen) });
    await act(() => (root.querySelector(".rz-neu button[aria-label='Dismiss hint']") as HTMLElement).click());
    expect(onSeen).toHaveBeenCalledTimes(1);
    expect(root.querySelector('[role="dialog"]')).toBeNull();
  });
  it("Esc closes the page", async () => {
    const onSeen = vi.fn();
    const root = await mount({ whatsNew: host(onSeen), start: { news: true } });
    expect(root.querySelector('[role="dialog"]')).toBeTruthy();
    await press(root, "Escape");
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(onSeen).toHaveBeenCalledTimes(1);
  });
  it("choosing a list or typing in the search leaves the hint up and does not count as seen", async () => {
    const onSeen = vi.fn();
    const root = await mount({ whatsNew: host(onSeen) });
    const rows = root.querySelectorAll<HTMLElement>(".rz-nav-zeile");
    expect(rows.length).toBeGreaterThan(3);
    await act(() => rows[rows.length - 1].click());
    const field = root.querySelector<HTMLInputElement>(".rz-suche input")!;
    field.value = "brot";
    await act(() => void field.dispatchEvent(new Event("input", { bubbles: true })));
    expect(root.querySelector(".rz-neu")).not.toBeNull();
    expect(onSeen).not.toHaveBeenCalled();
  });
  it("a page change closes the page without counting it as seen", async () => {
    const onSeen = vi.fn();
    const w = host(onSeen);
    const root = await mount({ whatsNew: w, start: { news: true } });
    expect(root.querySelector('[role="dialog"]')).toBeTruthy();
    await act(() => render(h(App, props([recipe()], { whatsNew: w, goto: { page: "shopping", id: 1 } })), root));
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(onSeen).not.toHaveBeenCalled();
  });
  it("the command opens the page without building the view anew: an open recipe stays", async () => {
    const root = await mount({ whatsNew: host(vi.fn(), []), start: { recipe: "Recipes/Brot.md" } });
    expect(root.querySelector(".rz-detail-ebene")!.classList.contains("offen")).toBe(true);
    await act(() => render(h(App, props([recipe()], { whatsNew: { ...host(vi.fn(), []), request: 1 } })), root));
    expect(root.querySelector('[role="dialog"]')).toBeTruthy();
    expect(root.querySelector(".rz-detail-ebene")!.classList.contains("offen")).toBe(true);
  });
});
