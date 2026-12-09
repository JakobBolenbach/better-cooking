import { describe, expect, it } from "vitest";
import {
  ATTACHMENTS_FOLDER,
  attachmentsFolder,
  autoPlace,
  autoPlaces,
  cleanReceiptsPath,
  dropNested,
  evidenceFolders,
  placeSet,
  writeFolder,
  type FolderFacts,
} from "../src/receiptPlaces";

describe("the automatic places", () => {
  it("is Privat/Kassenbons at the top in the old layout and below Better Cooking in the tree, per note language", () => {
    expect(autoPlace("old", "de")).toBe("Privat/Kassenbons");
    expect(autoPlace("old", "en")).toBe("Private/Receipts");
    expect(autoPlace("tree", "de")).toBe("Better Cooking/Privat/Kassenbons");
    expect(autoPlace("tree", "en")).toBe("Better Cooking/Private/Receipts");
    expect(autoPlaces("tree", "en")).toEqual(["Better Cooking/Private/Receipts", "Better Cooking/Privat/Kassenbons"]);
    expect(evidenceFolders()).toEqual(["Privat/Kassenbons", "Private/Receipts"]);
  });

  it("puts the folder of kept originals beside the receipts folder", () => {
    expect(attachmentsFolder("Better Cooking/Privat/Kassenbons", "en")).toBe("Better Cooking/Privat/Anhänge");
    expect(attachmentsFolder("Better Cooking/Private/Receipts", "de")).toBe("Better Cooking/Private/Attachments");
    expect(attachmentsFolder("Privat/Kassenbons/", "de")).toBe("Privat/Anhänge");
    // A folder the user named lies inside it: never next to it, where it may be the vault's own attachments folder.
    expect(attachmentsFolder("Bons", "en")).toBe(`Bons/${ATTACHMENTS_FOLDER.en}`);
    expect(attachmentsFolder("Privat", "de")).toBe("Privat/Anhänge");
    expect(attachmentsFolder("Haushalt/Bons", "de")).toBe("Haushalt/Bons/Anhänge");
    expect(attachmentsFolder("Haushalt/Kassenbons", "en")).toBe("Haushalt/Kassenbons/Attachments");
  });
});

describe("the set of places the readers look at", () => {
  it("drops a place that equals another or lies inside it", () => {
    expect(dropNested(["Privat", "Privat/Kassenbons", "privat/kassenbons/2026", "Bons"])).toEqual(["Privat", "Bons"]);
    expect(dropNested(["A/B", "a/b"])).toEqual(["A/B"]);
    expect(dropNested(["", "  "])).toEqual([]);
  });

  it("holds both automatic places in both languages and the explicit path", () => {
    expect(placeSet("", "en")).toHaveLength(4);
    expect(placeSet("Bons", "en")).toContain("Bons");
  });

  it("is one place when the explicit path is the tree's own place (after a finished move)", () => {
    const set = placeSet("Better Cooking/Privat/Kassenbons", "de");
    expect(set.filter((p) => p.toLowerCase() === "better cooking/privat/kassenbons")).toHaveLength(1);
    expect(set).toHaveLength(4);
  });

  it("is one place when a typed folder holds the old place (Privat while receipts lie in Privat/Kassenbons/2026)", () => {
    const set = placeSet("Privat", "de");
    expect(set).toContain("Privat");
    expect(set).not.toContain("Privat/Kassenbons");
  });
});

const facts = (o: Partial<FolderFacts> & { holding?: string[]; existing?: string[] } = {}): FolderFacts => ({
  explicit: "",
  layout: "tree",
  lang: "de",
  base: "",
  exists: (p) => (o.existing ?? []).includes(p),
  holds: (p) => (o.holding ?? []).includes(p),
  ...o,
});

describe("the folder a new receipt is written to", () => {
  it("is the layout's place when nothing holds a receipt (created there)", () => {
    expect(writeFolder(facts())).toBe("Better Cooking/Privat/Kassenbons");
    expect(writeFolder(facts({ layout: "old", lang: "en" }))).toBe("Private/Receipts");
  });

  it("lies beside the shopping list in the old layout, and at the top when the list lies there", () => {
    const base = "Sammlung/Rezepte";
    expect(writeFolder(facts({ layout: "old", base }))).toBe("Sammlung/Rezepte/Privat/Kassenbons");
    expect(writeFolder(facts({ layout: "old", lang: "en", base }))).toBe("Sammlung/Rezepte/Private/Receipts");
    expect(writeFolder(facts({ layout: "old", base: "" }))).toBe("Privat/Kassenbons");
    expect(autoPlace("old", "de", "Sammlung/Rezepte")).toBe("Sammlung/Rezepte/Privat/Kassenbons");
    expect(autoPlace("tree", "de", "Sammlung/Rezepte")).toBe("Better Cooking/Privat/Kassenbons");
  });

  it("never writes to the previous top place when the list lies in a subfolder, even if only that one holds receipts", () => {
    const base = "Sammlung/Rezepte";
    expect(writeFolder(facts({ layout: "old", base, holding: ["Privat/Kassenbons"] }))).toBe(
      "Sammlung/Rezepte/Privat/Kassenbons",
    );
    expect(writeFolder(facts({ layout: "tree", base, holding: ["Privat/Kassenbons"] }))).toBe(
      "Better Cooking/Privat/Kassenbons",
    );
    expect(writeFolder(facts({ layout: "old", base, holding: ["Sammlung/Rezepte/Private/Receipts"] }))).toBe(
      "Sammlung/Rezepte/Private/Receipts",
    );
  });

  it("is an explicit path before everything else", () => {
    expect(writeFolder(facts({ explicit: " Haushalt/Bons/ ", holding: ["Privat/Kassenbons"] }))).toBe("Haushalt/Bons");
  });

  it("falls back to the other layout's place when only that one holds a marked receipt", () => {
    expect(writeFolder(facts({ holding: ["Privat/Kassenbons"] }))).toBe("Privat/Kassenbons");
    expect(writeFolder(facts({ layout: "old", holding: ["Better Cooking/Privat/Kassenbons"] }))).toBe(
      "Better Cooking/Privat/Kassenbons",
    );
  });

  it("stays at the layout's place when it holds a receipt, even if the other one does too", () => {
    const holding = ["Privat/Kassenbons", "Better Cooking/Privat/Kassenbons"];
    expect(writeFolder(facts({ holding }))).toBe("Better Cooking/Privat/Kassenbons");
  });

  it("takes the spelling that holds a receipt, then one that exists, then the note language's", () => {
    expect(writeFolder(facts({ lang: "en", holding: ["Better Cooking/Privat/Kassenbons"] }))).toBe(
      "Better Cooking/Privat/Kassenbons",
    );
    expect(writeFolder(facts({ lang: "en", existing: ["Better Cooking/Privat/Kassenbons"] }))).toBe(
      "Better Cooking/Privat/Kassenbons",
    );
    expect(writeFolder(facts({ lang: "en" }))).toBe("Better Cooking/Private/Receipts");
  });
});

describe("the path the user types", () => {
  it("is cleaned to slashes without dot parts, and empty stays empty (automatic)", () => {
    expect(cleanReceiptsPath("  Haushalt\\Bons/ ")).toBe("Haushalt/Bons");
    expect(cleanReceiptsPath("../../etc/./x")).toBe("etc/x");
    expect(cleanReceiptsPath("/")).toBe("");
    expect(cleanReceiptsPath("")).toBe("");
  });
});

describe("the places read and the originals beside the list", () => {
  it("reads the new place, the tree's and the previous top place", () => {
    const set = placeSet("", "de", "Sammlung/Rezepte");
    expect(set).toContain("Sammlung/Rezepte/Privat/Kassenbons");
    expect(set).toContain("Sammlung/Rezepte/Private/Receipts");
    expect(set).toContain("Privat/Kassenbons");
    expect(set).toContain("Private/Receipts");
    expect(set).toContain("Better Cooking/Privat/Kassenbons");
    expect(placeSet("", "de")).toHaveLength(4);
  });

  it("puts the originals beside the receipts folder at the new place, and inside a path the user named", () => {
    const base = "Sammlung/Rezepte";
    expect(attachmentsFolder("Sammlung/Rezepte/Privat/Kassenbons", "de", base)).toBe("Sammlung/Rezepte/Privat/Anhänge");
    expect(attachmentsFolder("Sammlung/Rezepte/Private/Receipts", "de", base)).toBe(
      "Sammlung/Rezepte/Private/Attachments",
    );
    expect(attachmentsFolder("Privat/Kassenbons", "de", base)).toBe("Privat/Anhänge");
    expect(attachmentsFolder("Sammlung/Rezepte/Privat/Kassenbons", "de")).toBe(
      "Sammlung/Rezepte/Privat/Kassenbons/Anhänge",
    );
  });
});
