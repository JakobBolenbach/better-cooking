// @vitest-environment jsdom
// The cards of proposals without a recipe, the line of a failed start and the button "Improve with …" (#171).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { App, type AppProps } from "../src/ui/App";
import { OrphanCard } from "../src/ui/improveBanner";
import { setLanguage } from "../src/i18n";
import { parseRecipe } from "../src/parse";
import type { Orphan } from "../src/improve";
import type { RecipeView } from "../src/types";

Element.prototype.scrollIntoView = () => undefined;
beforeEach(() => setLanguage("de"));
afterEach(() => {
  document.body.querySelectorAll("div").forEach((el) => render(null, el));
  document.body.innerHTML = "";
  setLanguage("en");
  vi.useRealTimers();
});

const mount = () => {
  const root = document.createElement("div");
  document.body.appendChild(root);
  return root;
};
const button = (root: HTMLElement, label: string) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.includes(label));

describe("the card of a proposal without a recipe", () => {
  const base = { path: "R/Verbesserungen/rz-a-0001.md", job: "rz-a-0001", title: "Rote Linsensuppe" };
  it("diverged: says what happened and offers 'Ansehen und übernehmen' and 'Verwerfen'", async () => {
    const root = mount();
    const onAct = vi.fn();
    const o: Orphan = { ...base, kind: "diverged", note: { path: "R/Linsensuppe.md", title: "Linsensuppe", job: "x" } };
    await act(() => render(h(OrphanCard, { o, onAct }), root));
    expect(root.querySelector(".rz-karte-titel")?.textContent).toBe("Verbesserung für „Linsensuppe“");
    expect(root.textContent).toContain("Die Notiz trägt eine andere Auftrags-ID");
    expect(root.textContent).toContain("Du kannst die Verbesserung ansehen und übernehmen");
    expect(button(root, "Als neues Rezept speichern")).toBeUndefined();
    await act(() => button(root, "Ansehen und übernehmen")!.click());
    expect(onAct).toHaveBeenCalledWith("apply");
    await act(() => new Promise((r) => setTimeout(r, 0)));
    await act(() => button(root, "Verwerfen")!.click());
    expect(onAct).toHaveBeenLastCalledWith("discard");
  });
  it("waiting: says since when it waits and until when at most, and offers nothing but 'Verwerfen'", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 28, 12, 0));
    const root = mount();
    const o: Orphan = { ...base, kind: "waiting", since: new Date(2026, 10, 28, 11, 40).getTime() };
    await act(() => render(h(OrphanCard, { o, onAct: vi.fn() }), root));
    const title = root.querySelector(".rz-karte-titel")?.textContent ?? "";
    expect(title).toMatch(/^Wartet seit 20 Min\., höchstens bis .*11:40$/);
    expect(button(root, "Ansehen und übernehmen")).toBeUndefined();
    expect(button(root, "Als neues Rezept speichern")).toBeUndefined();
    expect(button(root, "Verwerfen")).toBeDefined();
  });
  it("an orphan still can be saved as a new recipe", async () => {
    const root = mount();
    await act(() => render(h(OrphanCard, { o: { ...base, kind: "orphan" }, onAct: vi.fn() }), root));
    expect(button(root, "Als neues Rezept speichern")).toBeDefined();
    expect(button(root, "Ansehen und übernehmen")).toBeUndefined();
  });
});

const text = readFileSync(resolve(process.cwd(), "tests/fixtures/sauerteig.md"), "utf8");
const noop = () => undefined;
const recipe = (o: object = {}): RecipeView => ({ ...parseRecipe("Recipes/Brot.md", text, 1), imageSrcs: [], ...o });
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
    jobActions: { onJobGone: noop, onRetry: () => Promise.resolve({ ok: true }) },
    onHint: noop,
    onKeepAwake: () => Promise.resolve(false),
    start: { recipe: "Recipes/Brot.md" },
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

describe("the line of a failed start on the recipe page", () => {
  const failed = { job: "rz-a-0001", processor: "claude" as const, why: "Token abgelehnt." };
  it("says what failed, retries with the job and closes", async () => {
    const root = mount();
    const onRetry = vi.fn(() => Promise.resolve({ ok: true }));
    const onJobGone = vi.fn();
    await act(() =>
      render(h(App, props([recipe({ improveFailed: failed })], { jobActions: { onJobGone, onRetry } })), root),
    );
    const line = root.querySelector(".rz-verbessert")!;
    expect(line.textContent).toContain("Verbesserung durch Claude nicht gestartet: Token abgelehnt.");
    await act(() => button(root, "Nochmal")!.click());
    expect(onRetry).toHaveBeenCalledWith("rz-a-0001");
    await act(() => button(root, "Schließen")!.click());
    expect(onJobGone).toHaveBeenCalledWith("rz-a-0001");
  });
  it("a retry that is refused is said in a notice", async () => {
    const root = mount();
    const onHint = vi.fn();
    const onRetry = () => Promise.resolve({ ok: false, message: "Die Notiz wurde geändert." });
    await act(() =>
      render(
        h(App, props([recipe({ improveFailed: failed })], { onHint, jobActions: { onJobGone: noop, onRetry } })),
        root,
      ),
    );
    await act(() => button(root, "Nochmal")!.click());
    expect(onHint).toHaveBeenCalledWith("Die Notiz wurde geändert.");
  });
  it("is not there without a failed start", async () => {
    const root = mount();
    await act(() => render(h(App, props([recipe()])), root));
    expect(root.textContent).not.toContain("nicht gestartet");
  });
});

describe("'Mit Claude verbessern'", () => {
  const feedback = (over: object = {}) => ({
    way: () => ({ via: "none" as const }),
    preview: vi.fn(),
    send: vi.fn(),
    improveWith: vi.fn(() => "claude" as const),
    improve: vi.fn(() => Promise.resolve({ ok: true })),
    ...over,
  });
  const menu = async (root: HTMLElement) => {
    await act(() => (root.querySelector('button[aria-label="Weitere Aktionen"]') as HTMLElement).click());
    return [...root.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  };
  it("is in the menu and next to the line how the recipe was read, and both send the job", async () => {
    const root = mount();
    const f = feedback();
    await act(() => render(h(App, props([recipe({ importVia: "rules" })], { feedback: f })), root));
    const small = button(root, "Mit Claude verbessern");
    expect(small).toBeDefined();
    expect(small!.closest(".rz-quelle")?.querySelector(".rz-weg")?.textContent).toContain("Gelesen ohne KI");
    await act(() => small!.click());
    expect(f.improve).toHaveBeenCalledWith("Recipes/Brot.md");
    const item = (await menu(root)).find((i) => i.textContent === "Mit Claude verbessern");
    expect(item).toBeDefined();
    await act(() => item!.click());
    expect(f.improve).toHaveBeenCalledTimes(2);
  });
  it("a refused start is said in a notice", async () => {
    const root = mount();
    const onHint = vi.fn();
    const f = feedback({ improve: () => Promise.resolve({ ok: false, message: "Abgelehnt" }) });
    await act(() => render(h(App, props([recipe({ importVia: "page" })], { feedback: f, onHint })), root));
    await act(() => button(root, "Mit Claude verbessern")!.click());
    expect(onHint).toHaveBeenCalledWith("Abgelehnt");
  });
  it("is not offered where the host says no (no processor, read by the processor, running)", async () => {
    const root = mount();
    const f = feedback({ improveWith: () => undefined });
    await act(() => render(h(App, props([recipe({ importVia: "page" })], { feedback: f })), root));
    expect(button(root, "verbessern")).toBeUndefined();
    expect((await menu(root)).map((i) => i.textContent).join("|")).not.toContain("verbessern");
  });
  it("says GitHub when GitHub is the processor", async () => {
    const root = mount();
    const f = feedback({ improveWith: () => "github" });
    await act(() => render(h(App, props([recipe({ importVia: "ai" })], { feedback: f })), root));
    expect(button(root, "Mit GitHub-Action verbessern")).toBeDefined();
  });
});
