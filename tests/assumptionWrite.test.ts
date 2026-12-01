import { describe, expect, it } from "vitest";
import { arrivedNote, confirmAssumptions, confirmOffer, withAssumptionPart } from "../src/assumptionWrite";
import { assumptionInfo, CONFIRM_FIELDS, confirmationFieldValue } from "../src/assumptionState";
import { closeUnimproved } from "../src/improve";
import { applyDraft, undoEdit } from "../src/recipeEdit";
import { draftOfText } from "../src/recipeDraft";
import { fingerprints, formatHash } from "../src/fingerprint";
import { parseRecipe } from "../src/parse";
import { DEFAULT_FORMAT, FIELD_PRESETS, type NoteFormat } from "../src/noteFormat";

const DE = DEFAULT_FORMAT;
const EN: NoteFormat = { lang: "en", fields: FIELD_PRESETS.en };
const STEPS = "1. Kneten. (Video 0:05)\n2. Backen. (Annahme: Zeit fehlt)\n3. Servieren.";
const note = (fm: string, steps = STEPS) =>
  `---\ntyp: rezept\n${fm}\n---\n# Pizza\n\n## Zutaten\n- 500 g Mehl\n\n## Schritte\n${steps}\n`;
const read = (t: string, f = DE) => parseRecipe("", t, 0, f.fields);

describe("withAssumptionPart", () => {
  it("makes a finished note with assumed steps partial and adds only the plugin's sentence", () => {
    const r = read(withAssumptionPart(note('import: fertig\nimport_fehler: ""'), DE));
    expect(r.importState).toBe("teilweise");
    expect(r.importError).toBe("1 von 3 Schritten angenommen.");
  });

  it("keeps the reasons of the processor and puts the sentence last", () => {
    const r = read(withAssumptionPart(note("import: teilweise\nimport_fehler: Mengen fehlen"), DE));
    expect(r.importError).toBe("Mengen fehlen 1 von 3 Schritten angenommen.");
  });

  it("is idempotent", () => {
    const once = withAssumptionPart(note("import: fertig"), DE);
    expect(withAssumptionPart(once, DE)).toBe(once);
  });

  it("never touches offen", () => {
    const t = note("import: offen");
    expect(withAssumptionPart(t, DE)).toBe(t);
  });

  it("leaves a note without assumptions and without an import state alone", () => {
    const plain = note("import: fertig", "1. Kneten.\n2. Backen.");
    expect(withAssumptionPart(plain, DE)).toBe(plain);
    const none = note("status: ausprobieren");
    expect(withAssumptionPart(none, DE)).toBe(none);
  });

  it("removes the sentence when the assumptions are gone and lifts to fertig only without other reasons", () => {
    const only = note("import: teilweise\nimport_fehler: 1 von 3 Schritten angenommen.", "1. Kneten.\n2. Backen.");
    expect(read(withAssumptionPart(only, DE))).toMatchObject({ importState: "fertig", importError: undefined });
    const other = note(
      "import: teilweise\nimport_fehler: Zutaten fehlen 1 von 3 Schritten angenommen.",
      "1. Kneten.\n2. Backen.",
    );
    expect(read(withAssumptionPart(other, DE))).toMatchObject({
      importState: "teilweise",
      importError: "Zutaten fehlen",
    });
  });

  it("an English note gets the English sentence", () => {
    const t = `---\ntype: recipe\nimport: done\n---\n# Pizza\n\n## Ingredients\n- 500 g flour\n\n## Steps\n1. Bake. (Assumption: no time)\n`;
    expect(read(withAssumptionPart(t, EN), EN).importError).toBe("1 of 1 steps assumed.");
  });
});

describe("a processor note arrives", () => {
  const stolen = (t: string) => formatHash({ steps: fingerprints(t, DE.fields).steps });

  it("drops a confirmation and a fingerprint it brings, so the assumptions are pending again", () => {
    const base = note("import: fertig");
    const forged = base
      .replace("---\n#", `---\n#`)
      .replace("import: fertig", `import: fertig\n${CONFIRM_FIELDS.de}: ${stolen(base)}\nimport_hash: ${stolen(base)}`);
    expect(assumptionInfo(forged, DE).confirmed).toBe(true);
    const arrived = arrivedNote(forged, DE);
    expect(arrived).not.toContain(CONFIRM_FIELDS.de);
    expect(arrived).not.toContain("import_hash");
    expect(assumptionInfo(arrived, DE).pending).toBe(true);
    expect(read(arrived).importState).toBe("teilweise");
  });

  it("leaves a note that needs nothing as it is", () => {
    const t = note("import: fertig", "1. Kneten.\n2. Backen.");
    expect(arrivedNote(t, DE)).toBe(t);
  });
});

describe("confirmAssumptions", () => {
  it("writes the field with the steps hash and lifts to fertig when only the plugin's sentence was there", () => {
    const pending = withAssumptionPart(note("import: fertig"), DE);
    const next = confirmAssumptions(pending, DE)!;
    expect(next).toContain(`${CONFIRM_FIELDS.de}: ${confirmationFieldValue(pending, DE)}`);
    expect(read(next)).toMatchObject({ importState: "fertig", importError: undefined });
    expect(assumptionInfo(next, DE)).toMatchObject({ confirmed: true, pending: false });
    // The markers stay as the record.
    expect(next).toContain("(Annahme: Zeit fehlt)");
  });

  it("stays teilweise when another reason remains, and says so", () => {
    const pending = withAssumptionPart(note("import: teilweise\nimport_fehler: Mengen fehlen"), DE);
    expect(confirmOffer(pending, DE)).toEqual({ pending: true, othersRemain: true });
    const next = confirmAssumptions(pending, DE)!;
    expect(read(next)).toMatchObject({ importState: "teilweise", importError: "Mengen fehlen" });
  });

  it("a teilweise without text is never lifted", () => {
    const next = confirmAssumptions(note("import: teilweise"), DE)!;
    expect(read(next).importState).toBe("teilweise");
  });

  it("uses the English field name in an English note and the name a note already has", () => {
    const en = `---\ntype: recipe\nimport: done\n---\n# Pizza\n\n## Ingredients\n- 500 g flour\n\n## Steps\n1. Bake. (Assumption: no time)\n`;
    expect(confirmAssumptions(withAssumptionPart(en, EN), EN)).toContain(`${CONFIRM_FIELDS.en}:`);
    const old = withAssumptionPart(note(`import: fertig\n${CONFIRM_FIELDS.en}: "v1;steps:zzzz"`), DE);
    const next = confirmAssumptions(old, DE)!;
    expect(next).not.toContain(CONFIRM_FIELDS.de);
    expect(assumptionInfo(next, DE).confirmed).toBe(true);
  });

  it("refuses while the note is running, without assumptions, or when already confirmed", () => {
    expect(confirmAssumptions(note("import: offen"), DE)).toBeNull();
    expect(confirmAssumptions(note("import: fertig", "1. Kneten."), DE)).toBeNull();
    const done = confirmAssumptions(withAssumptionPart(note("import: fertig"), DE), DE)!;
    expect(confirmAssumptions(done, DE)).toBeNull();
  });

  it("Undo gives back exactly the note before, and only while the note is what the write made", () => {
    const before = withAssumptionPart(note("import: fertig"), DE);
    const after = confirmAssumptions(before, DE)!;
    expect(undoEdit(after, { before, after })).toBe(before);
    expect(undoEdit(`${after}x`, { before, after })).toBeUndefined();
    expect(assumptionInfo(before, DE).pending).toBe(true);
  });
});

describe("an edit after the confirmation follows the read rule", () => {
  const confirmed = (fm = "import: fertig") => {
    const pending = withAssumptionPart(note(fm), DE);
    return confirmAssumptions(pending, DE)!;
  };
  const edit = (text: string, step: string, index = 2) => {
    const base = draftOfText(text, DE.fields);
    const draft = { ...base, steps: base.steps.map((s, i) => (i === index ? { ...s, text: step } : s)) };
    const r = applyDraft(text, base, draft, { format: DE, today: "2026-12-01" });
    if (!r.ok) throw new Error("save failed");
    return r.text;
  };

  it("an imported note: the save keeps the fingerprint of the confirmed steps, so the confirmation stays valid", () => {
    const next = edit(confirmed(), "Gleich servieren.");
    expect(next).toContain("import_hash:");
    expect(assumptionInfo(next, DE)).toMatchObject({ confirmed: true, pending: false });
    expect(read(next).importState).toBe("fertig");
  });

  it("a note without import state or job has no fingerprint: an edit of the steps needs a new confirmation", () => {
    const plain = confirmAssumptions(note("status: ausprobieren"), DE)!;
    expect(assumptionInfo(plain, DE).confirmed).toBe(true);
    expect(assumptionInfo(edit(plain, "Gleich servieren."), DE).confirmed).toBe(false);
  });

  it("the save of the editor keeps state and sentence in line with the markers", () => {
    const base = note("import: fertig", "1. Kneten.\n2. Backen.");
    const next = edit(base, "Backen. (Annahme: Dauer)", 1);
    expect(read(next)).toMatchObject({
      importState: "teilweise",
      importError: "1 von 2 Schritten angenommen.",
    });
  });

  it("removing the last assumed marker in the editor lifts the note", () => {
    const base = note(
      "import: teilweise\nimport_fehler: 1 von 1 Schritten angenommen.",
      "1. Kneten.\n2. Backen. (Annahme: Zeit)\n3. Servieren.",
    );
    expect(read(edit(base, "Backen.", 1))).toMatchObject({ importState: "fertig", importError: undefined });
  });
});

describe("closeUnimproved", () => {
  it("a first version with assumed steps ends as teilweise with the plugin's sentence", () => {
    const first = note("import: offen\nauftrag: rz-a-0001", "1. Kneten. (Annahme: geraten)\n2. Backen.");
    const closed = closeUnimproved(first, "rz-a-0001", "Keine Verbesserung.", DE)!;
    expect(read(closed)).toMatchObject({ importState: "teilweise", importError: "1 von 2 Schritten angenommen." });
  });
});
