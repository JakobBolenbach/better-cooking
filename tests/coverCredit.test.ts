// The line under a cover picture that says where it comes from (ADR 0013, #267).
import { describe, expect, it } from "vitest";
import { coverCredit, creditAfterImage, creditParts, licenseName, photoCredit } from "../src/coverCredit";
import { parseRecipe } from "../src/parse";
import { recipeNote } from "../src/recipeNote";
import { DEFAULT_FORMAT } from "../src/noteFormat";
import type { Photo } from "../src/openverse";

const photo: Photo = {
  url: "https://x.example/a.jpg",
  landing: "https://www.flickr.com/photos/x/1",
  title: "Tomato soup",
  creator: "Jane Doe",
  license: "by",
  version: "2.0",
};

describe("photoCredit", () => {
  it("the longest credit stays short, and licence and source always come last (the page shows it without a cut)", () => {
    const long = { ...photo, title: "T".repeat(500), creator: "A".repeat(500) };
    const line = photoCredit(long, "en");
    expect(line.length).toBeLessThan(330);
    expect(line).toMatch(/\[CC BY 2\.0\]\([^)]+\), \[Source\]\([^)]+\) \(Openverse\)$/);
  });
  it("names title, author, licence with its link and the source page, in the note's language", () => {
    expect(photoCredit(photo, "en")).toBe(
      "> Photo: “Tomato soup” by Jane Doe, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/), [Source](https://www.flickr.com/photos/x/1) (Openverse)",
    );
    expect(photoCredit(photo, "de")).toBe(
      "> Foto: „Tomato soup“ von Jane Doe, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/), [Quelle](https://www.flickr.com/photos/x/1) (Openverse)",
    );
  });
  it("builds the licence link itself and leaves out what is unknown", () => {
    expect(photoCredit({ ...photo, license: "cc0", version: "1.0", creator: "", title: "" }, "en")).toBe(
      "> Photo: [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), [Source](https://www.flickr.com/photos/x/1) (Openverse)",
    );
    expect(licenseName("by-sa", "4.0")).toBe("CC BY-SA 4.0");
    expect(licenseName("pdm", "1.0")).toBe("Public Domain Mark 1.0");
  });
  it("encodes characters in an address that would end the link", () => {
    expect(photoCredit({ ...photo, landing: "https://a.example/x y)(" }, "en")).not.toMatch(/x y|\)\(/);
  });
});

describe("coverCredit", () => {
  it("says a picture was made by the AI, with the model, and that it is no photo of the dish", () => {
    expect(coverCredit({ kind: "ai", model: "gpt-image-2" }, "en")).toBe(
      "> Picture made by your AI (gpt-image-2), not a photo of the real dish.",
    );
    expect(coverCredit({ kind: "ai", model: "" }, "de")).toBe(
      "> Bild von deiner KI erzeugt, kein Foto des echten Gerichts.",
    );
  });
  it("says the drawing is built in", () => {
    expect(coverCredit({ kind: "drawing" }, "en")).toBe("> Illustration by Better Cooking, not a photo.");
    expect(coverCredit({ kind: "drawing" }, "de")).toBe("> Illustration von Better Cooking, kein Foto.");
  });
});

describe("in the note", () => {
  const recipe = {
    title: "Soup",
    description: "Warm.",
    ingredients: ["1 onion"],
    steps: [{ text: "Cook." }],
    images: [],
  };
  it("stands as a quote line under the embed, and the reader still finds image and description", () => {
    const credit = coverCredit({ kind: "ai", model: "m" }, "en");
    const note = recipeNote(recipe, {
      image: "Soup Titelbild.jpg",
      today: "2026-12-01",
      coverCredit: credit,
      format: DEFAULT_FORMAT,
    });
    expect(note).toContain(`![[Soup Titelbild.jpg]]\n\n${credit}\n\nWarm.`);
    const r = parseRecipe("Recipes/Soup.md", note);
    expect(r.image).toBe("Soup Titelbild.jpg");
    expect(r.description).toBe("Warm.");
  });
  it("is left out without an image or a credit", () => {
    expect(
      recipeNote(recipe as never, { today: "2026-12-01", coverCredit: "> x", format: DEFAULT_FORMAT }),
    ).not.toContain("> x");
    expect(recipeNote(recipe as never, { image: "a.jpg", today: "2026-12-01" })).toContain("![[a.jpg]]\n\nWarm.");
  });
});

describe("text of strangers in the credit", () => {
  const evil = {
    ...photo,
    title: "Pasta rating:: 5 obsidian://open?vault=x %% hidden",
    creator: "Eve %% javascript:alert(1) key:: v [[Other]]",
  };
  it("makes `::`, `%%`, `obsidian:` and wikilinks harmless like every imported text", () => {
    const line = photoCredit(evil, "en");
    expect(line).not.toContain("::");
    expect(line).not.toContain("%%");
    expect(line).not.toMatch(/obsidian:|javascript:/i);
    expect(line).not.toContain("[[");
    const note = recipeNote(
      { title: "S", ingredients: ["1 egg"], steps: [{ text: "Cook." }], images: [] },
      {
        image: "a.jpg",
        today: "2026-12-01",
        coverCredit: line,
        format: DEFAULT_FORMAT,
      },
    );
    expect(note).not.toMatch(/\w+::/);
  });
});

describe("the credit read back from the note", () => {
  const head = [
    "# Soup",
    "",
    "![[a.jpg]]",
    "",
    "> Photo: “Soup” by Jane, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)",
    "",
    "Warm.",
  ];
  it("finds the quote line under the cover embed, and nothing for another quote or no image", () => {
    expect(creditAfterImage(head, "a.jpg")).toContain("Photo: “Soup” by Jane");
    expect(creditAfterImage(["# S", "![[a.jpg]]", "", "Warm.", "> later"], "a.jpg")).toBeUndefined();
    expect(creditAfterImage(head, undefined)).toBeUndefined();
  });
  it("ignores quotes and callouts the user wrote, and compares the embed target exactly", () => {
    expect(creditAfterImage(["![[a.jpg]]", "> [!tip] Serve warm"], "a.jpg")).toBeUndefined();
    expect(creditAfterImage(["![[a.jpg]]", "> my own quote"], "a.jpg")).toBeUndefined();
    expect(creditAfterImage(["![[banana.jpg]]", "> Photo: x"], "a.jpg")).toBeUndefined();
    expect(creditAfterImage(["![[Bilder/a.jpg|600]]", "> Illustration by Better Cooking, not a photo."], "a.jpg")).toBe(
      "Illustration by Better Cooking, not a photo.",
    );
    for (const o of [{ kind: "ai", model: "" }, { kind: "drawing" }] as const)
      for (const lang of ["de", "en"] as const) {
        const line = coverCredit(o, lang).slice(2);
        expect(creditAfterImage(["![[a.jpg]]", `> ${line}`], "a.jpg")).toBe(line);
      }
  });
  it("is a field of the parsed recipe", () => {
    const note = recipeNote(
      { title: "S", ingredients: ["1 egg"], steps: [{ text: "Cook." }], images: [] },
      {
        image: "a.jpg",
        today: "2026-12-01",
        coverCredit: coverCredit({ kind: "ai", model: "m" }, "en"),
        format: DEFAULT_FORMAT,
      },
    );
    expect(parseRecipe("R/S.md", note).coverCredit).toBe("Picture made by your AI (m), not a photo of the real dish.");
  });
  it("splits the line into text and https links only", () => {
    expect(creditParts("a [b](https://x.example/p) c [d](javascript:1)")).toEqual([
      { text: "a " },
      { text: "b", href: "https://x.example/p" },
      { text: " c [d](javascript:1)" },
    ]);
  });
});
