// The text and the chips of "What can I cook?" (#600): taking a name out of the text, carrying the AI's reading over a
// change of the text, and letting a chip that was taken away come back when it is typed again.
import { describe, expect, it } from "vitest";
import { carryReading, releaseRemoved, takeOutOfText } from "../src/cookReading";
import { readingKey } from "../src/haveCompare";

describe("takeOutOfText", () => {
  it("takes the last, the first and a middle entry out with one separator", () => {
    expect(takeOutOfText("Paprika, Tomaten", "Tomaten")).toBe("Paprika");
    expect(takeOutOfText("Tomaten, Paprika", "Tomaten")).toBe("Paprika");
    expect(takeOutOfText("Paprika, Tomaten, Eier", "Tomaten")).toBe("Paprika, Eier");
  });
  it("works for lists with new lines and semicolons and leaves the rest alone", () => {
    expect(takeOutOfText("Paprika\nTomaten\nEier", "Tomaten")).toBe("Paprika\nEier");
    expect(takeOutOfText("Paprika\nTomaten", "Tomaten")).toBe("Paprika");
    expect(takeOutOfText("Tomaten\nPaprika\n", "Tomaten")).toBe("Paprika\n");
    expect(takeOutOfText("Paprika; Tomaten; Eier", "Tomaten")).toBe("Paprika; Eier");
    expect(takeOutOfText("Paprika, Tomaten\nEier", "Tomaten")).toBe("Paprika\nEier");
  });
  it("ignores the case and a closing sentence mark, and takes out every entry of that name", () => {
    expect(takeOutOfText("paprika, TOMATEN.", "Tomaten")).toBe("paprika");
    expect(takeOutOfText("Tomaten, Eier, tomaten", "Tomaten")).toBe("Eier");
  });
  it("gives an empty text when it was the only entry", () => {
    expect(takeOutOfText("Tomaten", "tomaten")).toBe("");
  });
  it("is null when the name is no entry of its own", () => {
    expect(takeOutOfText("I have tomatoes and cream", "cream")).toBeNull();
    expect(takeOutOfText("Paprika, 2 Tomaten", "Tomaten")).toBeNull();
    expect(takeOutOfText("Paprika, Tomaten", "Tomate")).toBeNull();
    expect(takeOutOfText("Paprika", " ")).toBeNull();
  });
});

describe("carryReading", () => {
  it("is the AI's list for the same text", () => {
    expect(carryReading(["Tomate", "Ei"], "Tomaten, Eier", "Tomaten, Eier")).toEqual(["Tomate", "Ei"]);
  });
  it("adds what is new in the plugin's reading and drops what is gone from the old one", () => {
    expect(carryReading(["Tomate", "Ei"], "Tomaten, Eier", "Tomaten, Eier, Butter")).toEqual([
      "Tomate",
      "Ei",
      "Butter",
    ]);
    expect(carryReading(["Tomate", "Ei"], "Tomaten, Eier", "Tomaten")).toEqual(["Tomate"]);
  });
  it("keeps what only the AI read and drops nothing it did not get from the text", () => {
    expect(carryReading(["Schinken"], "ein Rest vom Mittag, Eier", "ein Rest vom Mittag, Eier, Butter")).toEqual([
      "Schinken",
      "Butter",
    ]);
  });
  it("adds no name twice and goes back when the old text is typed again", () => {
    expect(carryReading(["Butter"], "Eier", "Eier, Butter")).toEqual(["Butter"]);
    expect(carryReading(["Tomate", "Ei"], "Tomaten, Eier", "Tomaten, Eier")).toEqual(["Tomate", "Ei"]);
  });
});

describe("releaseRemoved", () => {
  const removed = new Map([[readingKey("Sahne"), "Sahne"]]);
  it("lets a name go when it is typed again", () => {
    expect(releaseRemoved(removed, "Eier", "Eier, Sahne").size).toBe(0);
  });
  it("keeps a name that was in the reading before and still is", () => {
    expect(releaseRemoved(removed, "Eier, Sahne", "Eier, Sahne, Butter")).toBe(removed);
  });
  it("keeps a name that is not typed", () => {
    expect(releaseRemoved(removed, "Eier", "Eier, Butter")).toBe(removed);
  });
});
