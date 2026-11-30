// @vitest-environment jsdom
// The cards of proposals without a recipe, the line of a failed start and the button "Improve with …" (#171).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { App, type AppProps } from "../src/ui/App";
import { OrphanCard } from "../src/ui/improveBanner";
import { ImportModal } from "../src/ui/jobs";
import { socialRoute } from "../src/socialFlow";
import type { Kind } from "../src/source";
import { setLanguage, tr } from "../src/i18n";
import { parseRecipe } from "../src/parse";
import type { Orphan } from "../src/improveProposal";
import { cardFor, markPage } from "../src/improveOffer";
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
    expect(onAct).toHaveBeenCalledWith("view");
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
  it("diverged without any job ID on the note says so", async () => {
    const root = mount();
    const o: Orphan = { ...base, kind: "diverged", note: { path: "R/L.md", title: "Linsensuppe" } };
    await act(() => render(h(OrphanCard, { o, onAct: vi.fn() }), root));
    expect(root.textContent).toContain("Die Notiz trägt keine Auftrags-ID mehr");
  });
  it("waiting on this device's own job says that, and a card past its end names no time", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 30, 12, 0));
    const root = mount();
    const o: Orphan = { ...base, kind: "waiting", here: true, since: new Date(2026, 10, 28, 9, 0).getTime() };
    await act(() => render(h(OrphanCard, { o, onAct: vi.fn() }), root));
    expect(root.textContent).toContain("Dieses Gerät hat die Verbesserung gestartet");
    expect(root.querySelector(".rz-karte-titel")?.textContent).toBe("Wartet seit 51 Std. 0 Min.");
  });
  it("a failed proposal and one whose recipe is gone can only be discarded", async () => {
    for (const kind of ["failed", "gone"] as const) {
      const root = mount();
      await act(() => render(h(OrphanCard, { o: { ...base, kind }, onAct: vi.fn() }), root));
      expect(button(root, "Verwerfen")).toBeDefined();
      expect(button(root, "Als neues Rezept speichern")).toBeUndefined();
      expect(button(root, "Ansehen und übernehmen")).toBeUndefined();
    }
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
  const failed = {
    job: "rz-a-0001",
    processor: "claude" as const,
    kind: "notStarted" as const,
    why: "Token abgelehnt.",
  };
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
  it("timed out: says that nothing arrived, with Retry; the note's own reason is not said twice", async () => {
    const root = mount();
    const timedOut = { job: "rz-a-0001", processor: "claude" as const, kind: "timedOut" as const, why: "" };
    const importError = `Es fehlen Schritte. ${tr("noImprovementArrived")}`;
    await act(() =>
      render(h(App, props([recipe({ improveFailed: timedOut, importState: "teilweise", importError })])), root),
    );
    expect(root.textContent).toContain("Es ist keine Verbesserung angekommen");
    expect(root.textContent).not.toContain("nicht gestartet");
    expect(button(root, "Nochmal")).toBeDefined();
    expect((root.textContent ?? "").split("keine Verbesserung angekommen")).toHaveLength(2);
    expect(root.textContent).toContain("teilweise: Es fehlen Schritte.");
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
  it("for a note without a link a short question comes first: the text goes to the processor", async () => {
    const root = mount();
    const f = feedback();
    await act(() => render(h(App, props([recipe({ importVia: "rules", source: undefined })], { feedback: f })), root));
    await act(() => button(root, "Mit Claude verbessern")!.click());
    expect(f.improve).not.toHaveBeenCalled();
    const dialog = root.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain("Der Rezepttext geht an Claude");
    expect(dialog.textContent).not.toContain("Actions-Lauf");
    await act(() => button(root, "An Claude senden")!.click());
    await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(f.improve).toHaveBeenCalledWith("Recipes/Brot.md");
    expect(root.querySelector('[role="dialog"]')).toBeNull();
  });
  it("the question names the Actions run for GitHub and shows a refusal", async () => {
    const root = mount();
    const f = feedback({
      improveWith: () => "github",
      improve: () => Promise.resolve({ ok: false, message: "Abgelehnt" }),
    });
    await act(() => render(h(App, props([recipe({ importVia: "ai", source: undefined })], { feedback: f })), root));
    await act(() => button(root, "Mit GitHub-Action verbessern")!.click());
    expect(root.querySelector('[role="dialog"]')!.textContent).toContain("Actions-Lauf deines Repos");
    await act(() => button(root, "An GitHub-Action senden")!.click());
    await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(root.querySelector('[role="dialog"]')!.textContent).toContain("Abgelehnt");
  });
  it("says GitHub when GitHub is the processor", async () => {
    const root = mount();
    const f = feedback({ improveWith: () => "github" });
    await act(() => render(h(App, props([recipe({ importVia: "ai" })], { feedback: f })), root));
    expect(button(root, "Mit GitHub-Action verbessern")).toBeDefined();
  });
});

describe("the import dialog says before sending that a run follows (N6)", () => {
  const ready = { claude: true, github: false, ai: false };
  const shown = async (chosen: "auto" | "claude") => {
    const root = mount();
    await act(() =>
      render(
        h(ImportModal, {
          recipes: [],
          jobs: [],
          processor: "claude",
          route: (kind: Kind) => socialRoute(kind, chosen, ready, true),
          onImport: () => Promise.resolve({ ok: true }),
          onCloseView: noop,
          onOpenNote: noop,
          actions: {} as never,
        }),
        root,
      ),
    );
    const area = root.querySelector("textarea")!;
    await act(() => {
      area.value = "https://www.instagram.com/p/ABC123/";
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    return root.textContent ?? "";
  };
  it("with Automatic as with Claude chosen: the result is improved afterwards, also a complete one", async () => {
    for (const chosen of ["auto", "claude"] as const) {
      const text = await shown(chosen);
      expect(text).toContain("verbessert Claude es danach");
      expect(text).not.toContain("unvollständig");
      expect(text).toContain(", danach Claude");
    }
  });
});

describe("the recipe page agrees with the card of its proposal (#221)", () => {
  const orphan = (o: Partial<Orphan> = {}): Orphan => ({
    path: "Recipes/Verbesserungen/rz-neu-0001.md",
    job: "rz-neu-0001",
    title: "Brot",
    kind: "diverged",
    note: { path: "Recipes/Brot.md", title: "Brot", job: "rz-alt-0000" },
    ...o,
  });
  const preview = vi.fn(() => Promise.resolve({ ok: false, message: "weg" }));
  /** The page as the service marks it: the recipe goes through markPage with the cards. */
  const page = (cards: Orphan[], over: object = {}, onOrphan: unknown = noop) => {
    const [r] = markPage(
      [recipe({ importState: "offen", job: "rz-alt-0000", ...over })],
      [],
      () => undefined,
      () => false,
      (path) => cardFor(cards, path),
    );
    return props([r], {
      improve: { api: { preview, cancel: noop }, orphans: cards, onOrphan } as unknown as AppProps["improve"],
    });
  };

  it("says an improved version is here, with the card's action, and not 'läuft nicht mehr' or a warning line", async () => {
    const root = mount();
    const pageOf = () => root.querySelector<HTMLElement>(".rz-detail-ebene")!;
    await act(() => render(h(App, page([orphan()])), root));
    expect(pageOf().textContent).toContain("Eine verbesserte Fassung dieses Rezepts ist da.");
    expect(pageOf().textContent).not.toContain("läuft nicht mehr");
    expect(pageOf().textContent).not.toContain("Import teilweise");
    expect(button(pageOf(), "Ansehen und übernehmen")).toBeDefined();
  });
  it("without a card the page says 'läuft nicht mehr' (the fix is what changes this)", async () => {
    const root = mount();
    const pageOf = () => root.querySelector<HTMLElement>(".rz-detail-ebene")!;
    await act(() => render(h(App, page([])), root));
    expect(pageOf().textContent).toContain("läuft nicht mehr");
    expect(button(pageOf(), "Ansehen und übernehmen")).toBeUndefined();
  });
  it("works for a note without any auftrag", async () => {
    const root = mount();
    const pageOf = () => root.querySelector<HTMLElement>(".rz-detail-ebene")!;
    const c = orphan({ note: { path: "Recipes/Brot.md", title: "Brot" } });
    await act(() => render(h(App, page([c], { importState: "fertig", job: undefined })), root));
    expect(button(pageOf(), "Ansehen und übernehmen")).toBeDefined();
  });
  it("a card the note has moved on from shows nothing", async () => {
    const root = mount();
    const pageOf = () => root.querySelector<HTMLElement>(".rz-detail-ebene")!;
    await act(() => render(h(App, page([orphan()], { job: "rz-hand-0002" })), root));
    expect(button(pageOf(), "Ansehen und übernehmen")).toBeUndefined();
  });
  it("'Ansehen und übernehmen' makes the card's call once, even on a double click, and opens the review", async () => {
    const root = mount();
    const pageOf = () => root.querySelector<HTMLElement>(".rz-detail-ebene")!;
    const onOrphan = vi.fn(() =>
      Promise.resolve({ review: "Recipes/Brot.md", view: { proposal: orphan().path, from: "rz-alt-0000" } }),
    );
    await act(() => render(h(App, page([orphan()], {}, onOrphan)), root));
    await act(() => {
      button(pageOf(), "Ansehen und übernehmen")!.click();
      button(pageOf(), "Ansehen und übernehmen")?.click();
    });
    expect(onOrphan).toHaveBeenCalledTimes(1);
    expect(onOrphan).toHaveBeenCalledWith(orphan().path, "view");
    await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(preview).toHaveBeenCalledWith("Recipes/Brot.md", { proposal: orphan().path, from: "rz-alt-0000" });
  });
  it("a refused call is said as a hint", async () => {
    const root = mount();
    const pageOf = () => root.querySelector<HTMLElement>(".rz-detail-ebene")!;
    const onHint = vi.fn();
    const p = { ...page([orphan()], {}, () => Promise.reject(new Error("kaputt"))), onHint };
    await act(() => render(h(App, p), root));
    await act(() => button(pageOf(), "Ansehen und übernehmen")!.click());
    await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(onHint).toHaveBeenCalled();
  });
  it("a waiting card says so and offers no action", async () => {
    const root = mount();
    const pageOf = () => root.querySelector<HTMLElement>(".rz-detail-ebene")!;
    await act(() => render(h(App, page([orphan({ kind: "waiting" })])), root));
    expect(pageOf().textContent).toContain("sobald die Notiz fertig synchronisiert ist");
    expect(button(pageOf(), "Ansehen und übernehmen")).toBeUndefined();
  });
});
