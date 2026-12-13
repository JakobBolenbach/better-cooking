// The text and the chips of "What can I cook?" (#600): taking a chip away, carrying the AI's reading over a change of
// the text, and letting a chip that was taken away come back when it is typed again.
import { describe, expect, it } from "vitest";
import { carryReading, countEntries, activeRemoved, takeAway, takeOutOfText } from "../src/cookReading";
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
    expect([...r.removed]).toEqual([[readingKey("Tomate"), "Tomate"]]);
  });
  it("marks the name also when the text has no such entry", () => {
    const r = takeAway("I have cream", new Map(), "cream");
    expect(r.text).toBe("I have cream");
    expect(r.removed.size).toBe(1);
  });
  it("keeps working when the name is also in a sentence of the text", () => {
    const r = takeAway("Tomaten, Nudeln, ich habe noch Tomaten", new Map(), "Tomaten");
    expect(r.text).toBe("Nudeln, ich habe noch Tomaten");
    expect(countEntries(r.text, "Tomaten")).toBe(0);
    expect(activeRemoved(r.removed, `${r.text}, Tomaten`).size).toBe(0);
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

describe("activeRemoved", () => {
  const removed = new Map([[readingKey("Sahne"), "Sahne"]]);
  it("brings a name back while an entry of its own reads as it", () => {
    expect(activeRemoved(removed, "Eier, Sahne").size).toBe(0);
    expect(activeRemoved(removed, "Eier, sahnes").size).toBe(0);
  });
  it("keeps the name away for a compound typed character by character, and for a name typed and deleted", () => {
    const butter = new Map([[readingKey("Butter"), "Butter"]]);
    const target = "Eier, Buttermilch";
    const away = (text: string) => activeRemoved(butter, text).size === 1;
    // Never away only for the moment the word "Butter" stands whole; a word that goes on is another ingredient.
    expect(away("Eier, Butterm")).toBe(true);
    expect(away(target)).toBe(true);
    expect(away("Eier, B")).toBe(true);
    expect(away("Eier, Butter")).toBe(false);
    expect(away("Eier, ")).toBe(true);
  });
  it("keeps a name that is only a word in a sentence or not typed", () => {
    expect(activeRemoved(removed, "Eier mit Sahne")).toBe(removed);
    expect(activeRemoved(removed, "Eier, Butter")).toBe(removed);
  });
});

describe("an entry with an amount (#600)", () => {
  it("is not taken out by the cross on the bare name: its key is another one, the name is only marked", () => {
    expect(readingKey("2 Becher Sahne")).not.toBe(readingKey("Sahne"));
    const r = takeAway("Eier, 2 Becher Sahne", new Map(), "Sahne");
    expect(r.text).toBe("Eier, 2 Becher Sahne");
    expect(r.removed.size).toBe(1);
    expect(activeRemoved(r.removed, `${r.text}, Sahne`).size).toBe(0);
  });
});
