// Issue #176: a merge writes the fingerprint of every part the note has from the proposal afterwards, also when the note
// had none before, and never an empty "v1".
import { describe, expect, it } from "vitest";
import { planRefetch } from "../src/refetch";
import { fingerprints, PARTS, storedField } from "../src/fingerprint";
import { fingerprintKnown } from "../src/improve";
import { recipeNote } from "../src/recipeNote";
import { parseRecipe } from "../src/parse";
import { DEFAULT_FORMAT } from "../src/noteFormat";
import type { SchemaRecipe } from "../src/schemaorg";

const F = DEFAULT_FORMAT.fields;
const first: SchemaRecipe = {
  title: "Linsensuppe",
  description: "Alt.",
  result: "4 Portionen",
  timeActive: 20,
  timeTotal: 60,
  ingredients: ["250 g rote Linsen", "1 Zwiebel"],
  steps: [{ text: "Alles kochen." }],
  tips: ["Mit Zitrone servieren."],
  images: [],
};
const better: SchemaRecipe = {
  ...first,
  description: "Neu und besser.",
  ingredients: ["250 g rote Linsen", "1 Zwiebel", "1 Möhre"],
  steps: [{ title: "Anschwitzen", text: "Zwiebel dünsten." }, { text: "Alles kochen." }],
  tips: ["Mit Zitrone servieren.", "Hält sich drei Tage."],
};
/** The first version of a processor: written without a fingerprint, "offen". */
const processorNote = (v = "") =>
  recipeNote(first, { source: "https://example.org/x", today: "2026-11-27", format: DEFAULT_FORMAT })
    .replace(/^import_hash:.*\n/m, v)
    .replace(/import: \w+/, "import: offen");
const read = (t: string) => parseRecipe("Rezepte/Linsensuppe.md", t, 0, F);
const o = { format: DEFAULT_FORMAT, today: "2026-11-28", improve: { state: "fertig" as const } };
const complete = (t: string) => {
  const stored = storedField(read(t)).hashes;
  expect(Object.keys(stored).sort()).toEqual([...PARTS].sort());
  expect(stored).toEqual(fingerprints(t, F));
};

describe("the state change a merge lists (#720)", () => {
  it("is none for a state the pages showed already: fertig with assumed steps is shown as partial", () => {
    const assumed = { ...first, steps: [{ text: "Alles kochen. (Annahme: geraten)" }] };
    const text = recipeNote(assumed, { today: "2026-11-27", format: DEFAULT_FORMAT })
      .replace(/import: \w+/, "import: fertig")
      .replace(/import_fehler:.*/, 'import_fehler: ""');
    const p = planRefetch(text, { ...assumed, description: "Neu." }, { ...o, replace: [...PARTS] });
    expect(read(p.text).importState).toBe("teilweise");
    expect(p.changes.map((c) => c.part)).toEqual(["description"]);
  });
});

describe("the fingerprint after merging a proposal", () => {
  it("a note without a fingerprint gets the fingerprint of every part when the user takes all parts", () => {
    const text = processorNote();
    expect(read(text).importHash).toBeUndefined();
    const p = planRefetch(text, better, { ...o, replace: [...PARTS], unknownEdits: true });
    complete(p.text);
    expect(fingerprintKnown(read(p.text))).toBe(true);
  });

  it("a proposal that only changes the state (parts equal) still writes the full fingerprint, not an empty one", () => {
    const text = processorNote();
    const p = planRefetch(text, first, { ...o, replace: [], unknownEdits: true });
    expect(p.text).not.toBe(text);
    expect(read(p.text).importState).toBe("fertig");
    complete(p.text);
  });

  it("an existing 'v1' without parts counts like no fingerprint and is replaced by the full one", () => {
    const text = processorNote('import_hash: "v1"\n');
    expect(fingerprintKnown(read(text))).toBe(false);
    const p = planRefetch(text, better, { ...o, replace: [...PARTS], unknownEdits: true });
    complete(p.text);
  });

  it("a part the user leaves out gets the hash of the proposal's version, so it counts as edited next time", () => {
    const text = processorNote();
    const take = PARTS.filter((x) => x !== "steps");
    const p = planRefetch(text, better, { ...o, replace: take, unknownEdits: true });
    const given = fingerprints(recipeNote(better, { today: "2026-11-28", format: DEFAULT_FORMAT }), F);
    const stored = storedField(read(p.text)).hashes;
    expect(stored.steps).toBe(given.steps);
    expect(stored.ingredients).toBe(fingerprints(p.text, F).ingredients);
    expect(read(p.text).steps).toEqual([{ text: "Alles kochen." }]);
  });

  it("two runs: a part left out is not taken by the next improvement on its own and is marked as edited", () => {
    const first1 = planRefetch(processorNote(), better, {
      ...o,
      replace: PARTS.filter((x) => x !== "steps"),
      unknownEdits: true,
    });
    const next: SchemaRecipe = { ...better, steps: [{ text: "Ganz neu." }], description: "Noch besser." };
    const second = planRefetch(first1.text, next, {
      ...o,
      replace: [],
      unknownEdits: !fingerprintKnown(read(first1.text)),
    });
    expect(second.edited).toEqual(["steps"]);
    expect(second.kept).toEqual(["steps"]);
    expect(read(second.text).steps).toEqual([{ text: "Alles kochen." }]);
    expect(read(second.text).description).toBe("Noch besser.");
  });

  it("a part the source does not give is the note's starting point: no edit at the next run, taken when a later proposal gives it", () => {
    const text = processorNote();
    const noTips: SchemaRecipe = { ...better, tips: undefined };
    const run1 = planRefetch(text, noTips, { ...o, replace: PARTS.filter((x) => x !== "tips"), unknownEdits: true });
    expect(read(run1.text).tips).toEqual(["Mit Zitrone servieren."]);
    expect(storedField(read(run1.text)).hashes.tips).toBe(fingerprints(run1.text, F).tips);
    const later: SchemaRecipe = { ...better, tips: ["Neu."], description: "Wieder neu." };
    const run2 = planRefetch(run1.text, later, { ...o, replace: [] });
    expect(run2.edited).not.toContain("tips");
    expect(read(run2.text).tips).toEqual(["Neu."]);
  });

  it("a part skipped on a note with a fingerprint keeps what was stored", () => {
    const text = recipeNote(first, { source: "https://example.org/x", today: "2026-11-27", format: DEFAULT_FORMAT });
    const p = planRefetch(text, better, { ...o, replace: [], skip: ["ingredients"] });
    expect(read(p.text).ingredients[0].ingredients).toEqual(first.ingredients);
    expect(read(p.text).steps).toHaveLength(2);
    expect(storedField(read(p.text)).hashes.ingredients).toBe(fingerprints(text, F).ingredients);
    expect(p.kept).toEqual(["ingredients"]);
  });

  it("nothing is taken: every part still gets the hash of the source's version, never an empty 'v1'", () => {
    const text = processorNote();
    const other: SchemaRecipe = {
      title: "Anders",
      description: "Ganz anders.",
      result: "1 Topf",
      timeActive: 5,
      timeTotal: 6,
      ingredients: ["1 Ei"],
      steps: [{ text: "Braten." }],
      tips: ["Salzen."],
      images: [],
    };
    const p = planRefetch(text, other, { ...o, replace: [], unknownEdits: true });
    const stored = storedField(read(p.text)).hashes;
    expect(Object.keys(stored).sort()).toEqual([...PARTS].sort());
    expect(planRefetch(p.text, other, { ...o, replace: [] }).edited).toEqual([...PARTS]);
  });

  it("'Fetch again' on a note with an empty 'v1' replaces everything and writes the full fingerprint", () => {
    const text = processorNote('import_hash: "v1"\n');
    const p = planRefetch(text, better, { format: DEFAULT_FORMAT, today: "2026-11-28", replace: [] });
    complete(p.text);
  });
});
