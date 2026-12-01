import { describe, expect, it } from "vitest";
import { photoExtension, photoName } from "../src/cardsService";
import { imageTarget } from "../src/cardsNote";
import { countListEntries, defaultListPath, defaultMatches } from "../src/listNoteResolve";

describe("photo names", () => {
  it("takes the extension from the type, raster images only", () => {
    expect(photoExtension("image/jpeg", "IMG_0001.JPG")).toBe("jpg");
    expect(photoExtension("image/png", "x")).toBe("png");
    expect(photoExtension("image/webp", "x.bin")).toBe("webp");
    for (const bad of ["image/svg+xml", "image/heic", "application/pdf", "text/html"])
      expect(photoExtension(bad, "a.png")).toBe("");
  });
  it("falls back to the file name only when there is no type", () => {
    expect(photoExtension("", "a.jpeg")).toBe("jpg");
    expect(photoExtension("", "a.svg")).toBe("");
    expect(photoExtension("", "noext")).toBe("");
  });
  it("makes a plain file name from the card, without accents or marks", () => {
    expect(photoName("Payback Karte", "jpg")).toBe("Payback-Karte-card.jpg");
    expect(photoName("../../etc/x", "png")).toBe("etc-x-card.png");
    expect(photoName("###", "webp")).toBe("card-card.webp");
    expect(photoName("Käse-Märkte é", "png")).toBe("Kase-Markte-e-card.png");
    expect(imageTarget(photoName("X", "png"))).toBe("X-card.png");
  });
});

describe("the cards note as a list note", () => {
  it("has a default name per language and counts sections with a number or type", () => {
    expect(defaultListPath("de", "cardsNote")).toBe("Kundenkarten.md");
    expect(defaultListPath("en", "cardsNote")).toBe("Loyalty cards.md");
    expect(
      defaultMatches(["loyalty cards.MD", "Kundenkarten.md", "x/Loyalty cards.md", "Karten.md"], "cardsNote"),
    ).toEqual(["loyalty cards.MD", "Kundenkarten.md"]);
    expect(countListEntries("cardsNote", "# Kundenkarten\n\n## A\n- Nummer: 1\n\n## B\n### no\n")).toBe(2);
    expect(countListEntries("cardsNote", "# Kundenkarten\n\nIdeen\n")).toBe(0);
  });
});
