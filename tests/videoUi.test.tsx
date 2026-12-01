// @vitest-environment jsdom
// The assumption line and its button on the recipe page, the link in the import dialog and the explanation page of
// video reading (ADR 0011), in both languages.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { AssumptionLine } from "../src/ui/assumptionLine";
import { RecipeHero } from "../src/ui/recipeHero";
import { ImportModal } from "../src/ui/jobs";
import { VideoHelpPage } from "../src/ui/videoHelp";
import { VIDEO_HELP } from "../src/videoHelp";
import { setLanguage, trIn, type Key, type Lang } from "../src/i18n";
import { parseRecipe } from "../src/parse";
import type { RecipeView } from "../src/types";

Object.assign(window, { activeDocument: document, activeWindow: window });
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
const button = (label: string) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.includes(label));

describe("the assumption line", () => {
  const a = { assumed: 1, total: 3, confirmed: false, others: false };
  it("says n of m steps are assumptions and offers the button", async () => {
    const onConfirm = vi.fn();
    await act(() => void render(<AssumptionLine a={a} busy={false} onConfirm={onConfirm} />, root));
    expect(root.textContent).toContain("1 of 3 steps are assumptions.");
    await act(() => button("Assumptions are right")!.click());
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("the button waits while an improvement runs and is absent where the host cannot write", async () => {
    await act(() => void render(<AssumptionLine a={a} busy onConfirm={() => undefined} />, root));
    expect(button("Assumptions are right")!.disabled).toBe(true);
    await act(() => void render(<AssumptionLine a={a} busy={false} />, root));
    expect(button("Assumptions are right")).toBeUndefined();
  });

  it("says when other reasons keep the recipe partial", async () => {
    await act(() => void render(<AssumptionLine a={{ ...a, others: true }} busy={false} onConfirm={vi.fn()} />, root));
    expect(root.textContent).toContain("stays “partial” for other reasons");
  });

  it("confirmed: a quiet note and no button", async () => {
    await act(
      () => void render(<AssumptionLine a={{ ...a, confirmed: true }} busy={false} onConfirm={vi.fn()} />, root),
    );
    expect(root.textContent).toContain("Assumptions confirmed.");
    expect(root.querySelector("button")).toBeNull();
  });

  it("German", async () => {
    setLanguage("de");
    await act(() => void render(<AssumptionLine a={a} busy={false} onConfirm={vi.fn()} />, root));
    expect(root.textContent).toContain("1 von 3 Schritten sind Annahmen.");
    expect(button("Annahmen stimmen")).toBeDefined();
  });
});

describe("the recipe page header", () => {
  const view = (assumptions?: RecipeView["assumptions"]): RecipeView => ({
    ...parseRecipe(
      "R/P.md",
      "---\ntyp: rezept\nimport: teilweise\n---\n# Pizza\n\n## Schritte\n1. Backen. (Annahme)\n",
      1,
    ),
    imageSrcs: [],
    assumptions,
  });
  const show = (r: RecipeView, onConfirm?: () => void) =>
    act(
      () =>
        void render(<RecipeHero r={r} faktor={1} onOpen={() => undefined} onConfirmAssumptions={onConfirm} />, root),
    );

  it("shows the line only when assumptions are present", async () => {
    await show(view());
    expect(root.querySelector(".rz-annahmen")).toBeNull();
    await show(view({ assumed: 1, total: 1, confirmed: false, others: false }), vi.fn());
    expect(root.querySelector(".rz-annahmen")).not.toBeNull();
  });

  it("an improvement that is running blocks the button", async () => {
    const r = { ...view({ assumed: 1, total: 1, confirmed: false, others: false }), improving: {} };
    await show(r, vi.fn());
    expect(button("Assumptions are right")!.disabled).toBe(true);
  });
});

describe("the link in the import dialog", () => {
  const modal = (processor: "claude" | "github" | null, onVideoHelp?: () => void) => (
    <ImportModal
      recipes={[]}
      jobs={[]}
      processor={processor}
      onImport={() => Promise.resolve({ ok: true })}
      onVideoHelp={onVideoHelp}
      onCloseView={() => undefined}
      onOpenNote={() => undefined}
      actions={{} as never}
    />
  );
  const type = (text: string) =>
    act(() => {
      const area = root.querySelector("textarea")!;
      area.value = text;
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });

  it("appears for a video post when a processor is set up and opens the explanation", async () => {
    const open = vi.fn();
    await act(() => void render(modal("claude", open), root));
    await type("https://www.instagram.com/reel/ABC123/");
    await act(() => button("How video reading works")!.click());
    expect(open).toHaveBeenCalledOnce();
  });

  it("does not appear without a processor or for a recipe website", async () => {
    await act(() => void render(modal(null, vi.fn()), root));
    await type("https://www.instagram.com/reel/ABC123/");
    expect(button("How video reading works")).toBeUndefined();
    await act(() => void render(modal("claude", vi.fn()), root));
    await type("https://www.bbcgoodfood.com/recipes/banana-bread");
    expect(button("How video reading works")).toBeUndefined();
  });
});

/** The checklist of ADR 0011: what each statement must contain, in both languages. */
const CHECKLIST: Record<Lang, [string, RegExp][]> = {
  en: [
    ["what the routine does", /downloads it\. An AI watches it/],
    ["routine", /Claude routine/],
    ["Apify", /Apify account/],
    ["allowed domains", /allowed domains/],
    ["Gemini key as network secret", /Gemini key.*network secret/],
    ["costs", /Per reel: Apify.*Gemini.*Claude quota/],
    ["data flow", /Apify and to Google.*Anthropic.*Faces and voices.*free tier/],
    ["without routine", /No routine/],
    ["without Apify", /No Apify/],
    ["without domains", /Domains not allowed/],
    ["without Gemini", /No Gemini key/],
    ["where the result shows up", /recipe page, as a proposal/],
    ["how to confirm", /Assumptions are right/],
  ],
  de: [
    ["what the routine does", /lädt es herunter\. Eine KI sieht es sich an/],
    ["routine", /Claude-Routine/],
    ["Apify", /Apify-Konto/],
    ["allowed domains", /erlaubten Domains/],
    ["Gemini key as network secret", /Gemini-Schlüssel.*Netzwerk-Secret/],
    ["costs", /Pro Reel: Apify.*Gemini.*Claude-Kontingent/],
    ["data flow", /Apify und an Google.*Anthropic.*Gesichter und Stimmen.*kostenlosen Rahmen/],
    ["without routine", /Keine Routine/],
    ["without Apify", /Kein Apify/],
    ["without domains", /Domains nicht erlaubt/],
    ["without Gemini", /Kein Gemini-Schlüssel/],
    ["where the result shows up", /Rezeptseite, als Vorschlag/],
    ["how to confirm", /Annahmen stimmen/],
  ],
};

describe("the explanation page", () => {
  const keys = (): Key[] => VIDEO_HELP.flatMap((s) => [s.heading, ...(s.text ? [s.text] : []), ...(s.items ?? [])]);

  for (const lang of ["en", "de"] as const) {
    it(`renders every statement of the checklist in ${lang}`, async () => {
      setLanguage(lang);
      await act(() => void render(<VideoHelpPage onBack={() => undefined} />, root));
      const text = root.textContent ?? "";
      for (const [what, pattern] of CHECKLIST[lang]) expect(text, what).toMatch(pattern);
      expect(root.querySelector("h1")?.textContent).toBe(trIn(lang, "videoHelpTitle"));
      expect(root.querySelectorAll("h2")).toHaveLength(VIDEO_HELP.length);
    });

    it(`has a text for every key in ${lang}, short sentences`, () => {
      for (const k of keys()) {
        const t = trIn(lang, k);
        expect(t).not.toBe(k);
        for (const sentence of t.split(/(?<=[.!?])\s+/)) expect(sentence.length, sentence).toBeLessThan(260);
      }
    });
  }

  it("the back arrow calls back", async () => {
    const back = vi.fn();
    await act(() => void render(<VideoHelpPage onBack={back} />, root));
    await act(() => root.querySelector<HTMLButtonElement>(".rz-zurueck, button")!.click());
    expect(back).toHaveBeenCalled();
  });
});
