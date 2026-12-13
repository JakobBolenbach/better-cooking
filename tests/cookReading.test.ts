// The text and the chips of "What can I cook?" (#600): taking a chip away, carrying the AI's reading over a change of
// the text, and letting a chip that was taken away come back when it is typed again.
import { describe, expect, it } from "vitest";
import { carryReading, countEntries, releaseRemoved, takeAway, takeOutOfText } from "../src/cookReading";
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
    expect(releaseRemoved(r.removed, `${r.text}, Tomaten`).size).toBe(0);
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

describe("releaseRemoved", () => {
  const removed = new Map([[readingKey("Sahne"), "Sahne"]]);
  it("lets a name go when it is typed again as an entry", () => {
    expect(releaseRemoved(removed, "Eier, Sahne").size).toBe(0);
    expect(releaseRemoved(removed, "Eier, sahnes").size).toBe(0);
  });
  it("lets it go once, typing character by character, and not before the name stands whole", () => {
    let set: ReadonlyMap<string, string> = removed;
    const seen: boolean[] = [];
    const target = "Eier, Sahne und Butter";
    for (let n = "Eier, ".length; n <= target.length; n++) {
      set = releaseRemoved(set, target.slice(0, n));
      seen.push(set.size === 0);
    }
    // Not released while "S", "Sa", "Sah", "Sahn" are typed; released at "Sahne" and not brought back.
    expect(seen.slice(0, 4)).toEqual([false, false, false, false]);
    expect(seen[4]).toBe(true);
    expect(seen.slice(4).every(Boolean)).toBe(true);
  });
  it("keeps a name that is only a word in a sentence or not typed", () => {
    expect(releaseRemoved(removed, "Eier mit Sahne")).toBe(removed);
    expect(releaseRemoved(removed, "Eier, Butter")).toBe(removed);
  });
});
