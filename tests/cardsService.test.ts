import { describe, expect, it } from "vitest";
import { photoName } from "../src/cardsService";
import { imageTarget } from "../src/cardsNote";
import { countListEntries, defaultListPath, defaultMatches } from "../src/listNoteResolve";

describe("photoName", () => {
  it("makes a plain file name from the card and keeps the extension", () => {
    expect(photoName("Payback Karte", "IMG_0001.JPG")).toBe("Payback-Karte-card.jpg");
    expect(photoName("../../etc/x", "a.png")).toBe("etc-x-card.png");
    expect(photoName("###", "a.webp")).toBe("card-card.webp");
  });
  it("gives no image name for a file that is not an image", () => {
    expect(imageTarget(photoName("X", "doc.pdf"))).toBe("");
    expect(imageTarget(photoName("X", "noext"))).toBe("");
    expect(imageTarget(photoName("X", "p.heic"))).toBe("");
  });
});

describe("the cards note as a list note", () => {
  it("has a default name per language and counts its sections", () => {
    expect(defaultListPath("de", "cards")).toBe("Karten.md");
    expect(defaultListPath("en", "cards")).toBe("Cards.md");
    expect(defaultMatches(["cards.MD", "Karten.md", "x/Cards.md"], "cards")).toEqual(["cards.MD", "Karten.md"]);
    expect(countListEntries("cards", "# Karten\n\n## A\n- Nummer: 1\n\n## B\n### no\n")).toBe(2);
  });
});
