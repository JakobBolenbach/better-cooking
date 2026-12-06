import { describe, expect, it } from "vitest";
import { moveLines, moveWarnings } from "../src/moveNotesText";
import type { MoveItem } from "../src/moveNotesPlan";

const item: MoveItem = {
  kind: "cardsNote",
  from: "Kundenkarten.md",
  to: "Better Cooking/Privat/Kundenkarten.md",
  folder: false,
  links: 2,
};

describe("the lines of the preview", () => {
  it("name the kind, both paths and the links, in the language of the page", () => {
    expect(moveLines(item, "en")).toEqual([
      "Loyalty cards note: “Kundenkarten.md” to “Better Cooking/Privat/Kundenkarten.md” (2 links)",
    ]);
    expect(moveLines({ ...item, links: 1 }, "de")[0]).toBe(
      "Kundenkarten-Notiz: „Kundenkarten.md“ nach „Better Cooking/Privat/Kundenkarten.md“ (1 Link)",
    );
  });
  it("add the reason of a collision as a second line, for each kind of collision", () => {
    for (const c of ["exists", "case", "twice", "pair"] as const)
      expect(moveLines({ ...item, collision: c }, "en")).toHaveLength(2);
  });
  it("show paths as text: nothing in them is read as markup or as a placeholder", () => {
    const odd: MoveItem = { ...item, from: "<b>{to}</b>.md" };
    expect(moveLines(odd, "en")[0]).toContain("<b>{to}</b>.md");
  });
});

describe("the warnings", () => {
  it("say what the plugin cannot see, and state Obsidian's setting for links only if it is known", () => {
    const plan = { items: [], clearMark: false, updatesLinks: false };
    expect(moveWarnings(plan, "en")).toHaveLength(4);
    expect(moveWarnings(plan, "en")[0]).toContain("off now");
    expect(moveWarnings({ ...plan, updatesLinks: true }, "en")[0]).toContain("update links");
    expect(moveWarnings({ ...plan, updatesLinks: undefined }, "en")).toHaveLength(3);
  });
});
