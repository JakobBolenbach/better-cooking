// The summary, the readable parts and the choice per part of the dialogs for a fresh reading (issue #176).
import { beforeEach, describe, expect, it } from "vitest";
import { setLanguage } from "../src/i18n";
import { parseRecipe } from "../src/parse";
import {
  choiceCall,
  compareMerged,
  compareParts,
  mergeChoice,
  defaultChosen,
  nothingChosen,
  partView,
  summaryText,
  timesText,
} from "../src/changeView";
import type { Change } from "../src/refetch";
import { DEFAULT_FORMAT } from "../src/noteFormat";

const NOTE = `---
typ: rezept
zeit_aktiv: 55
zeit_gesamt: 405
---
# Nutellakuchen

## Zutaten
**Nutella-Creme**
- 100 g Nutella
- 50 g Sahne

**Teig**
- 200 g Mehl

## Schritte
1. **Teig rühren:** Alles **gut** mischen.
2. Backen.

## Tipps
- Kalt servieren.
`;
const read = (t = NOTE) => parseRecipe("R/N.md", t, 0);

describe("summaryText", () => {
  beforeEach(() => setLanguage("de"));
  const changes: Change[] = [
    { part: "description" },
    { part: "times" },
    { part: "ingredients", from: 5, to: 5 },
    { part: "steps", from: 7, to: 10 },
    { part: "tips", from: 2, to: 3 },
    { part: "state" },
  ];
  it("names who improved what, with the new counts of lists", () => {
    expect(summaryText({ changes, via: "proposal", processor: "claude" })).toBe(
      "Claude hat verbessert: Beschreibung, Zeiten, Zutaten, Schritte 7 → 10, Tipps 2 → 3.",
    );
  });
  it("is neutral without a processor, and for a reading of the page or with a hint", () => {
    expect(summaryText({ changes: [{ part: "title" }], via: "proposal" })).toBe(
      "Die verbesserte Fassung ändert: Titel.",
    );
    expect(summaryText({ changes: [{ part: "title" }], via: "page" })).toBe("Neu gelesen: Titel.");
    expect(summaryText({ changes: [{ part: "title" }], via: "ai", feedback: {} })).toBe(
      "Mit deinem Hinweis neu gelesen: Titel.",
    );
  });
  it("names the cover image and says so when only the import state changes", () => {
    expect(summaryText({ changes: [{ part: "image" }], via: "page" })).toBe("Neu gelesen: Titelbild.");
    expect(summaryText({ changes: [{ part: "state" }], via: "proposal", processor: "github" })).toBe(
      "Am Text des Rezepts ändert sich nichts, nur der Importstatus.",
    );
  });
  it("speaks English", () => {
    setLanguage("en");
    expect(summaryText({ changes: [{ part: "steps", from: 7, to: 10 }], via: "proposal", processor: "claude" })).toBe(
      "Claude improved: Steps 7 → 10.",
    );
  });
});

describe("readable parts", () => {
  beforeEach(() => setLanguage("de"));
  it("times as the recipe page words them, not the internal format", () => {
    expect(timesText(read())).toBe("55 Min. Arbeit · 6 Std. 45 Min. gesamt");
    expect(timesText({ timeTotal: 60 })).toBe("1 Std. gesamt");
    expect(partView("times", read())).toEqual({ kind: "text", text: "55 Min. Arbeit · 6 Std. 45 Min. gesamt" });
    expect(partView("times", { ...read(), timeActive: undefined, timeTotal: undefined })).toBeUndefined();
  });
  it("ingredients keep their groups as titles, with no Markdown of the group line", () => {
    const v = partView("ingredients", read());
    expect(v).toEqual({
      kind: "ingredients",
      groups: [
        { title: "Nutella-Creme", ingredients: ["100 g Nutella", "50 g Sahne"] },
        { title: "Teig", ingredients: ["200 g Mehl"] },
      ],
    });
    expect(JSON.stringify(v)).not.toContain("**");
  });
  it("steps have a title and text, tips are a list", () => {
    const steps = partView("steps", read());
    expect(steps).toEqual({
      kind: "steps",
      steps: [{ title: "Teig rühren", text: "Alles **gut** mischen." }, { text: "Backen." }],
    });
    expect(partView("tips", read())).toEqual({ kind: "tips", items: ["Kalt servieren."] });
  });
  it("compares only the changed recipe parts, an empty side is undefined", () => {
    const after = read(NOTE.replace("## Tipps\n- Kalt servieren.\n", ""));
    const c = compareParts(read(), after, [{ part: "tips", from: 1, to: 0 }, { part: "image" }, { part: "state" }]);
    expect(Object.keys(c)).toEqual(["tips"]);
    expect(c.tips).toEqual({ before: { kind: "tips", items: ["Kalt servieren."] }, after: undefined });
  });
});

describe("after, from the planned merge", () => {
  beforeEach(() => setLanguage("de"));
  it("takes times from the merged note, so a time the source did not give stays complete", () => {
    const full = NOTE.replace("zeit_aktiv: 55", "zeit_aktiv: 30");
    const c = compareMerged(read(), full, [{ part: "times" }], DEFAULT_FORMAT.fields);
    expect(c.times?.after).toEqual({ kind: "text", text: "30 Min. Arbeit · 6 Std. 45 Min. gesamt" });
  });
  it("says when the lines of ingredients under the steps are dropped or assigned anew", () => {
    const withItems = NOTE.replace(
      "1. **Teig rühren:** Alles **gut** mischen.",
      "1. **Teig rühren:** Alles **gut** mischen.\n   - Zutaten: 100 g Nutella",
    );
    const before = read(withItems);
    expect(before.steps[0].ingredients).toBeDefined();
    const dropped = compareMerged(before, NOTE, [{ part: "steps", from: 2, to: 2 }], DEFAULT_FORMAT.fields);
    expect(dropped.steps?.stepItems).toBe(true);
    const same = compareMerged(before, withItems, [{ part: "steps", from: 2, to: 2 }], DEFAULT_FORMAT.fields);
    expect(same.steps?.stepItems).toBeUndefined();
    const none = compareMerged(read(), NOTE, [{ part: "steps", from: 2, to: 2 }], DEFAULT_FORMAT.fields);
    expect(none.steps?.stepItems).toBeUndefined();
  });
});

describe("the choice after a new reading", () => {
  const next = {
    changes: [{ part: "title" }, { part: "steps" }, { part: "tips" }] as Change[],
    edited: ["tips" as const],
  };
  it("keeps what was chosen for parts offered again, defaults new ones, drops gone ones", () => {
    expect(mergeChoice({ offered: ["title", "steps", "yield"], chosen: ["title", "yield"], mine: [] }, next)).toEqual([
      "title",
    ]);
    expect(mergeChoice({ offered: ["title"], chosen: [], mine: [] }, next)).toEqual(["steps"]);
    expect(mergeChoice({ offered: [], chosen: [], mine: [] }, next)).toEqual(["title", "steps"]);
  });
  it("a part that became the user's own meanwhile is not chosen, even if it was before", () => {
    const edited = { ...next, edited: ["tips" as const, "steps" as const] };
    expect(
      mergeChoice({ offered: ["title", "steps", "tips"], chosen: ["title", "steps"], mine: ["tips"] }, edited),
    ).toEqual(["title"]);
    // one that was the user's own before keeps the user's choice
    expect(mergeChoice({ offered: ["title", "tips"], chosen: ["title", "tips"], mine: ["tips"] }, edited)).toEqual([
      "title",
      "tips",
    ]);
  });
});

describe("the choice per part", () => {
  const changes: Change[] = [{ part: "title" }, { part: "ingredients", from: 3, to: 4 }, { part: "image" }];
  it("known hand edits are not chosen by default, the rest is", () => {
    const p = { changes, edited: ["ingredients" as const] };
    expect(defaultChosen(p)).toEqual(["title"]);
    expect(choiceCall(p, ["title"])).toEqual({ replace: [], skip: ["ingredients"] });
    expect(choiceCall(p, ["title", "ingredients"])).toEqual({ replace: ["ingredients"], skip: [] });
  });
  it("without a readable fingerprint everything is chosen and nothing counts as the user's", () => {
    const p = { changes, edited: ["title", "ingredients", "steps"] as const, unknown: true };
    expect(defaultChosen(p)).toEqual(["title", "ingredients"]);
    expect(choiceCall(p, ["title", "ingredients"])).toEqual({ replace: ["title", "ingredients"], skip: [] });
    expect(choiceCall(p, ["title"])).toEqual({ replace: ["title"], skip: ["ingredients"] });
  });
  it("nothing is written only when every change is a recipe part and none is chosen", () => {
    expect(nothingChosen([{ part: "title" }], [])).toBe(true);
    expect(nothingChosen([{ part: "title" }], ["title"])).toBe(false);
    expect(nothingChosen([{ part: "title" }, { part: "image" }], [])).toBe(false);
    expect(nothingChosen([], [])).toBe(false);
  });
});
