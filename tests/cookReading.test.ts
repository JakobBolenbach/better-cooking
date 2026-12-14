// The text and the chips of "What can I cook?" (#600): taking a chip away, carrying the AI's reading over a change of
// the text, and letting a chip that was taken away come back when it is typed again.
import { describe, expect, it } from "vitest";
import {
  carryReading,
  activeRemoved,
  isFreshText,
  putBack,
  readingCounts,
  withEntry,
  takeAway,
  takeOutOfText,
  type RemovedMap,
} from "../src/cookReading";
import { readingKey } from "../src/haveCompare";
import { haveItems } from "../src/haveText";

describe("takeOutOfText", () => {
  it("takes the last, the first and a middle entry out with one separator", () => {
    expect(takeOutOfText("Paprika, Tomaten", "Tomaten")).toBe("Paprika");
    expect(takeOutOfText("Tomaten, Paprika", "Tomaten")).toBe("Paprika");
    expect(takeOutOfText("Paprika, Tomaten, Eier", "Tomaten")).toBe("Paprika, Eier");
  });
  it("finds a typed plural for the singular of the AI, and ignores the case", () => {
    expect(takeOutOfText("Paprika, Tomaten, Eier", "Tomate")).toBe("Paprika, Eier");
    expect(takeOutOfText("paprika, TOMATEN.", "Tomate")).toBe("paprika");
    expect(takeOutOfText("Tomaten, Eier, tomaten", "Tomaten")).toBe("Eier");
  });
  it("works for lists with new lines and semicolons and keeps the line structure", () => {
    expect(takeOutOfText("Paprika\nTomaten\nEier", "Tomaten")).toBe("Paprika\nEier");
    expect(takeOutOfText("Paprika\nTomaten", "Tomaten")).toBe("Paprika");
    expect(takeOutOfText("Tomaten\nPaprika\n", "Tomaten")).toBe("Paprika\n");
    expect(takeOutOfText("Paprika; Tomaten; Eier", "Tomaten")).toBe("Paprika; Eier");
    expect(takeOutOfText("Paprika, Tomaten\nEier", "Tomaten")).toBe("Paprika\nEier");
    expect(takeOutOfText("Paprika\nTomaten, Eier", "Tomaten")).toBe("Paprika\nEier");
  });
  it("leaves no empty line behind at the start", () => {
    expect(takeOutOfText("Tomaten\n\nPaprika", "Tomaten")).toBe("Paprika");
    expect(takeOutOfText("Tomaten, \nPaprika", "Tomaten")).toBe("Paprika");
  });
  it("does not double an empty line in the middle", () => {
    expect(takeOutOfText("Paprika\n\nTomaten\n\nEier", "Tomaten")).toBe("Paprika\n\nEier");
  });
  it("counts a list marker as part of the entry", () => {
    expect(takeOutOfText("- Paprika\n- Tomaten\n- Eier", "Tomaten")).toBe("- Paprika\n- Eier");
    expect(takeOutOfText("1. Paprika\n2. Tomaten", "Tomaten")).toBe("1. Paprika");
    expect(takeOutOfText("* Tomaten\n* Eier", "Tomaten")).toBe("* Eier");
  });
  it("gives an empty text when it was the only entry", () => {
    expect(takeOutOfText("Tomaten", "tomaten")).toBe("");
  });
  it("is null when the name is no entry of its own", () => {
    expect(takeOutOfText("I have tomatoes and cream", "cream")).toBeNull();
    expect(takeOutOfText("Paprika, Tomatenmark", "Tomaten")).toBeNull();
    expect(takeOutOfText("Paprika", " ")).toBeNull();
  });
});

describe("takeAway", () => {
  it("marks the name as taken away and takes the entry out", () => {
    const r = takeAway("Paprika, Tomaten", new Map(), "Tomate");
    expect(r.text).toBe("Paprika");
    expect([...r.removed]).toEqual([[readingKey("Tomate"), { name: "Tomate", base: 0, entry: "Tomaten" }]]);
  });
  it("marks the name also when the text has no such entry", () => {
    const r = takeAway("I have cream", new Map(), "cream");
    expect(r.text).toBe("I have cream");
    expect(r.removed.size).toBe(1);
  });
  it("keeps working when the name is also in a sentence of the text", () => {
    const r = takeAway("Tomaten, Nudeln, ich habe noch Tomaten", new Map(), "Tomaten");
    expect(r.text).toBe("Nudeln, ich habe noch Tomaten");
    expect(r.removed.get(readingKey("Tomaten"))?.base).toBe(1);
    expect(away(r.removed, r.text)).toBe(true);
    expect(away(r.removed, `${r.text}, Tomaten`)).toBe(false);
  });
});

describe("carryReading", () => {
  const r = haveItems;
  it("is the AI's list for the same reading", () => {
    expect(carryReading(["Tomate", "Ei"], r("Tomaten, Eier"), r("Tomaten, Eier"))).toEqual(["Tomate", "Ei"]);
  });
  it("adds what is new in the plugin's reading and drops what is gone from the old one", () => {
    expect(carryReading(["Tomate", "Ei"], r("Tomaten, Eier"), r("Tomaten, Eier, Butter"))).toEqual([
      "Tomate",
      "Ei",
      "Butter",
    ]);
    expect(carryReading(["Tomate", "Ei"], r("Tomaten, Eier"), r("Tomaten"))).toEqual(["Tomate"]);
  });
  it("keeps what only the AI read", () => {
    expect(carryReading(["Schinken"], r("ein Rest vom Mittag, Eier"), r("ein Rest vom Mittag, Eier, Butter"))).toEqual([
      "Schinken",
      "Butter",
    ]);
  });
  it("adds no name twice", () => {
    expect(carryReading(["Butter"], r("Eier"), r("Eier, Butter"))).toEqual(["Butter"]);
  });
});

const away = (r: RemovedMap, text: string) => activeRemoved(r, readingCounts(text)).size === 1;

describe("readingCounts (#609)", () => {
  const n = (text: string, name: string) => readingCounts(text).get(readingKey(name)) ?? 0;
  it("counts what the plugin reads, not de-duplicated, singular and plural alike", () => {
    expect(n("Tomaten und Pilze", "Pilz")).toBe(1);
    expect(n("Pilze, Pilz und Pilzen", "Pilz")).toBe(3);
  });
  it("does not count a negated, needed or gone name, a longer name or a half typed one", () => {
    expect(n("Eier. Keine Pilze mehr", "Pilz")).toBe(0);
    expect(n("Ich brauche Pilze", "Pilz")).toBe(0);
    expect(n("Eier, Buttermilch", "Butter")).toBe(0);
    expect(n("Eier, Pil", "Pilz")).toBe(0);
    expect(n("peanut butter, coconut milk", "butter")).toBe(0);
    expect(n("peanut butter, coconut milk", "milk")).toBe(0);
    expect(n("saure Sahne", "Sahne")).toBe(0);
  });
});

describe("activeRemoved (#609)", () => {
  it("brings a name back when it is typed again, also inside a sentence", () => {
    const r = takeAway("Pilze", new Map(), "Pilz");
    expect(r.text).toBe("");
    expect(away(r.removed, "")).toBe(true);
    expect(away(r.removed, "Tomaten und Pilze")).toBe(false);
    expect(away(r.removed, "Eier, Pilzen")).toBe(false);
  });
  it("keeps a name away that stands in a sentence which stays, until it is typed once more", () => {
    const r = takeAway("Ich habe Pilze und Tomaten", new Map(), "Pilz");
    expect(r.text).toBe("Ich habe Pilze und Tomaten");
    expect(r.removed.get(readingKey("Pilz"))?.base).toBe(1);
    expect(away(r.removed, r.text)).toBe(true);
    expect(away(r.removed, `${r.text}, Pilze`)).toBe(false);
  });
  it("is not released by a text that is changed on the way (the baseline never falls)", () => {
    const r = takeAway("Ich habe Pilze und Tomaten", new Map(), "Pilz").removed;
    for (const t of [
      "Ich habe P und Tomaten",
      "Ich habe Pilz und Tomaten",
      "Ich habe fPilze und Tomaten",
      "Ich habe und Tomaten",
    ])
      expect(away(r, t)).toBe(true);
    // Deleted and typed again: the same sentence again does not bring it back.
    expect(away(r, "Ich habe Pilze und Tomaten")).toBe(true);
  });
  it("keeps a name away for a compound typed character by character", () => {
    const butter = takeAway("Eier", new Map(), "Butter").removed;
    for (const t of ["Eier, B", "Eier, Butterm", "Eier, Buttermilch", "Eier, "]) expect(away(butter, t)).toBe(true);
    expect(away(butter, "Eier, Butter")).toBe(false);
  });
  it("keeps a name away in a negation or a longer name", () => {
    const r = takeAway("Pilze", new Map(), "Pilz").removed;
    expect(away(r, "Eier. Keine Pilze mehr")).toBe(true);
    const butter = takeAway("Butter", new Map(), "butter").removed;
    expect(away(butter, "peanut butter")).toBe(true);
    const sahne = takeAway("Sahne", new Map(), "Sahne").removed;
    expect(away(sahne, "saure Sahne")).toBe(true);
  });
  it("works for a name of two words", () => {
    const r = takeAway("saure Sahne, Eier", new Map(), "saure Sahne");
    expect(r.text).toBe("Eier");
    expect(away(r.removed, "Eier")).toBe(true);
    expect(away(r.removed, "Eier mit saurer Sahne")).toBe(true);
    expect(away(r.removed, "Eier, saure Sahne")).toBe(false);
  });
});

describe("withEntry and putBack (#609)", () => {
  it("puts an entry on a line of its own, in the style of a marked list", () => {
    expect(withEntry("Tomaten", "Pilze")).toBe("Tomaten\nPilze");
    expect(withEntry("Tomaten, Eier,  ", "Pilze")).toBe("Tomaten, Eier,\nPilze");
    expect(withEntry("Tomaten\nEier\n\n", "Pilze")).toBe("Tomaten\nEier\nPilze");
    expect(withEntry("- Tomaten\n- Eier", "Pilze")).toBe("- Tomaten\n- Eier\n- Pilze");
    expect(withEntry("* Tomaten", "Pilze")).toBe("* Tomaten\n* Pilze");
    expect(withEntry("1. Tomaten\n2. Eier\n", "Pilze")).toBe("1. Tomaten\n2. Eier\n3. Pilze");
    expect(withEntry("1) Tomaten", "Pilze")).toBe("1) Tomaten\n2) Pilze");
    expect(withEntry("", "Pilze")).toBe("Pilze");
  });
  it("is read after a negation, a need or a gone clause at the end", () => {
    for (const t of [
      "Tomaten, aber keine Eier",
      "Tomaten. Eier brauche ich noch.",
      "Tomaten, Eier sind alle",
      "Eier kaufen",
    ]) {
      const next = putBack(t, "Pilz", "Pilze");
      expect(next, t).toBe(`${t}\nPilze`);
      expect(readingCounts(next ?? "").get(readingKey("Pilz")), t).toBe(1);
    }
    expect(putBack("- Tomaten\n- Eier", "Pilz", "Pilze")).toBe("- Tomaten\n- Eier\n- Pilze");
    expect(putBack("1. Tomaten\n", "Pilz", "Pilze")).toBe("1. Tomaten\n2. Pilze");
  });
  it("is null when the reading would not name the name (the text cap)", () => {
    expect(putBack(`${"Tomaten, ".repeat(500)}`, "Pilz", "Pilze")).toBeNull();
  });
});

describe("isFreshText (#609)", () => {
  it("is true for paste, drop and replacement input", () => {
    for (const t of ["insertFromPaste", "insertFromDrop", "insertReplacementText"])
      expect(isFreshText("a b", "a b c", t)).toBe(true);
  });
  it("is true when more than half of the old text is replaced, false for typing and small edits", () => {
    const old = "Ich habe Pilze und Tomaten";
    expect(isFreshText(old, "Ich habe Pilze, Tomaten und Eier")).toBe(false);
    expect(isFreshText(old, "Ich habe Pilze und Tomaten x", "insertText")).toBe(false);
    expect(isFreshText(old, "Eier, Milch, Butter, Reis")).toBe(true);
    expect(isFreshText(old, "x")).toBe(true);
    expect(isFreshText(old, "Ich")).toBe(false);
    expect(isFreshText("", "Pilze")).toBe(false);
  });
});

describe("an entry with an amount (#600)", () => {
  it("is not taken out by the cross on the bare name: its key is another one, the name is only marked", () => {
    expect(readingKey("2 Becher Sahne")).not.toBe(readingKey("Sahne"));
    const r = takeAway("Eier, 2 Becher Sahne", new Map(), "Sahne");
    expect(r.text).toBe("Eier, 2 Becher Sahne");
    expect(r.removed.size).toBe(1);
    expect(activeRemoved(r.removed, readingCounts(`${r.text}, Sahne`)).size).toBe(0);
  });
});
