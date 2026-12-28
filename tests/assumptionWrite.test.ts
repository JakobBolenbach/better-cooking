import { describe, expect, it } from "vitest";
import {
  arrivedNote,
  confirmAssumptions,
  assumptionRead,
  shownImportState,
  withAssumptionPart,
} from "../src/assumptionWrite";
import { assumptionsOf } from "../src/recipeReader";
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
/** The confirmed note, or null with the reason in `lastWhy`. */
let lastWhy: string | undefined;
const confirmText = (t: string, f = DE, seen = fingerprints(t, f.fields).steps): string | null => {
  const r = confirmAssumptions(t, f, seen);
  lastWhy = r.ok ? undefined : r.why;
  return r.ok ? r.text : null;
};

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

  it("leaves a note with assumed steps but without the two fields as it is", () => {
    const t = note('import: fertig\nimport_fehler: ""');
    expect(arrivedNote(t, DE)).toBe(t);
  });
});

describe("the import state as shown", () => {
  it("is partial for a note that says fertig and has open assumption markers", () => {
    expect(shownImportState(note("import: fertig"), DE)).toEqual({
      importState: "teilweise",
      importError: "1 von 3 Schritten angenommen.",
    });
  });

  it("keeps the reasons of others and puts the sentence last", () => {
    expect(shownImportState(note("import: teilweise\nimport_fehler: Mengen fehlen"), DE).importError).toBe(
      "Mengen fehlen 1 von 3 Schritten angenommen.",
    );
  });

  it("is fertig again where the markers are gone and only the plugin's sentence was there", () => {
    const t = note("import: teilweise\nimport_fehler: 1 von 3 Schritten angenommen.", "1. Kneten.\n2. Backen.");
    const shown = shownImportState(t, DE);
    expect(shown).toEqual({ importState: "fertig", importError: undefined });
    expect("importError" in shown).toBe(true);
  });

  it("changes nothing for offen, a note without an import state, an unknown state and a confirmed note", () => {
    for (const t of [note("import: offen"), note("status: ausprobieren"), note("import: wartet")])
      expect(shownImportState(t, DE)).toEqual({});
    const pending = note("import: fertig");
    expect(shownImportState(confirmText(pending)!, DE)).toEqual({});
  });

  it("is what the view of a recipe gets, together with the assumption line", () => {
    const view = assumptionsOf(note("import: fertig"), DE);
    expect(view).toMatchObject({ importState: "teilweise", assumptions: { assumed: 1, total: 3, others: false } });
  });

  it("confirming a note whose state was never written keeps it fertig", () => {
    const next = confirmText(note('import: fertig\nimport_fehler: ""'))!;
    expect(read(next)).toMatchObject({ importState: "fertig", importError: undefined });
  });

  it("a save of the editor that leaves the steps alone writes the state too", () => {
    const t = note('import: fertig\nimport_fehler: ""');
    const d = draftOfText(t, DE.fields);
    const r = applyDraft(t, d, { ...d, title: "Pizza Margherita" }, { format: DE, today: "2026-12-01" });
    expect(r.ok && read(r.text)).toMatchObject({
      importState: "teilweise",
      importError: "1 von 3 Schritten angenommen.",
    });
  });
});

describe("confirmAssumptions", () => {
  it("writes the field with the steps hash and lifts to fertig when only the plugin's sentence was there", () => {
    const pending = withAssumptionPart(note("import: fertig"), DE);
    const next = confirmText(pending, DE)!;
    expect(next).toContain(`${CONFIRM_FIELDS.de}: ${confirmationFieldValue(pending, DE)}`);
    expect(read(next)).toMatchObject({ importState: "fertig", importError: undefined });
    expect(assumptionInfo(next, DE)).toMatchObject({ confirmed: true, pending: false });
    // The markers stay as the record.
    expect(next).toContain("(Annahme: Zeit fehlt)");
  });

  it("stays teilweise when another reason remains, and says so", () => {
    const pending = withAssumptionPart(note("import: teilweise\nimport_fehler: Mengen fehlen"), DE);
    expect(assumptionRead(pending, DE).offer).toMatchObject({ pending: true, othersRemain: true });
    const next = confirmText(pending, DE)!;
    expect(read(next)).toMatchObject({ importState: "teilweise", importError: "Mengen fehlen" });
  });

  it("a teilweise without text is never lifted", () => {
    const next = confirmText(note("import: teilweise"), DE)!;
    expect(read(next).importState).toBe("teilweise");
  });

  it("uses the English field name in an English note and the name a note already has", () => {
    const en = `---\ntype: recipe\nimport: done\n---\n# Pizza\n\n## Ingredients\n- 500 g flour\n\n## Steps\n1. Bake. (Assumption: no time)\n`;
    expect(confirmText(withAssumptionPart(en, EN), EN)).toContain(`${CONFIRM_FIELDS.en}:`);
    const old = withAssumptionPart(note(`import: fertig\n${CONFIRM_FIELDS.en}: "v1;steps:zzzz"`), DE);
    const next = confirmText(old, DE)!;
    expect(next).not.toContain(CONFIRM_FIELDS.de);
    expect(assumptionInfo(next, DE).confirmed).toBe(true);
  });

  it("refuses while the note is running, without assumptions, or when already confirmed", () => {
    expect(confirmText(note("import: offen"), DE)).toBeNull();
    expect(confirmText(note("import: fertig", "1. Kneten."), DE)).toBeNull();
    const done = confirmText(withAssumptionPart(note("import: fertig"), DE), DE)!;
    expect(confirmText(done, DE)).toBeNull();
  });

  it("Undo gives back exactly the note before, and only while the note is what the write made", () => {
    const before = withAssumptionPart(note("import: fertig"), DE);
    const after = confirmText(before, DE)!;
    expect(undoEdit(after, { before, after })).toBe(before);
    expect(undoEdit(`${after}x`, { before, after })).toBeUndefined();
    expect(assumptionInfo(before, DE).pending).toBe(true);
  });
});

describe("an edit after the confirmation follows the read rule", () => {
  const confirmed = (fm = "import: fertig") => {
    const pending = withAssumptionPart(note(fm), DE);
    return confirmText(pending, DE)!;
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

  it("a note edited in a plain editor (the confirm write writes no import_hash) needs a new confirmation", () => {
    const plain = confirmed();
    expect(plain).not.toContain("import_hash");
    const edited = plain.replace("3. Servieren.", "3. Gleich servieren.");
    expect(assumptionInfo(edited, DE)).toMatchObject({ confirmed: false, pending: true });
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

describe("what the page showed", () => {
  const pending = () => withAssumptionPart(note("import: fertig"), DE);
  const shown = (t: string) => fingerprints(t, DE.fields).steps;

  it("confirms when the steps still are those the page showed", () => {
    const t = pending();
    expect(confirmText(t, DE, shown(t))).not.toBeNull();
  });

  it("writes nothing when the steps changed since, and says why", () => {
    const t = pending();
    const seen = shown(t);
    expect(confirmText(t.replace("3. Servieren.", "3. Etwas anderes."), DE, seen)).toBeNull();
    expect(lastWhy).toBe("changed");
  });

  it("says why it does not write: nothing to confirm, running", () => {
    expect(confirmText(note("import: fertig", "1. Kneten."), DE)).toBeNull();
    expect(lastWhy).toBe("nothing");
    expect(confirmText(note("import: offen"), DE)).toBeNull();
    expect(lastWhy).toBe("running");
  });

  it("a note without an import state is no import: no button, no write", () => {
    expect(confirmText(note("status: ausprobieren"), DE)).toBeNull();
    expect(assumptionRead(note("status: ausprobieren"), DE).offer.imported).toBe(false);
  });

  it("a field of another version is never overwritten", () => {
    const t = pending().replace("import: teilweise", `import: teilweise\n${CONFIRM_FIELDS.de}: "v2;steps:abc"`);
    expect(confirmText(t, DE)).toBeNull();
    expect(lastWhy).toBe("foreign");
    expect(confirmText(t.replace(CONFIRM_FIELDS.de, CONFIRM_FIELDS.en), DE)).toBeNull();
  });

  it("a frontmatter that two readers read differently is refused with its own reason", () => {
    const t = pending().replace("\n---\n# Pizza", "\n--- x\n# Pizza");
    expect(confirmText(t, DE)).toBeNull();
    expect(lastWhy).toBe("format");
  });
});

describe("form of the note", () => {
  it("keeps the byte order mark and the CRLF endings", () => {
    const crlf = `\uFEFF${note("import: fertig").replace(/\n/g, "\r\n")}`;
    const next = withAssumptionPart(crlf, DE);
    expect(next.startsWith("\uFEFF---\r\n")).toBe(true);
    expect(next.replace(/\r\n/g, "")).not.toContain("\n");
    const done = confirmText(next, DE)!;
    expect(done.startsWith("\uFEFF")).toBe(true);
    expect(done.replace(/\r\n/g, "")).not.toContain("\n");
    expect(read(done).importState).toBe("fertig");
  });
});

describe("older notes with the legacy marker", () => {
  const legacy = note("import: fertig", "1. Kneten.\n2. Backen. (Annahme)");

  it("count as assumed after the next merge-side write", () => {
    expect(read(withAssumptionPart(legacy, DE))).toMatchObject({
      importState: "teilweise",
      importError: "1 von 2 Schritten angenommen.",
    });
  });

  it("and after the editor saves other steps", () => {
    const d = draftOfText(legacy, DE.fields);
    const draft = { ...d, steps: d.steps.map((s, i) => (i === 0 ? { ...s, text: "Gut kneten." } : s)) };
    const r = applyDraft(legacy, d, draft, { format: DE, today: "2026-12-01" });
    expect(r.ok && read(r.text).importState).toBe("teilweise");
  });
});

describe("a note without a hook (ADR 0011, residual risk)", () => {
  it("a confirmation that matches the steps and arrives without an announced job is not dropped: it hides the warning", () => {
    const base = note("import: fertig");
    const forged = base.replace(
      "import: fertig",
      `import: fertig\n${CONFIRM_FIELDS.de}: ${formatHash({ steps: fingerprints(base, DE.fields).steps })}`,
    );
    // Only `arrivedNote` drops it; nothing calls it for a note whose job was not announced.
    expect(assumptionInfo(forged, DE)).toMatchObject({ confirmed: true, pending: false });
    expect(assumptionInfo(arrivedNote(forged, DE), DE).pending).toBe(true);
  });
});
