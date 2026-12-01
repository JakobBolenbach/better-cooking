// Shared by the tests of the first-start guide (#195): the App's props, a host with spies, and mounting with helpers.
import { afterEach, beforeEach, vi } from "vitest";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { App, type AppProps } from "../src/ui/App";
import type { SetupHost } from "../src/ui/setupHost";
import { setLanguage } from "../src/i18n";
import { parseRecipe } from "../src/parse";
import type { RecipeView } from "../src/types";

Element.prototype.scrollIntoView = () => undefined;
// Obsidian's globals for the window of the view.
Object.assign(window, { activeDocument: document, activeWindow: window });
const noop = () => undefined;
const recipe = (n: number): RecipeView => ({
  ...parseRecipe(`Recipes/R${n}.md`, "---\ntyp: rezept\n---\n# R\n\n## Zutaten\n- 1 Ei\n\n## Schritte\n1. Kochen\n", 1),
  imageSrcs: [],
});
export const props = (over: Partial<AppProps> = {}): AppProps =>
  ({
    recipes: [recipe(1), recipe(2)],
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

export const host = (over: Partial<SetupHost> = {}): SetupHost => ({
  due: true,
  returning: false,
  language: "auto",
  noteFormat: "ui",
  folder: "Recipes",
  folderExists: true,
  way: "none",
  folders: () => [
    { path: "Kochen", recipes: 34, exists: true },
    { path: "Recipes", recipes: 2, exists: true },
  ],
  createOffer: () => null,
  ai: () => ({ preset: "openai", needsKey: true, state: "none", host: "", ready: false, model: "gpt" }),
  setLanguage: vi.fn(),
  setNoteFormat: vi.fn(),
  setFolder: vi.fn(() => Promise.resolve(true)),
  useNone: vi.fn(),
  confirmKey: vi.fn(),
  testAi: vi.fn(() => Promise.resolve({ ok: true, kind: "ok" as const, message: "Works: the AI answered with JSON." })),
  useAi: vi.fn(() => Promise.resolve(true)),
  addExample: vi.fn(() => Promise.resolve({ ok: true as const, path: "Recipes/Simple Tomato Soup.md" })),
  seen: vi.fn(),
  ...over,
});

/** Mounts the App in a fresh element before each test; the helpers work on it. */
export function useGuide() {
  let root: HTMLElement;
  beforeEach(() => {
    setLanguage("en");
    root = document.createElement("div");
    document.body.append(root);
  });
  afterEach(() => {
    render(null, root);
    root.remove();
  });
  const mount = async (over: Partial<AppProps>) => {
    await act(() => render(h(App, props(over)), root));
  };
  const button = (label: string) =>
    [...root.querySelectorAll<HTMLElement>("button, a")].find((b) => b.textContent?.trim() === label)!;
  // Handlers that wait for the host (test, example recipe) finish before the next step of a test.
  const click = (label: string) =>
    act(async () => {
      button(label).click();
      await new Promise((r) => setTimeout(r, 0));
    });
  return {
    get root() {
      return root;
    },
    mount,
    button,
    click,
    text: () => root.textContent ?? "",
    step: () => root.querySelector(".rz-setup-schritt-nr")?.textContent,
    heading: () => root.querySelector("#rz-setup-ueberschrift")?.textContent,
  };
}
