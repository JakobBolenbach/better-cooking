// The receipts service (ADR 0014, part 1) on a fake vault: where a receipt goes, the original only on Save, a failed save leaves nothing, the duplicate
// check, and that a note without the marker is never read as a receipt. The bons are invented (tests/receipts/fixtures.ts).
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => {
  class TFile {
    name: string;
    extension: string;
    stat = { mtime: 1 };
    constructor(public path: string) {
      this.name = path.split("/").pop()!;
      this.extension = this.name.split(".").pop()!;
    }
  }
  class Notice {
    constructor(message?: string) {
      (globalThis as { __notices?: string[] }).__notices?.push(message ?? "");
    }
  }
  return { TFile, Notice, normalizePath: (p: string) => p };
});

// pdf.js transfers the bytes it is given to its worker, which empties that buffer: the fake reader does the same to what it gets.
vi.mock("../src/receipts/readPdf", async () => {
  const { readReceiptText } = await import("../src/receipts/readReceipt");
  const { REWE_BON } = await import("./receipts/fixtures");
  return {
    readReceiptPdf: async (data: ArrayBuffer) => {
      structuredClone(data, { transfer: [data] });
      return readReceiptText(REWE_BON);
    },
  };
});

import { MARKER_HEAD, dedupOf, hasReceiptMarker, readHead, readLines } from "../src/receiptNote";
import { draftOf, pdf, setup } from "./receiptsHarness";
import { PENNY_BON, REWE_BON } from "./receipts/fixtures";

/** The notes (path to text) that exist below a folder. */
const notesIn = (s: ReturnType<typeof setup>, dir: string) =>
  [...s.texts.keys()].filter((p) => p.startsWith(`${dir}/`));

describe("reading", () => {
  it("writes nothing, in the vault or in the settings", async () => {
    const s = setup();
    const r = await s.service.readPdf("bon.pdf", 8, async () => pdf());
    await s.service.readText(REWE_BON);
    expect(r.ok).toBe(true);
    expect(s.created).toEqual([]);
    expect(s.files.size).toBe(0);
    expect(s.save).not.toHaveBeenCalled();
  });

  it("keeps the bytes of the original whole although the reader detaches the buffer it is given", async () => {
    const r = await setup().service.readPdf("bon.pdf", 8, async () => pdf(8));
    expect(r.ok && r.draft.original?.data.byteLength).toBe(8);
  });

  it("refuses a PDF over 5 MB by its size, before its bytes are read", async () => {
    const read = vi.fn(async () => pdf());
    const r = await setup().service.readPdf("big.pdf", 5 * 1024 * 1024 + 1, read);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toContain("5 MB");
    expect(read).not.toHaveBeenCalled();
  });

  it("says why a text cannot be read, in words", async () => {
    const r = await setup().service.readText("Beispielmarkt\nSUMME EUR 1,00");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toContain("item lines");
  });
});

describe("saving a receipt note", () => {
  it("writes into the tree's receipts folder with the year folder and the file name rule, and the marker first", async () => {
    const s = setup();
    const d = await draftOf(s);
    const out = await s.service.save(d, d.receipt, false);
    const dedup = dedupOf(d.receipt);
    expect(out).toEqual({
      ok: true,
      path: `Better Cooking/Private/Receipts/2026/2026-12-04 REWE ${dedup.slice(0, 6)}.md`,
      folder: "Better Cooking/Private/Receipts",
      chain: "REWE",
      date: "2026-12-04",
      totalCents: 935,
    });
    const text = s.texts.get(out.ok ? out.path : "")!;
    expect(text.startsWith("---\nbetter-cooking: receipt\n")).toBe(true);
    expect(readHead(text)).toMatchObject({
      chain: "REWE",
      date: "2026-12-04",
      time: "12:34",
      total: "9.35",
      source: "text",
      check: "ok",
      dedup,
    });
    expect(readLines(text)).toHaveLength(d.receipt.lines.length);
  });

  it("hands back what was written: the chain cut to the safe set, not what was typed", async () => {
    const s = setup();
    const d = await draftOf(s);
    const out = await s.service.save(d, { ...d.receipt, chain: " rewe " }, false);
    expect(out).toMatchObject({ ok: true, chain: "REWE", date: "2026-12-04", totalCents: 935 });
  });

  it("says so when the note to open is not there", async () => {
    const seen: string[] = [];
    (globalThis as { __notices?: string[] }).__notices = seen;
    await setup().service.open("Gone/2026/x.md");
    expect(seen).toEqual(["The note could not be found: Gone/2026/x.md"]);
  });

  it("uses the German folder names in a German vault", async () => {
    const s = setup({}, { newInstall: true, lang: "de" });
    const d = await draftOf(s);
    const out = await s.service.save(d, d.receipt, false);
    expect(out.ok && out.folder).toBe("Better Cooking/Privat/Kassenbons");
  });

  it("uses Privat/Kassenbons at the top in the old layout, and writes no path into the settings", async () => {
    const s = setup({ "Einkaufsliste.md": "## Obst\n- [ ] Äpfel\n" }, { newInstall: false, lang: "de" });
    const d = await draftOf(s);
    const out = await s.service.save(d, d.receipt, false);
    expect(out.ok && out.folder).toBe("Privat/Kassenbons");
    expect(s.save).not.toHaveBeenCalled();
    expect(s.plugin.settings.receiptsFolder).toBe("");
  });

  it("lies beside a shopping list in a subfolder, with the originals beside it, and creates nothing at the top", async () => {
    const s = setup(
      { "Sammlung/Rezepte/einkaufsliste.md": "## Obst\n- [ ] Äpfel\n" },
      { newInstall: false, lang: "de", settings: { shoppingList: "Sammlung/Rezepte/einkaufsliste.md" } },
    );
    const d = await draftOf(s, REWE_BON, "pdf");
    const out = await s.service.save(d, d.receipt, true);
    expect(out.ok && out.folder).toBe("Sammlung/Rezepte/Privat/Kassenbons");
    expect(out.ok && out.path.startsWith("Sammlung/Rezepte/Privat/Kassenbons/2026/")).toBe(true);
    expect([...s.files.keys()].some((p) => p.startsWith("Sammlung/Rezepte/Privat/Anhänge/"))).toBe(true);
    expect(s.created.some((p) => p === "Privat" || p.startsWith("Privat/"))).toBe(false);
  });

  it("still reads receipts of the previous top place but writes the new one", async () => {
    const s = setup(
      {
        "Privat/Kassenbons/2025/a.md": `${MARKER_HEAD}\n`,
        "Sammlung/Rezepte/einkaufsliste.md": "## Obst\n- [ ] Äpfel\n",
      },
      { newInstall: false, lang: "de", settings: { shoppingList: "Sammlung/Rezepte/einkaufsliste.md" } },
    );
    const d = await draftOf(s);
    const out = await s.service.save(d, d.receipt, false);
    expect(out.ok && out.folder).toBe("Sammlung/Rezepte/Privat/Kassenbons");
    expect((await s.service.markedReceipts()).map((r) => r.note)).toContain("Privat/Kassenbons/2025/a.md");
  });

  it("pins the place beside the earlier list when the list setting changes, so its receipts stay read; nothing without receipts there", async () => {
    const own = { shoppingList: "Sammlung/Rezepte/einkaufsliste.md" };
    const files = {
      "Sammlung/Rezepte/einkaufsliste.md": "## Obst\n- [ ] Äpfel\n",
      "Sammlung/Rezepte/Privat/Kassenbons/2025/a.md": `${MARKER_HEAD}\n`,
    };
    const s = setup(files, { newInstall: false, lang: "de", settings: own });
    await s.lists.settle();
    await s.lists.receipts.settle(["Sammlung/Rezepte/Privat/Kassenbons"]);
    expect(s.lists.pinBeside({ shoppingList: "Anderswo/liste.md" })).toEqual({
      shoppingList: "Anderswo/liste.md",
      receiptsFolder: "Sammlung/Rezepte/Privat/Kassenbons",
    });
    await s.plugin.save({ shoppingList: "Anderswo/liste.md", receiptsFolder: "Sammlung/Rezepte/Privat/Kassenbons" });
    expect((await s.service.markedReceipts()).map((r) => r.note)).toContain(
      "Sammlung/Rezepte/Privat/Kassenbons/2025/a.md",
    );
    const none = setup(
      { "Sammlung/Rezepte/einkaufsliste.md": "## Obst\n- [ ] Äpfel\n" },
      { newInstall: false, lang: "de", settings: own },
    );
    await none.lists.settle();
    expect(none.lists.pinBeside({ shoppingList: "Anderswo/liste.md" })).toEqual({ shoppingList: "Anderswo/liste.md" });
  });

  it("goes to the explicit folder before anything else", async () => {
    const s = setup(
      { "Privat/Kassenbons/2025/old.md": `${MARKER_HEAD}\n` },
      { newInstall: true, settings: { receiptsFolder: "Haushalt/Bons" } },
    );
    const d = await draftOf(s);
    const out = await s.service.save(d, d.receipt, false);
    expect(out.ok && out.path.startsWith("Haushalt/Bons/2026/")).toBe(true);
  });

  it("writes where the other layout's marked receipts lie when its own place holds none", async () => {
    const s = setup(
      {
        "Better Cooking/Privat/Kassenbons/2025/a.md": `${MARKER_HEAD}\n`,
        "Einkaufsliste.md": "## Obst\n- [ ] Äpfel\n",
      },
      { newInstall: false, lang: "de" },
    );
    await s.lists.settle();
    expect(s.lists.layout.current()).toBe("old");
    const d = await draftOf(s);
    const out = await s.service.save(d, d.receipt, false);
    expect(out.ok && out.folder).toBe("Better Cooking/Privat/Kassenbons");
  });

  it("gives a second receipt with the same hash a longer id, then a counter, and never overwrites", async () => {
    const s = setup();
    const d = await draftOf(s);
    const paths: string[] = [];
    for (let i = 0; i < 3; i++) {
      const out = await s.service.save(d, d.receipt, false);
      if (out.ok) paths.push(out.path.split("/").pop()!);
    }
    const id = dedupOf(d.receipt);
    expect(paths).toEqual([
      `2026-12-04 REWE ${id.slice(0, 6)}.md`,
      `2026-12-04 REWE ${id.slice(0, 8)}.md`,
      `2026-12-04 REWE ${id.slice(0, 8)} 1.md`,
    ]);
  });

  it("cuts a hostile chain from the review to a safe file name and refuses an empty one", async () => {
    const s = setup();
    const d = await draftOf(s);
    const out = await s.service.save(d, { ...d.receipt, chain: "../../Evil|Shop:#[x]" }, false);
    expect(out.ok && out.path).toMatch(
      /^Better Cooking\/Private\/Receipts\/2026\/2026-12-04 EvilShopx [0-9a-f]{6}\.md$/,
    );
    const bad = await s.service.save(d, { ...d.receipt, chain: "///" }, false);
    expect(bad.ok).toBe(false);
  });

  it("refuses a receipt with a date that does not exist", async () => {
    const s = setup();
    const d = await draftOf(s);
    expect((await s.service.save(d, { ...d.receipt, date: "2026-02-30" }, false)).ok).toBe(false);
    expect(s.files.size).toBe(0);
  });

  it("saves with a difference and records it", async () => {
    const s = setup();
    const d = await draftOf(s);
    const out = await s.service.save(d, { ...d.receipt, totalCents: d.receipt.totalCents + 100 }, false);
    expect(readHead(s.texts.get(out.ok ? out.path : "")!)?.check).toBe("-1.00");
  });
});

describe("the original", () => {
  it("is written only on Save and only when kept, beside the receipts folder, and linked from `original`", async () => {
    const s = setup();
    const d = await draftOf(s, REWE_BON, "pdf");
    expect(notesIn(s, "Better Cooking")).toEqual([]);
    const out = await s.service.save(d, d.receipt, true);
    const id = dedupOf(d.receipt).slice(0, 6);
    expect(s.files.has(`Better Cooking/Private/Attachments/2026-12-04 REWE ${id}.pdf`)).toBe(true);
    expect(readHead(s.texts.get(out.ok ? out.path : "")!)?.original).toBe(
      `[[Better Cooking/Private/Attachments/2026-12-04 REWE ${id}.pdf]]`,
    );
  });

  it("is not stored when the box is off, and no attachments folder appears", async () => {
    const s = setup();
    const d = await draftOf(s, REWE_BON, "pdf");
    await s.service.save(d, d.receipt, false);
    expect([...s.files.keys()].some((p) => p.endsWith(".pdf"))).toBe(false);
    expect(s.created.some((p) => /Attachments|Anhänge/.test(p))).toBe(false);
  });

  it("leaves no half note when the fields cannot be written: the note is trashed, and no original was written yet", async () => {
    const s = setup();
    const d = await draftOf(s, REWE_BON, "pdf");
    s.processFrontMatter.mockRejectedValueOnce(new Error("Disk full."));
    const out = await s.service.save(d, d.receipt, true);
    expect(out.ok).toBe(false);
    expect(s.trashed.some((p) => p.endsWith(".md"))).toBe(true);
    expect([...s.files.keys()].some((p) => p.endsWith(".pdf"))).toBe(false);
  });

  it("trashes the note and the original when the link to the original cannot be written", async () => {
    const s = setup();
    const d = await draftOf(s, REWE_BON, "pdf");
    s.processFrontMatter.mockImplementationOnce(async () => undefined);
    s.processFrontMatter.mockRejectedValueOnce(new Error("Disk full."));
    const out = await s.service.save(d, d.receipt, true);
    expect(out.ok).toBe(false);
    expect(s.trashed.filter((p) => p.endsWith(".md"))).toHaveLength(1);
    expect(s.trashed.filter((p) => p.endsWith(".pdf"))).toHaveLength(1);
  });

  it("keeps the original inside a folder the user named, not beside it", async () => {
    const s = setup({}, { newInstall: true, settings: { receiptsFolder: "Bons" } });
    const d = await draftOf(s, REWE_BON, "pdf");
    await s.service.save(d, d.receipt, true);
    expect([...s.files.keys()].filter((p) => p.endsWith(".pdf"))).toEqual([
      expect.stringMatching(/^Bons\/Attachments\/.+\.pdf$/),
    ]);
  });

  it("is never written for pasted text", async () => {
    const s = setup();
    const d = await draftOf(s);
    await s.service.save(d, d.receipt, true);
    expect([...s.files.keys()].some((p) => p.endsWith(".pdf"))).toBe(false);
  });
});

describe("earlier receipts", () => {
  /** An earlier receipt note of REWE with one line the user filled in; without the marker it is the user's own note. */
  const earlier = (marked = true) =>
    `---\n${marked ? "better-cooking: receipt\n" : ""}chain: REWE\ndate: 2026-11-01\ndedup: ffff\n---\n\n# REWE\n\n## Lines\n\n` +
    "| Printed name | Total | Pack | Item | Kind |\n| --- | --- | --- | --- | --- |\n| HAFERDRINK | 1,29 | 1 l | Haferdrink | regular |\n";

  it("propose the item of the user's earlier choice and suggest, never fill in, the pack", async () => {
    const s = setup({ "Better Cooking/Private/Receipts/2026/a.md": earlier() });
    const d = await draftOf(s);
    const i = d.receipt.lines.findIndex((l) => l.name === "HAFERDRINK");
    expect(d.receipt.lines[i].item).toBe("Haferdrink");
    expect(d.packHints[i]).toBe("1 l");
    expect(d.receipt.lines[i].pack).toBe("");
  });

  it("are not read from a note without the marker, even in the receipts folder", async () => {
    const own = earlier(false);
    const s = setup({ "Better Cooking/Private/Receipts/2026/a.md": own });
    expect(hasReceiptMarker(own)).toBe(false);
    const d = await draftOf(s);
    expect(d.packHints.every((h) => h === "")).toBe(true);
    expect(await s.service.duplicate(d.receipt)).toBeUndefined();
  });

  it("name a duplicate by the dedup hash of a marked note in any place, but not a different purchase", async () => {
    const s = setup();
    const d = await draftOf(s, PENNY_BON);
    const saved = await s.service.save(d, d.receipt, false);
    expect(saved.ok).toBe(true);
    expect(await s.service.duplicate(d.receipt)).toBe(saved.ok ? saved.path : "");
    expect(await s.service.duplicate({ ...d.receipt, totalCents: d.receipt.totalCents + 1 })).toBeUndefined();
    const other = setup(
      { "Privat/Kassenbons/2026/x.md": s.texts.get(saved.ok ? saved.path : "")! },
      { newInstall: false, lang: "de" },
    );
    const same = await draftOf(other, PENNY_BON);
    expect(await other.service.duplicate(same.receipt)).toBe("Privat/Kassenbons/2026/x.md");
  });
});
