// @vitest-environment jsdom
// The assumption line and its button on the recipe page, the link in the import dialog and the explanation page of
// video reading (ADR 0011), in both languages.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { AssumptionLine } from "../src/ui/assumptionLine";
import { RecipeHero } from "../src/ui/recipeHero";
import { RecipePage } from "../src/ui/recipePage";
import { Card } from "../src/ui/overview";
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
  const a = { assumed: 1, total: 3, confirmed: false, others: false, stepsHash: "h" };
  it("says how many steps the import added and offers the button", async () => {
    const onConfirm = vi.fn(() => Promise.resolve(true));
    await act(() => void render(<AssumptionLine a={a} busy={false} onConfirm={onConfirm} />, root));
    expect(root.textContent).toContain("The import added 1 of 3 steps. That step is marked in the recipe.");
    await act(() => button("That's right")!.click());
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("the button waits while an improvement runs and is absent where the host cannot write", async () => {
    await act(() => void render(<AssumptionLine a={a} busy onConfirm={() => Promise.resolve(true)} />, root));
    expect(button("That's right")!.disabled).toBe(true);
    await act(() => void render(<AssumptionLine a={a} busy={false} />, root));
    expect(button("That's right")).toBeUndefined();
  });

  it("says when other reasons keep the recipe partial", async () => {
    await act(
      () =>
        void render(
          <AssumptionLine a={{ ...a, others: true }} busy={false} onConfirm={() => Promise.resolve(true)} />,
          root,
        ),
    );
    expect(root.textContent).toContain("stays “partial” for other reasons");
  });

  it("confirmed: a quiet note and no button", async () => {
    await act(
      () =>
        void render(
          <AssumptionLine a={{ ...a, confirmed: true }} busy={false} onConfirm={() => Promise.resolve(true)} />,
          root,
        ),
    );
    expect(root.textContent).toContain("Added steps confirmed.");
    expect(root.querySelector("button")).toBeNull();
  });

  it("German", async () => {
    setLanguage("de");
    await act(() => void render(<AssumptionLine a={a} busy={false} onConfirm={() => Promise.resolve(true)} />, root));
    expect(root.textContent).toContain(
      "1 von 3 Schritten hat der Import ergänzt. Dieser Schritt ist im Rezept markiert.",
    );
    expect(button("Stimmt so")).toBeDefined();
  });
});

describe("the recipe page header", () => {
  const A = { assumed: 1, total: 3, confirmed: false, others: false, stepsHash: "h" };
  const view = (assumptions?: RecipeView["assumptions"], error = ""): RecipeView => ({
    ...parseRecipe(
      "R/P.md",
      `---\ntyp: rezept\nimport: teilweise\nimport_fehler: ${error}\n---\n# Pizza\n\n## Schritte\n1. Backen. (Annahme)\n`,
      1,
    ),
    imageSrcs: [],
    assumptions,
  });
  const ok = () => Promise.resolve(true);
  const show = (r: RecipeView, onConfirm?: () => Promise<unknown>) =>
    act(
      () =>
        void render(<RecipeHero r={r} faktor={1} onOpen={() => undefined} onConfirmAssumptions={onConfirm} />, root),
    );
  const box = () => root.querySelector(".rz-hinweis-warn")!;

  it("shows nothing about assumptions when there are none", async () => {
    await show(view());
    expect(root.querySelector(".rz-annahmen")).toBeNull();
    expect(button("That's right")).toBeUndefined();
  });

  const page = (r: RecipeView) => {
    const nothing = () => undefined;
    const props = {
      r,
      faktor: 1,
      serving: undefined,
      checked: new Set<string>(),
      onOpen: nothing,
      onConfirmAssumptions: ok,
    } as unknown as Parameters<typeof RecipePage>[0];
    return act(() => void render(<RecipePage {...props} />, root));
  };
  const calm = () => root.querySelector("div.rz-hinweis.rz-annahmen")!;
  const labels = (el: Element) => [...el.querySelectorAll("button")].map((b) => b.textContent);

  it("only added steps: one calm box with the sentence and both buttons, no warning", async () => {
    await show(view(A, "1 von 3 Schritten angenommen."), ok);
    expect(root.querySelector(".rz-hinweis-warn")).toBeNull();
    expect(root.querySelectorAll(".rz-hinweis")).toHaveLength(1);
    expect(calm().textContent).toContain("The import added 1 of 3 steps. That step is marked in the recipe.");
    expect(labels(calm())).toEqual(["Show", "That's right"]);
    expect(root.textContent).not.toContain("angenommen");
  });

  it("the accessible names say what the buttons do, as full phrases", async () => {
    await show(view(A), ok);
    const names = [...calm().querySelectorAll("button")].map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["Show the first added step", "That's right, confirm the added steps"]);
  });

  it("other reasons too: it stays one warning box that holds the reasons, the sentence and both buttons", async () => {
    await show(view({ ...A, others: true }, "Zutaten fehlen 1 von 3 Schritten angenommen."), ok);
    expect(root.querySelectorAll(".rz-hinweis")).toHaveLength(1);
    expect(box().textContent).toContain("Zutaten fehlen");
    expect(box().textContent).toContain("The import added 1 of 3 steps.");
    expect(labels(box())).toEqual(["Show", "That's right"]);
    expect(box().textContent).not.toContain("angenommen");
  });

  it("Show scrolls to the first marked step of the real recipe page and moves the focus there", async () => {
    const r = {
      ...view(A),
      steps: [{ text: "Mix." }, { text: "Bake. (Assumption: no time)" }, { text: "Cool. (Assumption)" }],
    };
    const scrolled: Element[] = [];
    const proto = Element.prototype as { scrollIntoView?: () => void };
    const before = proto.scrollIntoView;
    proto.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    try {
      await page(r);
      await act(() => button("Show")!.click());
      const second = root.querySelectorAll<HTMLElement>(".rz-schritte > .rz-schritt")[1];
      expect(scrolled).toEqual([second]);
      expect(document.activeElement).toBe(second);
      // A tap anywhere ends the ring: on a phone a tap on plain text takes no focus away by itself.
      await act(() => void document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));
      expect(document.activeElement).not.toBe(second);
      expect(second.hasAttribute("tabindex")).toBe(false);
    } finally {
      proto.scrollIntoView = before;
    }
  });

  it("a failed import or an unknown state keeps its own box and words", async () => {
    for (const [importState, words] of [
      ["fehler", "failed"],
      ["kaputt", "kaputt"],
    ]) {
      await show({ ...view(A), importState }, ok);
      expect(root.querySelectorAll(".rz-hinweis")).toHaveLength(1);
      expect(box().textContent).toContain(words);
      expect(box().textContent).toContain("The import added 1 of 3 steps.");
    }
  });

  it("at most one box while an improvement runs or a proposal waits: the quiet line, as before", async () => {
    for (const extra of [
      { improving: { job: { processor: "claude" } as never } },
      { improvement: "ready" as const },
      { improveCard: { proposal: "p", viewable: true } },
    ]) {
      const r = { ...view(A), ...extra };
      await act(
        () =>
          void render(
            <RecipeHero
              r={r}
              faktor={1}
              onOpen={() => undefined}
              improve={"improving" in extra ? undefined : {}}
              onConfirmAssumptions={ok}
            />,
            root,
          ),
      );
      expect([...root.querySelectorAll(".rz-hinweis")].map((b) => b.className)).toHaveLength(1);
      const quiet = root.querySelector(".rz-annahmen")!;
      expect(quiet.classList.contains("rz-leise")).toBe(true);
      expect(quiet.textContent).toContain("The import added 1 of 3 steps.");
      expect(labels(quiet)).toEqual(["Show", "That's right"]);
    }
  });

  it("after That's right the focus is on the confirmed line", async () => {
    const confirm = async () => {
      await show({ ...view({ ...A, confirmed: true }), importState: "fertig" }, ok);
      return true;
    };
    await show(view(A), confirm);
    await act(async () => {
      button("That's right")!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(document.activeElement?.textContent).toBe("Added steps confirmed.");
  });

  it("a confirmed note that is merely opened does not take the focus", async () => {
    await show({ ...view({ ...A, confirmed: true }), importState: "fertig" }, ok);
    expect(document.activeElement).toBe(document.body);
  });

  it("confirmed: the box keeps only the other reasons and a quiet note follows", async () => {
    await show(view({ ...A, confirmed: true, others: true }, "Zutaten fehlen"), ok);
    expect(box().textContent).toContain("Zutaten fehlen");
    expect(box().querySelector("button")).toBeNull();
    expect(root.querySelector(".rz-annahmen")?.textContent).toBe("Added steps confirmed.");
  });

  it("a note that says fertig meanwhile still offers the button, in the calm box", async () => {
    const r = { ...view(A), importState: "fertig" };
    await show(r, ok);
    expect(root.querySelector(".rz-hinweis-warn")).toBeNull();
    expect(root.querySelector(".rz-annahmen button")).not.toBeNull();
  });

  it("the button waits, and says why, while an improvement runs, waits as a proposal or a card", async () => {
    for (const extra of [
      { improving: {} },
      { improvement: "ready" as const },
      { improveCard: { proposal: "p", viewable: true } },
    ]) {
      await show({ ...view(A), ...extra }, ok);
      expect(button("That's right")!.disabled).toBe(true);
      expect(root.textContent).toContain("The improvement is running or waits for you");
    }
  });

  it("the button is locked while the write is on its way", async () => {
    let done: (v: boolean) => void = () => undefined;
    await show(view(A), () => new Promise<boolean>((r) => (done = r)));
    await act(() => button("That's right")!.click());
    expect(button("That's right")!.disabled).toBe(true);
    await act(async () => {
      done(true);
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(button("That's right")!.disabled).toBe(false);
  });
});

describe("the card in the overview", () => {
  const A = { assumed: 1, total: 3, confirmed: false, others: false, stepsHash: "h" };
  const card = async (more: Partial<RecipeView>) => {
    const r: RecipeView = {
      ...parseRecipe("R/P.md", "---\ntyp: rezept\n---\n# Pizza\n", 1),
      imageSrcs: [],
      importState: "teilweise",
      importError: "1 of 3 steps assumed.",
      assumptions: A,
      ...more,
    };
    await act(() => void render(<Card r={r} onClick={() => undefined} />, root));
    return root.querySelector(".rz-karte-marken")!;
  };

  it("only added steps: a calm badge, no warning and no partial import", async () => {
    const badges = await card({});
    expect(badges.querySelector(".rz-marke-ergaenzt")!.textContent).toBe("Steps added");
    expect(badges.querySelector(".rz-marke-import")).toBeNull();
    expect(root.textContent).not.toContain("partial");
  });

  it("another reason or a failed import keeps the warning badge", async () => {
    expect((await card({ assumptions: { ...A, others: true } })).textContent).toContain("Import partial");
    expect((await card({ importState: "fehler" })).textContent).toContain("Import failed");
    expect(root.querySelector(".rz-marke-ergaenzt")).toBeNull();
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

  it("appears for a video post when Claude is set up and opens the explanation", async () => {
    const open = vi.fn();
    await act(() => void render(modal("claude", open), root));
    await type("https://www.instagram.com/reel/ABC123/");
    await act(() => button("How video reading works")!.click());
    expect(open).toHaveBeenCalledOnce();
  });

  it("does not appear for GitHub (its workflow does not watch videos yet)", async () => {
    await act(() => void render(modal("github", vi.fn()), root));
    await type("https://www.instagram.com/reel/ABC123/");
    expect(button("How video reading works")).toBeUndefined();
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
    ["where the result shows up", /recipe page, as a proposal.*applied at once.*undo it.*waits.*new recipe/],
    ["how to confirm", /tap “That's right”/],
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
    ["where the result shows up", /Rezeptseite, als Vorschlag.*sofort übernommen.*rückgängig.*wartet.*neues Rezept/],
    ["how to confirm", /auf „Stimmt so“/],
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

describe("the processor card of the setup", () => {
  it("has the link to the explanation", async () => {
    const { ImportsStep } = await import("../src/ui/setupSteps");
    const { host } = await import("./setupHarness");
    const go = vi.fn();
    await act(
      () =>
        void render(
          <ImportsStep
            host={host({ due: false, way: "processor" })}
            way="processor"
            touched={false}
            onWay={() => undefined}
            onNext={() => undefined}
            onSettings={go}
          />,
          root,
        ),
    );
    await act(() => button("How video reading works")!.click());
    expect(go).toHaveBeenCalledWith("video");
  });
});
