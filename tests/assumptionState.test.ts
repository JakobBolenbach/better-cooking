import { describe, expect, it } from "vitest";
import {
  assumptionInfo,
  assumptionResult,
  assumptionSentence,
  firstAssumedStep,
  confirmationFieldValue,
  dropForeignConfirmation,
  hasAssumptionSentence,
  withAssumptionSentence,
  withoutAssumptionSentence,
} from "../src/assumptionState";
import { fingerprints, formatHash } from "../src/fingerprint";
import { readersAgree } from "../src/noteText";
import { DEFAULT_FORMAT, FIELD_PRESETS, type NoteFormat } from "../src/noteFormat";

const EN: NoteFormat = { lang: "en", fields: FIELD_PRESETS.en };
const DE = DEFAULT_FORMAT;

const STEPS_DE = [
  "1. **Kneten:** Teig kneten. (Video 0:05)",
  "2. **Backen:** 10 Minuten backen. (Annahme: Zeit fehlt)",
  "3. **Servieren:** Anrichten. (Annahme)",
].join("\n");

const note = (fm: string, steps = STEPS_DE, h = "Schritte", i = "Zutaten") =>
  `---\ntyp: rezept\n${fm}\n---\n# Pizza\n\n## ${i}\n- 500 g Mehl\n\n## ${h}\n${steps}\n`;

const stepsHash = (text: string, f = DE) => fingerprints(text, f.fields).steps;

describe("assumptionInfo", () => {
  it("counts assumed of all steps by the markers, legacy marker included", () => {
    const i = assumptionInfo(note("import: teilweise"), DE);
    expect(i).toMatchObject({ total: 3, assumed: 2, present: true, confirmed: false, pending: true });
    expect(i.sentence).toBe("2 von 3 Schritten angenommen.");
  });

  it("the English note: marker, heading and sentence", () => {
    const steps = "1. Knead. (Video 0:05)\n2. Bake. (Assumption: no time given)\n3. Serve.";
    const i = assumptionInfo(note("import: partial", steps, "Steps", "Ingredients"), EN);
    expect(i).toMatchObject({ total: 3, assumed: 1, pending: true });
    expect(i.sentence).toBe("1 of 3 steps assumed.");
  });

  it("a note without assumptions", () => {
    const i = assumptionInfo(note("import: fertig", "1. Kneten. (Video 0:05)\n2. Backen. (Video 0:30)"), DE);
    expect(i).toMatchObject({ total: 2, assumed: 0, present: false, confirmed: false, pending: false, sentence: "" });
  });

  it("a video marker in a step with an assumption marker does not make it seen", () => {
    expect(assumptionInfo(note("", "1. A (Video 0:01) (Annahme: x)"), DE).assumed).toBe(1);
  });

  it("an empty note is no problem", () => {
    expect(assumptionInfo("", DE)).toMatchObject({ total: 0, present: false, pending: false });
    expect(assumptionInfo("---\n---\n", DE).present).toBe(false);
  });

  describe("confirmation (read rule)", () => {
    const base = note("import: teilweise");
    const h = stepsHash(base);

    it("valid if the field holds the steps hash of the current text (German and English name)", () => {
      expect(assumptionInfo(note(`annahmen_bestaetigt: "v1;steps:${h}"`), DE)).toMatchObject({
        confirmed: true,
        pending: false,
      });
      const en = note(`assumptions_confirmed: "v1;steps:${h}"`);
      expect(assumptionInfo(en, DE).confirmed).toBe(true);
    });

    it("the value without quotes is read too", () => {
      expect(assumptionInfo(note(`annahmen_bestaetigt: v1;steps:${h}`), DE).confirmed).toBe(true);
    });

    it("valid through import_hash after a hand edit of the steps", () => {
      const edited = note(
        `annahmen_bestaetigt: "v1;steps:${h}"\nimport_hash: "v1;steps:${h}"`,
        `${STEPS_DE}\n4. Neu.\n`,
      );
      expect(stepsHash(edited)).not.toBe(h);
      expect(assumptionInfo(edited, DE)).toMatchObject({ confirmed: true });
    });

    it("invalid after an edit if import_hash does not hold the confirmed steps hash (a merge replaced them)", () => {
      const merged = note(
        `annahmen_bestaetigt: "v1;steps:${h}"\nimport_hash: "v1;steps:other"`,
        `${STEPS_DE}\n4. Neu.\n`,
      );
      expect(assumptionInfo(merged, DE)).toMatchObject({ confirmed: false, pending: true });
      const noHash = note(`annahmen_bestaetigt: "v1;steps:${h}"`, `${STEPS_DE}\n4. Neu.\n`);
      expect(assumptionInfo(noHash, DE).confirmed).toBe(false);
    });

    it("an unknown version, a broken value, other parts only or no entry is invalid", () => {
      for (const v of [
        `"v2;steps:${h}"`,
        `"v1;title:${h}"`,
        '"v1"',
        "yes",
        "true",
        '"v1;steps:"',
        '"v1;steps:a;steps:b"',
        "[]",
      ])
        expect(assumptionInfo(note(`annahmen_bestaetigt: ${v}`), DE).confirmed).toBe(false);
    });

    it("a copied field of another note does not match", () => {
      expect(assumptionInfo(note('annahmen_bestaetigt: "v1;steps:zzzz"'), DE).confirmed).toBe(false);
    });

    it("a field in a note without assumptions is stale and harmless", () => {
      const t = note(`annahmen_bestaetigt: "v1;steps:x"`, "1. Kneten.");
      expect(assumptionInfo(t, DE)).toMatchObject({ present: false, confirmed: false, pending: false });
    });

    it("confirmationFieldValue is what a confirmation writes and it is valid", () => {
      const v = confirmationFieldValue(base, DE);
      expect(v).toBe(formatHash({ steps: h }));
      expect(assumptionInfo(note(`annahmen_bestaetigt: ${v}`), DE).confirmed).toBe(true);
    });
  });
});

describe("the plugin's sentence", () => {
  it("is added last and removed again, in both languages and with any numbers", () => {
    expect(assumptionSentence("de", 2, 5)).toBe("2 von 5 Schritten angenommen.");
    expect(assumptionSentence("en", 2, 5)).toBe("2 of 5 steps assumed.");
    expect(withAssumptionSentence("Zu lang, gekürzt: Zutaten.", "2 von 5 Schritten angenommen.")).toBe(
      "Zu lang, gekürzt: Zutaten. 2 von 5 Schritten angenommen.",
    );
    expect(withAssumptionSentence("", "1 of 2 steps assumed.")).toBe("1 of 2 steps assumed.");
    expect(withoutAssumptionSentence("Zu lang. 2 von 5 Schritten angenommen.")).toBe("Zu lang.");
    expect(withoutAssumptionSentence("3 of 9 steps assumed. Too long.")).toBe("Too long.");
    expect(withoutAssumptionSentence("2 von 5 Schritten angenommen.")).toBe("");
  });

  it("replaces an older sentence of the plugin instead of piling up, also from the other language", () => {
    expect(withAssumptionSentence("Grund. 1 of 5 steps assumed.", "2 von 5 Schritten angenommen.")).toBe(
      "Grund. 2 von 5 Schritten angenommen.",
    );
  });

  it("leaves everything that is not exactly the sentence, with its period", () => {
    for (const s of [
      "Der Prozessor: 2 von 5 Zutaten fehlen.",
      "Grund: 2 von 5 Schritten sind unklar.",
      "12345 von 5 Schritten angenommen.",
      "about 2 of 5 steps assumed later",
      "2 of 5 steps assumed",
      "2 von 5 Schritten angenommen",
      "x2 von 5 Schritten angenommen.",
      "(2 of 5 steps assumed.)",
      "2 of 5 steps assumed.x",
    ]) {
      expect(hasAssumptionSentence(s), s).toBe(false);
      expect(withoutAssumptionSentence(s), s).toBe(s);
    }
    expect(withoutAssumptionSentence("Zu lang. 2 von 5 Schritten angenommen. Noch was.")).toBe("Zu lang. Noch was.");
    expect(withoutAssumptionSentence("1 of 2 steps assumed. 1 of 2 steps assumed.")).toBe("");
    expect(withoutAssumptionSentence("2 of 5 steps assumed.")).toBe("");
  });

  it("hostile reason lines do not throw and stay cheap", () => {
    const evil = "9 ".repeat(50000) + " von " + "9".repeat(50000);
    const t0 = Date.now();
    withoutAssumptionSentence(evil);
    hasAssumptionSentence(evil);
    expect(Date.now() - t0).toBeLessThan(500);
  });
});

describe("assumptionResult", () => {
  const pending = assumptionInfo(note("import: fertig"), DE);
  const confirmed = assumptionInfo(note(`annahmen_bestaetigt: ${confirmationFieldValue(note(""), DE)}`), DE);
  const none = assumptionInfo(note("", "1. Kneten."), DE);

  it("pending assumptions: at least teilweise and the sentence in the reason", () => {
    expect(assumptionResult("fertig", "", pending)).toEqual({
      state: "teilweise",
      error: "2 von 3 Schritten angenommen.",
    });
    expect(assumptionResult("teilweise", "Zu lang.", pending)).toEqual({
      state: "teilweise",
      error: "Zu lang. 2 von 3 Schritten angenommen.",
    });
  });

  it("fehler stays fehler, offen is never touched", () => {
    expect(assumptionResult("fehler", "Kaputt.", pending).state).toBe("fehler");
    expect(assumptionResult("offen", "", pending)).toEqual({ state: "offen", error: "" });
    expect(assumptionResult("offen", "2 von 3 Schritten angenommen.", none)).toEqual({
      state: "offen",
      error: "2 von 3 Schritten angenommen.",
    });
    expect(assumptionResult(undefined, "x", pending)).toEqual({ state: undefined, error: "x" });
  });

  it("an updated count replaces the sentence, it does not repeat", () => {
    expect(assumptionResult("teilweise", "1 von 3 Schritten angenommen.", pending).error).toBe(
      "2 von 3 Schritten angenommen.",
    );
  });

  it("confirmed: the sentence goes, fertig only if no other reason remains", () => {
    expect(confirmed.confirmed).toBe(true);
    expect(assumptionResult("teilweise", "2 von 3 Schritten angenommen.", confirmed)).toEqual({
      state: "fertig",
      error: "",
    });
    expect(assumptionResult("teilweise", "Zu lang. 2 von 3 Schritten angenommen.", confirmed)).toEqual({
      state: "teilweise",
      error: "Zu lang.",
    });
    expect(assumptionResult("fehler", "2 von 3 Schritten angenommen.", confirmed).state).toBe("fehler");
  });

  it("a textless teilweise (an old note, other causes possible) is not lifted, not even by a confirmation", () => {
    expect(assumptionResult("teilweise", "", confirmed)).toEqual({ state: "teilweise", error: "" });
    expect(assumptionResult("teilweise", "Zu lang.", confirmed)).toEqual({ state: "teilweise", error: "Zu lang." });
  });

  it("no sentence before and nothing confirmed: nothing is lifted and nothing is changed", () => {
    expect(assumptionResult("teilweise", "Zu lang.", none)).toEqual({ state: "teilweise", error: "Zu lang." });
    expect(assumptionResult("fertig", "", none)).toEqual({ state: "fertig", error: "" });
  });

  it("markers edited out: the old sentence goes and the state is lifted", () => {
    expect(assumptionResult("teilweise", "1 of 4 steps assumed.", none)).toEqual({ state: "fertig", error: "" });
  });
});

describe("dropForeignConfirmation", () => {
  const FM = 'annahmen_bestaetigt: "v1;steps:abc"\nimport_hash: "v1;steps:abc;title:x"';

  it("removes the confirmation and the fingerprint (both field names) and keeps everything else", () => {
    const text = note(`import: teilweise\n${FM}\nassumptions_confirmed: "v1;steps:abc"\nstatus: x`);
    const out = dropForeignConfirmation(text);
    expect(out).not.toMatch(/annahmen_bestaetigt|assumptions_confirmed|import_hash/);
    expect(out).toContain("import: teilweise");
    expect(out).toContain("status: x");
    expect(out.split("## Schritte")[1]).toBe(text.split("## Schritte")[1]);
    expect(assumptionInfo(out, DE).confirmed).toBe(false);
  });

  it("also the own name of the fingerprint field, with continuation lines", () => {
    const text = note('mein_hash: "v1;steps:abc"\nannahmen_bestaetigt:\n  - a\nimport: teilweise');
    const out = dropForeignConfirmation(text, "mein_hash");
    expect(out).not.toMatch(/mein_hash|annahmen_bestaetigt| {2}- a/);
    expect(out).toContain("import: teilweise");
  });

  it("a note without the fields, without frontmatter or with CRLF is handled", () => {
    const plain = note("import: teilweise");
    expect(dropForeignConfirmation(plain)).toBe(plain);
    expect(dropForeignConfirmation("# Nur Text")).toBe("# Nur Text");
    const crlf = note(FM).replace(/\n/g, "\r\n");
    expect(dropForeignConfirmation(crlf)).not.toMatch(/import_hash/);
    expect(dropForeignConfirmation(crlf)).toContain("\r\n");
  });

  it("keeps skipping a block value with blank lines, and keeps the blank line before the next key", () => {
    const text = note("import_hash: |\n  v1;steps:abc\n\n  more\n\nimport: teilweise\nstatus: x");
    const out = dropForeignConfirmation(text);
    expect(out).not.toMatch(/import_hash|v1;steps|more/);
    expect(out).toContain("\n\nimport: teilweise\nstatus: x");
  });

  it("serves the lenient reader too: a closing line like '--- ' hides nothing", () => {
    const text = `---\ntyp: rezept\nimport: teilweise\nannahmen_bestaetigt: "v1;steps:abc"\n--- \nimport_hash: "v1;steps:abc"\n---\n# Pizza\n\n## Schritte\n1. A. (Annahme)\n`;
    expect(readersAgree(text)).toBe(false);
    const out = dropForeignConfirmation(text);
    expect(out).not.toMatch(/annahmen_bestaetigt/);
    expect(out).toContain("import: teilweise");
    expect(out).toContain("1. A. (Annahme)");
    // The strict reader's block is not cut a second time: the line after the lenient end stays.
    expect(out).toContain("import_hash");
  });
});

describe("readers that disagree", () => {
  it("make a confirmation invalid", () => {
    const base = note("import: teilweise");
    const h = stepsHash(base);
    const ok = note(`annahmen_bestaetigt: "v1;steps:${h}"`);
    expect(assumptionInfo(ok, DE).confirmed).toBe(true);
    const odd = ok.replace("\n---\n# Pizza", "\n--- \n# Pizza");
    expect(readersAgree(odd)).toBe(false);
    expect(assumptionInfo(odd, DE).confirmed).toBe(false);
  });
});

describe("firstAssumedStep", () => {
  it("finds the first step with an assumption marker, legacy marker and reason included", () => {
    const steps = [
      { text: "Knead. (Video 0:05)" },
      { text: "Bake. (Assumption: no time)" },
      { text: "Cool. (Annahme)" },
    ];
    expect(firstAssumedStep(steps)).toBe(1);
    expect(firstAssumedStep([{ text: "Cool. (Annahme)" }])).toBe(0);
  });

  it("is -1 without a marked step", () => {
    expect(firstAssumedStep([])).toBe(-1);
    expect(firstAssumedStep([{ text: "Knead." }])).toBe(-1);
  });
});
