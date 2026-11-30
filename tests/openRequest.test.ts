// A request that opens the view reaches it before it loads (#195): a tab that Obsidian restored deferred is loaded by
// `reveal`, and must not start on the first-start guide when something asked for a page, a recipe or the import.
import { describe, expect, it } from "vitest";
import { OpenRequests, appStart, openView, type OpenStart } from "../src/openRequest";
import { firstPage } from "../src/ui/useSetup";
import type { SetupHost } from "../src/ui/setupHost";

const due = { due: true } as SetupHost;

/** A workspace with one leaf. `deferred`: the view exists only after `reveal` (a restored tab); `loaded`: it is there already. */
function workspace(mode: "none" | "deferred" | "loaded", requests: OpenRequests) {
  const log: string[] = [];
  const view = {
    started: undefined as ReturnType<typeof firstPage> | undefined,
    applied: [] as OpenStart[],
    // What the view does when it loads (onOpen): take the request, then the App decides the first page.
    load() {
      const asked = requests.take();
      this.started = firstPage(due, asked ? appStart(asked, (p) => p !== "Recipes/Gone.md") : undefined);
      log.push("loaded");
    },
    apply(s: OpenStart) {
      this.applied.push(s);
    },
  };
  let isLoaded = mode === "loaded";
  if (isLoaded) view.load();
  const leaf = { name: "leaf" };
  return {
    log,
    view,
    parts: {
      existing: mode === "none" ? undefined : leaf,
      create: () => leaf,
      setViewState: () => {
        view.load();
        isLoaded = true;
        log.push("setViewState");
        return Promise.resolve();
      },
      reveal: () => {
        if (!isLoaded) {
          view.load();
          isLoaded = true;
        }
        log.push("reveal");
        return Promise.resolve();
      },
      loaded: () => (isLoaded ? view : null),
    },
  };
}

describe("a request reaches the view before it loads", () => {
  const requests = [
    ["an import", { importRecipe: true }],
    ["a page", { page: "plan" as const }],
    ["a recipe", { recipe: "Recipes/Soup.md" }],
    ["what is new", { whatsNew: true }],
  ] as [string, OpenStart][];

  it.each(requests)("%s: a restored tab that is loaded by reveal starts on it, not on the guide", async (_n, start) => {
    const r = new OpenRequests();
    const w = workspace("deferred", r);
    await openView(r, start, w.parts);
    expect(w.view.started).toBe(start.page ?? "overview");
    expect(w.view.applied).toEqual([]);
  });
  it.each(requests)("%s: a new view does the same", async (_n, start) => {
    const r = new OpenRequests();
    const w = workspace("none", r);
    await openView(r, start, w.parts);
    expect(w.view.started).toBe(start.page ?? "overview");
    expect(w.view.applied).toEqual([]);
  });
  it("without a request a deferred or new view starts on the guide, which is due", async () => {
    for (const mode of ["deferred", "none"] as const) {
      const r = new OpenRequests();
      const w = workspace(mode, r);
      await openView(r, undefined, w.parts);
      expect(w.view.started).toBe("setup");
    }
  });
  it("the command Run the setup again starts a new view on the guide", async () => {
    const r = new OpenRequests();
    const w = workspace("none", r);
    await openView(r, { setup: true }, w.parts);
    expect(w.view.started).toBe("setup");
  });
  it("a view that is loaded already gets the request applied, once", async () => {
    const r = new OpenRequests();
    const w = workspace("loaded", r);
    await openView(r, { importRecipe: true }, w.parts);
    expect(w.view.applied).toEqual([{ importRecipe: true }]);
    expect(r.take()).toBeUndefined();
  });
  it("a request nobody took does not wait for a later view", async () => {
    const r = new OpenRequests();
    const w = workspace("loaded", r);
    w.parts.loaded = () => null;
    await openView(r, { page: "shopping" }, w.parts);
    expect(r.take()).toBeUndefined();
  });
  it("a recipe that is gone is not opened", () => {
    expect(appStart({ recipe: "Recipes/Gone.md" }, () => false).recipe).toBeUndefined();
    expect(appStart({ recipe: "Recipes/Soup.md" }, () => true).recipe).toBe("Recipes/Soup.md");
  });
});
