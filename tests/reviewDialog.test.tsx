// @vitest-environment jsdom
// The review dialog of an improvement proposal and "Fetch again" (issue #176): a summary and one main button, the choice
// per part only behind "Choose parts", a readable before and after, and the defaults for known and unknown hand edits.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { RefetchModal } from "../src/ui/refetchModal";
import { setLanguage } from "../src/i18n";
import type { Preview } from "../src/refetch";
import type { RecipeView } from "../src/types";

beforeEach(() => setLanguage("de"));
afterEach(() => {
  document.body.querySelectorAll("div").forEach((el) => render(null, el));
  document.body.innerHTML = "";
  setLanguage("en");
});

const r = {
  path: "Recipes/Nutellakuchen.md",
  title: "Nutellakuchen",
  source: "https://example.org/a",
  importState: "fertig",
  ingredients: [],
  steps: [],
  tips: [],
  attempts: [],
  notes: [],
  images: [],
  imageSrcs: [],
} as unknown as RecipeView;

const preview = (extra: Partial<Extract<Preview, { ok: true }>> = {}): Preview => ({
  ok: true,
  via: "proposal",
  processor: "claude",
  changes: [
    { part: "description" },
    { part: "times" },
    { part: "ingredients", from: 5, to: 6 },
    { part: "steps", from: 7, to: 10 },
    { part: "state" },
  ],
  edited: [],
  compare: {
    description: { before: { kind: "text", text: "Alt." }, after: { kind: "text", text: "Neu mit **Nutella**." } },
    times: {
      before: undefined,
      after: { kind: "text", text: "Aktiv 55 Min. · Gesamt 6 Std. 45 Min." },
    },
    ingredients: {
      before: { kind: "ingredients", groups: [{ ingredients: ["100 g Nutella"] }] },
      after: {
        kind: "ingredients",
        groups: [
          { title: "Nutella-Creme", ingredients: ["100 g Nutella", "50 g Sahne"] },
          { title: "Teig", ingredients: ["200 g Mehl"] },
        ],
      },
    },
    steps: {
      before: { kind: "steps", steps: [{ text: "Backen." }] },
      after: { kind: "steps", steps: [{ title: "Rühren", text: "Alles mischen." }, { text: "Backen." }] },
    },
  },
  ...extra,
});

function open(p: Preview, o: { improve?: boolean } = { improve: true }) {
  const onApply = vi.fn(async () => ({ ok: true }));
  const onDiscard = vi.fn(async () => ({ ok: true }));
  const onCloseView = vi.fn();
  const root = document.createElement("div");
  root.className = "rz-root";
  document.body.appendChild(root);
  void act(() =>
    render(
      h(RefetchModal, {
        r,
        improve: o.improve,
        onDiscard: o.improve ? onDiscard : undefined,
        onPreview: async () => p,
        onApply,
        onCancel: () => undefined,
        onCloseView,
      }),
      root,
    ),
  );
  const button = (text: string) =>
    [...root.querySelectorAll("button")].find((b) => b.textContent?.trim().includes(text)) as HTMLButtonElement;
  const boxes = () => [...root.querySelectorAll<HTMLInputElement>("details.rz-teile input[type=checkbox]")];
  return { root, onApply, onDiscard, onCloseView, button, boxes };
}
const settle = () => act(() => new Promise((res) => setTimeout(res, 0)));

describe("the review dialog of an improvement", () => {
  it("starts with a summary, one main button and the sentence about backup and undo", async () => {
    const t = open(preview());
    await settle();
    expect(t.root.querySelector(".rz-zusammenfassung")?.textContent).toBe(
      "Claude hat verbessert: Beschreibung, Zeiten, Zutaten 5 → 6, Schritte 7 → 10.",
    );
    expect(t.root.textContent).toContain("Die aktuelle Fassung wird gesichert, du kannst rückgängig machen.");
    expect(t.root.querySelector("h2")?.textContent).toBe("Verbesserte Fassung");
    expect(t.button("Übernehmen")).toBeDefined();
    expect(t.button("Später")).toBeDefined();
    expect(t.button("Verbesserung verwerfen")).toBeDefined();
    expect(t.button("Abbrechen")).toBeUndefined();
    // The choice is folded away, nothing raw is shown.
    expect(t.root.querySelector("details.rz-teile")?.hasAttribute("open")).toBe(false);
    expect(t.root.textContent).not.toContain("**");
    expect(t.root.textContent).not.toContain("|");
  });

  it("applies everything with one click: all parts chosen, nothing to skip", async () => {
    const t = open(preview());
    await settle();
    expect(t.boxes().every((b) => b.checked)).toBe(true);
    await act(() => t.button("Übernehmen").click());
    await settle();
    expect(t.onApply).toHaveBeenCalledWith([], []);
    expect(t.onCloseView).toHaveBeenCalled();
  });

  it("'Später' closes without discarding, 'Verbesserung verwerfen' discards", async () => {
    const t = open(preview());
    await settle();
    await act(() => t.button("Später").click());
    expect(t.onCloseView).toHaveBeenCalledTimes(1);
    expect(t.onDiscard).not.toHaveBeenCalled();
    await act(() => t.button("Verbesserung verwerfen").click());
    await settle();
    expect(t.onDiscard).toHaveBeenCalled();
  });

  it("shows before and after readable: times like the key facts, ingredient groups as headings, numbered steps", async () => {
    const t = open(preview());
    await settle();
    const text = (sel: string) => [...t.root.querySelectorAll(sel)].map((e) => e.textContent);
    expect(text(".rz-vn-nachher p")).toContain("Aktiv 55 Min. · Gesamt 6 Std. 45 Min.");
    expect(text(".rz-vn-nachher h5")).toEqual(["Nutella-Creme", "Teig"]);
    expect(text(".rz-vn-nachher ul li")).toContain("200 g Mehl");
    expect(text(".rz-vn-nachher ol li")).toEqual(["Rühren: Alles mischen.", "Backen."]);
    // **bold** is rendered, not shown
    expect(t.root.querySelector(".rz-vn-nachher strong")?.textContent).toBe("Nutella");
    expect(t.root.querySelector(".rz-vn-vorher p.rz-leise")?.textContent).toBe("nichts");
  });

  it("known hand edits are not chosen and say so; choosing one replaces it", async () => {
    const t = open(preview({ edited: ["ingredients"] }));
    await settle();
    const boxes = t.boxes();
    expect(boxes.map((b) => b.checked)).toEqual([true, true, false, true]);
    expect(t.root.textContent).toContain("Von dir bearbeitet, bleibt: Zutaten.");
    expect(t.root.textContent).toContain("von dir bearbeitet, bleibt");
    expect(t.root.textContent).not.toContain("Bei diesem Rezept lässt sich nicht erkennen");
    await act(() => t.button("Übernehmen").click());
    await settle();
    expect(t.onApply).toHaveBeenCalledWith([], ["ingredients"]);
  });

  it("choosing a part with a known edit hands it over as replaced", async () => {
    const t = open(preview({ edited: ["ingredients"] }));
    await settle();
    await act(() => t.boxes()[2].click());
    expect(t.root.textContent).toContain("von dir bearbeitet, wird ersetzt");
    await act(() => t.button("Übernehmen").click());
    await settle();
    expect(t.onApply).toHaveBeenCalledWith(["ingredients"], []);
  });

  it("without a readable fingerprint everything is chosen and the dialog says that edits cannot be detected", async () => {
    const t = open(
      preview({ unknown: true, edited: ["title", "description", "yield", "times", "ingredients", "steps", "tips"] }),
    );
    await settle();
    expect(t.boxes().every((b) => b.checked)).toBe(true);
    expect(t.root.textContent).toContain("lässt sich nicht erkennen, was du selbst bearbeitet hast");
    expect(t.root.textContent).toContain("Rückgängig");
    expect(t.root.textContent).not.toContain("von dir bearbeitet");
    await act(() => t.button("Übernehmen").click());
    await settle();
    expect(t.onApply).toHaveBeenCalledWith(["description", "times", "ingredients", "steps"], []);
  });

  it("with nothing chosen the main button is locked and the dialog says why", async () => {
    const t = open(preview({ changes: [{ part: "title" }], compare: undefined }));
    await settle();
    await act(() => t.boxes()[0].click());
    expect(t.button("Übernehmen").disabled).toBe(true);
    expect(t.root.textContent).toContain("Es ist nichts ausgewählt");
  });

  it("the choice is a labelled group of labelled checkboxes, reachable by keyboard", async () => {
    const t = open(preview());
    await settle();
    expect(t.root.querySelector("details.rz-teile summary")?.textContent).toBe("Teile auswählen");
    expect(t.root.querySelector("fieldset legend")).not.toBeNull();
    for (const b of t.boxes()) expect(b.closest("label")?.textContent?.length).toBeGreaterThan(3);
  });
});

describe("the same list in 'Fetch again'", () => {
  it("keeps 'Abbrechen' and 'Aktualisieren' and shows the same summary and choice", async () => {
    const t = open(preview({ via: "page", processor: undefined, unknown: true }), { improve: false });
    await settle();
    expect(t.button("Abbrechen")).toBeDefined();
    expect(t.button("Aktualisieren")).toBeDefined();
    expect(t.root.querySelector(".rz-zusammenfassung")?.textContent).toContain("Neu gelesen: Beschreibung");
    expect(t.root.querySelector("details.rz-teile")).not.toBeNull();
  });
});
