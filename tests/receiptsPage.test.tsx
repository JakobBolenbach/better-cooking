// @vitest-environment jsdom
// The page "Receipts" (ADR 0014): import, review with corrections, sum check, duplicate warning, the original, save. Invented bons only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ReceiptsPage } from "../src/ui/receiptsPage";
import type { ReceiptsApi } from "../src/ui/receiptsUi";
import type { Receipt } from "../src/receipts/types";
import { readReceiptText } from "../src/receipts/readReceipt";
import { GENERIC_PARSER } from "../src/receipts/genericLayout";
import type { ReceiptDraft, SaveOutcome } from "../src/receiptsService";
import { useGuide } from "./setupHarness";
import { LIDL_LIKE_BON, REWE_BON, UNKNOWN_STORE_BON } from "./receipts/fixtures";

const g = useGuide();

function api(over: Partial<ReceiptsApi> & { hints?: string[]; original?: boolean } = {}) {
  const read = (text: string) => {
    const r = readReceiptText(text);
    if (!r.ok) return Promise.resolve({ ok: false as const, message: `Cannot read: ${r.reason}` });
    const draft: ReceiptDraft = {
      receipt: r.receipt,
      source: over.original ? "pdf" : "text",
      packHints: over.hints ?? r.receipt.lines.map(() => ""),
      ...(over.original ? { original: { name: "bon.pdf", data: new ArrayBuffer(4) } } : {}),
    };
    return Promise.resolve({ ok: true as const, draft });
  };
  const save = vi.fn<ReceiptsApi["save"]>(
    over.save ??
      (async () => ({
        ok: true as const,
        chain: "REWE",
        date: "2026-12-04",
        totalCents: 935,
        path: "Better Cooking/Private/Receipts/2026/x.md",
        folder: "Better Cooking/Private/Receipts",
      })),
  );
  return {
    keepOriginalPreset: false,
    pickFromVault: vi.fn(async () => undefined),
    readFile: vi.fn(() => read(REWE_BON)),
    aiInfo: vi.fn(() => ({ state: "ready" as const, provider: "Google Gemini", model: "gem-1", unsure: false })),
    readWithAi: vi.fn(() => read(REWE_BON)),
    readText: vi.fn(read),
    duplicate: vi.fn(async () => undefined),
    priceBookStop: vi.fn(async () => undefined),
    openNote: vi.fn(),
    ...over,
    save,
  } satisfies ReceiptsApi;
}

const mount = (a: ReceiptsApi) => {
  g.root.classList.add("rz-app");
  return act(() => render(h(ReceiptsPage, { api: a, onBack: () => undefined }), g.root));
};
const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const area = async () => {
  if (!g.root.querySelector("textarea"))
    await act(async () => {
      (g.root.querySelector(".rz-bon-text button") as HTMLElement).click();
    });
  return g.root.querySelector("textarea")!;
};
const type = (input: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(() => {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const tap = (el: Element | null | undefined) =>
  act(async () => {
    (el as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 0));
  });
const byLabel = (label: string) =>
  [...g.root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === label);
const cell = (label: string, i = 0) =>
  [...g.root.querySelectorAll<HTMLLabelElement>("label.rz-bon-zelle")]
    .filter((l) => l.querySelector(".rz-feld-name")?.textContent === label)
    .map((l) => l.querySelector("input,select")!)[i] as HTMLInputElement;
const band = () => g.root.querySelector(".rz-bon-band");
const keepBox = () =>
  [...g.root.querySelectorAll<HTMLLabelElement>(".rz-haken-zeile")]
    .find((l) => l.textContent?.includes("original"))
    ?.querySelector("input") as HTMLInputElement;
const priceBookOn = { priceBook: true };
const toReview = async (a: ReceiptsApi) => {
  await mount(a);
  await type(await area(), REWE_BON);
  await tap(byLabel("Read text"));
};

describe("import", () => {
  it("shows one short intro with the limit before anything is read, and no warning", async () => {
    await mount(api({ aiInfo: () => ({ state: "none", provider: "", model: "", unsure: false }) }));
    const text = g.root.textContent ?? "";
    expect(text).toContain(
      "Read your receipt from a PDF with text. Photos and screenshots need your own AI (Settings).",
    );
    expect(text).not.toContain("not encrypted");
    expect(text).not.toMatch(/vault|TSE|plugin/i);
    expect(text.split(/\s+/).length).toBeLessThan(45);
  });

  it("says that a picture goes to the own AI only after the click where one is set up", async () => {
    await mount(api({ aiInfo: () => ({ state: "ready", provider: "Google Gemini", model: "gem-1", unsure: false }) }));
    const text = g.root.textContent ?? "";
    expect(text).toContain("from a PDF or a picture; a picture goes to your AI only after your click");
    expect(text).not.toContain("Photos and screenshots need");
  });

  it("opens the text field behind a row, and makes Read text the main button once there is text", async () => {
    await mount(api());
    expect(g.root.querySelector("textarea")).toBeNull();
    const row = byLabel("Paste the text of the receipt")!;
    expect(row.getAttribute("aria-expanded")).toBe("false");
    expect(byLabel("Choose from Obsidian")!.classList.contains("rz-knopf-haupt")).toBe(true);
    await tap(row);
    expect(row.getAttribute("aria-expanded")).toBe("true");
    expect(row.getAttribute("aria-controls")).toBe(g.root.querySelector("textarea")!.id);
    expect(document.activeElement).toBe(g.root.querySelector("textarea"));
    expect(byLabel("Read text")!.classList.contains("rz-knopf-haupt")).toBe(false);
    await type(g.root.querySelector("textarea")!, "some text");
    expect(byLabel("Read text")!.classList.contains("rz-knopf-haupt")).toBe(true);
    expect(byLabel("Choose from Obsidian")!.classList.contains("rz-knopf-haupt")).toBe(false);
  });

  it("closes the field with text in it: the file is main again, the text is kept, the row keeps the focus", async () => {
    await mount(api());
    const row = byLabel("Paste the text of the receipt")!;
    await tap(row);
    await type(g.root.querySelector("textarea")!, "some text");
    await tap(row);
    expect(row.getAttribute("aria-expanded")).toBe("false");
    expect(g.root.querySelector("textarea")).toBeNull();
    expect(byLabel("Choose from Obsidian")!.classList.contains("rz-knopf-haupt")).toBe(true);
    await tap(row);
    expect((g.root.querySelector("textarea") as HTMLTextAreaElement).value).toBe("some text");
    await type(g.root.querySelector("textarea")!, "");
    expect(byLabel("Read text")!.classList.contains("rz-knopf-haupt")).toBe(false);
    expect(byLabel("Choose from Obsidian")!.classList.contains("rz-knopf-haupt")).toBe(true);
  });

  it("shows one sentence about the unencrypted notes above Save in the review, not on the import step", async () => {
    await toReview(api());
    const text = g.root.textContent ?? "";
    expect(text).toContain("Receipt notes are not encrypted");
    expect(text).not.toMatch(/Private|repository/);
    const warn = [...g.root.querySelectorAll("p")].find((x) => x.textContent?.includes("not encrypted"))!;
    const save = byLabel("Save")!;
    expect(warn.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("reads pasted text into the review, and says why a text cannot be read", async () => {
    const a = api();
    await mount(a);
    await type(await area(), "nothing useful");
    await tap(byLabel("Read text"));
    expect(g.root.querySelector('[role="alert"]')?.textContent).toContain("Cannot read");
    await type(await area(), REWE_BON);
    await tap(byLabel("Read text"));
    expect(a.readText).toHaveBeenCalledTimes(2);
    expect(g.root.querySelectorAll("li.rz-bon-zeile").length).toBeGreaterThan(5);
  });

  it("offers the vault first and the device second", async () => {
    await mount(api());
    const labels = [...g.root.querySelectorAll("button")].map((b) => b.textContent?.trim());
    expect(labels.indexOf("Choose from Obsidian")).toBeLessThan(labels.indexOf("Choose from this device"));
  });

  it("does nothing when the vault picker is closed", async () => {
    const a = api();
    await mount(a);
    await tap(byLabel("Choose from Obsidian"));
    expect(a.readFile).not.toHaveBeenCalled();
    expect(g.root.querySelector("li.rz-bon-zeile")).toBeNull();
  });
});

describe("review", () => {
  it("saves nothing until Save, then saves the receipt as it stands", async () => {
    const a = api();
    await toReview(a);
    expect(a.save).not.toHaveBeenCalled();
    await tap(byLabel("Save"));
    expect(a.save).toHaveBeenCalledTimes(1);
    const [, receipt, keep] = a.save.mock.calls[0];
    expect([receipt.chain, receipt.totalCents, keep]).toEqual(["REWE", 935, false]);
    expect(g.root.textContent).toContain("Receipt saved");
    await tap(byLabel("Open note"));
    expect(a.openNote).toHaveBeenCalledWith("Better Cooking/Private/Receipts/2026/x.md");
  });

  it("shows the sum of lines against the printed total, and the difference in red once a line is wrong", async () => {
    await toReview(api());
    expect(band()?.textContent).toContain("Total matches");
    await type(cell("Total", 0), "4,00");
    expect(band()?.textContent).toContain("differ from the total");
    expect(band()?.classList.contains("rz-hinweis-warn")).toBe(true);
    expect(byLabel("Save with difference")).toBeTruthy();
    expect(byLabel("Save")).toBeUndefined();
  });

  it("marks a cell that does not read and changes nothing from it", async () => {
    await toReview(api());
    const total = cell("Total", 0);
    await type(total, "abc");
    expect(total.getAttribute("aria-invalid")).toBe("true");
    expect(g.root.textContent).toContain("Total matches");
    await type(total, "3,16");
    expect(total.getAttribute("aria-invalid")).toBeNull();
  });

  it("removes a line, and the sum shows it", async () => {
    await toReview(api());
    const before = g.root.querySelectorAll("li.rz-bon-zeile").length;
    await tap(g.root.querySelector('button[aria-label="Remove line KIWI GOLD"]'));
    expect(g.root.querySelectorAll("li.rz-bon-zeile")).toHaveLength(before - 1);
    expect(g.root.textContent).toContain("differ from the total");
    expect(byLabel("Save with difference")).toBeTruthy();
  });

  it("confirms a line as regular price with one tick, takes it back with the next, and says the plugin cannot tell", async () => {
    const a = api(priceBookOn);
    await toReview(a);
    expect(g.root.textContent).toContain("cannot tell an offer price from a regular price");
    const box = () => g.root.querySelector<HTMLInputElement>('input[aria-label="Confirm KIWI GOLD as regular price"]')!;
    const kind = () => g.root.querySelectorAll("select")[0].value;
    await tap(box());
    expect([box().checked, kind()]).toEqual([true, "regular"]);
    await tap(box());
    expect([box().checked, kind()]).toEqual([false, ""]);
    await tap(box());
    await tap(byLabel("Save"));
    const receipt = a.save.mock.calls[0][1];
    expect(receipt.lines.filter((l) => l.kind === "regular")).toHaveLength(1);
  });

  it("gives no box to a line with a discount or to a deposit, and none after the kind is set to offer", async () => {
    await toReview(api(priceBookOn));
    const names = () => [...g.root.querySelectorAll(".rz-bon-haken")].map((b) => b.getAttribute("aria-label"));
    expect(names()).toContain("Confirm KIWI GOLD as regular price");
    expect(names().join()).not.toContain("HAFERDRINK");
    expect(names().join()).not.toContain("PFAND EINWEG");
    const select = g.root.querySelectorAll("select")[0];
    await act(() => {
      select.value = "offer";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(names()).not.toContain("Confirm KIWI GOLD as regular price");
  });

  it("shows an earlier pack size as a suggestion and fills it only on a tap", async () => {
    const a = api({ hints: ["500 g"], ...priceBookOn });
    await toReview(a);
    expect(cell("Pack", 0).value).toBe("");
    await tap(byLabel("Suggested 500 g"));
    expect(cell("Pack", 0).value).toBe("500 g");
    expect(byLabel("Suggested 500 g")).toBeUndefined();
  });

  it("shows pack, kind, the mark and the price book box only when the price book is in use, the item always", async () => {
    const parts = () => ({
      cells: ["Item", "Pack", "Price kind"].map((l) => !!cell(l, 0)),
      marks: g.root.querySelectorAll(".rz-bon-haken").length,
      cols: g.root.querySelectorAll(".rz-bon-haken-feld").length,
      text: g.root.textContent ?? "",
    });
    await toReview(api());
    let p = parts();
    expect(p.cells).toEqual([true, false, false]);
    expect([p.marks, p.cols]).toEqual([0, 0]);
    expect(p.text).not.toContain("regular price");
    expect(p.text).not.toContain("price book");
    expect(g.root.querySelector("li.rz-bon-zeile button[aria-label^='Remove line']")).toBeTruthy();
    expect(cell("Qty", 0)).toBeTruthy();
    expect(cell("Unit price", 0)).toBeTruthy();
    await act(() => render(null, g.root));
    await toReview(api(priceBookOn));
    p = parts();
    expect(p.cells).toEqual([true, true, true]);
    expect(p.marks).toBeGreaterThan(2);
    expect(p.cols).toBe(g.root.querySelectorAll("li.rz-bon-zeile").length);
    expect(p.text).toContain("price book");
  });

  it("keeps the item and the kind the reader found when the price book is off", async () => {
    const a = api();
    await toReview(a);
    await type(cell("Item", 1), "Haferdrink");
    await tap(byLabel("Save"));
    const lines = a.save.mock.calls[0][1].lines;
    expect(lines.find((l) => l.name === "HAFERDRINK")).toMatchObject({ item: "Haferdrink", kind: "offer" });
  });

  it("saves the item and the kind too when the price book is on", async () => {
    const a = api(priceBookOn);
    await toReview(a);
    await type(cell("Item", 1), "Haferdrink");
    await tap(byLabel("Save"));
    const lines = a.save.mock.calls[0][1].lines;
    expect(lines.find((l) => l.name === "HAFERDRINK")).toMatchObject({ item: "Haferdrink", kind: "offer" });
  });

  it("puts hints, the duplicate warning and the sum check into one band under the head, the warning first", async () => {
    const a = api({ duplicate: vi.fn(async () => "Privat/Kassenbons/2026/old.md") });
    await toReview(a);
    await flush();
    const bands = g.root.querySelectorAll(".rz-bon-band");
    expect(bands).toHaveLength(1);
    expect(bands[0].classList.contains("rz-hinweis-warn")).toBe(true);
    expect(bands[0].getAttribute("role")).toBeNull();
    const text = bands[0].textContent ?? "";
    expect(text).toContain("already saved: Privat/Kassenbons/2026/old.md");
    expect(text).toContain("Total €9.35 matches the lines");
    expect(text).not.toContain("Total matches");
    expect(text.indexOf("already saved")).toBeLessThan(text.indexOf("matches the lines"));
    expect(g.root.querySelectorAll(".rz-hinweis").length).toBe(1);
    expect(g.root.querySelector(".rz-sr")?.textContent).toBe("This receipt is already saved.");
    const kids = [...g.root.querySelector(".rz-bon")!.children];
    expect(kids.indexOf(bands[0])).toBeLessThan(kids.indexOf(g.root.querySelector(".rz-bon-liste")!));
  });

  it("names a tax table that does not match the lines in the band", async () => {
    await toReview(api());
    expect(band()?.textContent).not.toContain("tax table");
    await type(cell("Total", 0), "4,00");
    expect(band()?.textContent).toContain("tax table does not match class");
  });

  it("shows a matching total as a success band and a difference as the amount", async () => {
    await toReview(api());
    expect(band()?.classList.contains("rz-hinweis-ok")).toBe(true);
    expect(band()?.textContent).toBe("Total matches: €9.35");
    await type(cell("Total", 0), "4,00");
    expect(band()?.textContent).toContain("by €0.84 (€10.19 instead of €9.35)");
  });

  it("names a duplicate and still allows saving", async () => {
    const a = api({ duplicate: vi.fn(async () => "Privat/Kassenbons/2026/old.md") });
    await toReview(a);
    await flush();
    expect(g.root.textContent).toContain("already saved: Privat/Kassenbons/2026/old.md");
    expect(byLabel("Save")!.disabled).toBe(false);
  });

  it("warns that a receipt without a time is a weaker duplicate key", async () => {
    const a = api({ duplicate: vi.fn(async () => "x.md") });
    await toReview(a);
    await type(cell("Time"), "");
    await flush();
    const more = g.root.querySelector<HTMLDetailsElement>(".rz-bon-band-mehr");
    expect(more?.open).toBe(false);
    expect(more?.textContent).toContain("Without a time");
    expect(more?.querySelector("summary")?.getAttribute("aria-label")).toBe("Show more about the duplicate check");
  });

  it("blocks Save for a date that is no date, and for an empty store name", async () => {
    await toReview(api());
    await type(cell("Date"), "2026-02-31");
    expect(byLabel("Save")!.disabled).toBe(true);
    await type(cell("Date"), "2026-12-04");
    expect(byLabel("Save")!.disabled).toBe(false);
    await type(cell("Store"), "///");
    expect(byLabel("Save")!.disabled).toBe(true);
  });

  it("asks to confirm a store the plugin does not know", async () => {
    await toReview(api());
    expect(g.root.textContent).not.toContain("does not know this store");
    await type(cell("Store"), "Beispielmarkt");
    expect(g.root.textContent).toContain("does not know this store");
  });

  it("offers to keep the original only for a file, off unless the setting presets it", async () => {
    await toReview(api({ original: true }));
    const box = keepBox();
    expect(box.disabled).toBe(false);
    expect(box.checked).toBe(false);
    expect(g.root.textContent).toContain("card numbers and TSE data included");
  });

  it("presets the box from the setting, and the user can still switch it off for this receipt", async () => {
    const a = api({ original: true, keepOriginalPreset: true });
    await toReview(a);
    const box = keepBox();
    expect(box.checked).toBe(true);
    await tap(box);
    await tap(byLabel("Save"));
    expect(a.save.mock.calls[0][2]).toBe(false);
  });

  it("has no original for pasted text", async () => {
    await toReview(api({ keepOriginalPreset: true }));
    const box = keepBox();
    expect(box.disabled).toBe(true);
    expect(box.checked).toBe(false);
    expect(g.root.textContent).toContain("Pasted text has no original");
  });

  it("shows a failed save and stays in the review", async () => {
    const a = api({ save: vi.fn(async () => ({ ok: false as const, message: "Disk full." })) });
    await toReview(a);
    await tap(byLabel("Save"));
    expect(g.root.querySelector('[role="alert"]')?.textContent).toContain("Disk full.");
    expect(g.root.querySelectorAll("li.rz-bon-zeile").length).toBeGreaterThan(0);
  });

  it("discarding without corrections goes back to the import at once and writes nothing", async () => {
    const a = api();
    await toReview(a);
    await tap(byLabel("Discard"));
    expect(a.save).not.toHaveBeenCalled();
    expect(g.root.querySelector(".rz-bon-import")).not.toBeNull();
  });

  it("has a sticky footer with Discard first and Save as the one primary button, and the failed save directly above them", async () => {
    await toReview(api({ save: vi.fn(async () => ({ ok: false as const, message: "Disk full." })) }));
    const foot = g.root.querySelector(".rz-bon-fuss")!;
    const buttons = [...foot.querySelectorAll("button")];
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(["Discard", "Save"]);
    expect(foot.querySelectorAll(".rz-knopf-haupt")).toHaveLength(1);
    expect(buttons[1].classList.contains("rz-knopf-haupt")).toBe(true);
    await tap(buttons[1]);
    expect(foot.firstElementChild?.textContent).toContain("Disk full.");
  });

  it("asks before discarding corrections, and keeps them when the user keeps reviewing", async () => {
    const a = api();
    await toReview(a);
    await tap(g.root.querySelector('button[aria-label="Remove line KIWI GOLD"]'));
    const first = byLabel("Discard");
    await tap(first);
    // The question has buttons of its own: the click that opened it never lands on the answer (the safe one is left, as in the recipe editor).
    expect(first?.isConnected).toBe(false);
    expect([...g.root.querySelectorAll(".rz-bon-fuss button")].map((b) => b.textContent?.trim())).toEqual([
      "Keep reviewing",
      "Discard",
    ]);
    expect(g.root.querySelector(".rz-bon-fuss-frage")?.textContent).toContain("Discard your corrections?");
    expect(g.root.querySelector(".rz-bon-import")).toBeNull();
    await tap(byLabel("Keep reviewing"));
    expect(g.root.querySelector(".rz-bon-fuss-frage")).toBeNull();
    expect(document.activeElement?.textContent?.trim()).toBe("Discard");
    await tap(byLabel("Discard"));
    await tap(byLabel("Discard"));
    expect(g.root.querySelector(".rz-bon-import")).not.toBeNull();
    expect(a.save).not.toHaveBeenCalled();
  });

  it("Back in the review leads to the import step, not out of the page, and asks after corrections", async () => {
    const left = vi.fn();
    const a = api();
    g.root.classList.add("rz-app");
    await act(() => render(h(ReceiptsPage, { api: a, onBack: left }), g.root));
    await type(await area(), REWE_BON);
    await tap(byLabel("Read text"));
    const back = () => g.root.querySelector<HTMLElement>(".rz-ue-titelzeile button");
    await tap(back());
    expect(left).not.toHaveBeenCalled();
    expect(g.root.querySelector(".rz-bon-import")).not.toBeNull();
    await type(await area(), REWE_BON);
    await tap(byLabel("Read text"));
    await tap(g.root.querySelector('button[aria-label="Remove line KIWI GOLD"]'));
    await tap(back());
    expect(g.root.querySelector(".rz-bon-fuss-frage")).not.toBeNull();
    await tap(byLabel("Discard"));
    expect(g.root.querySelector(".rz-bon-import")).not.toBeNull();
    expect(left).not.toHaveBeenCalled();
  });
});

describe("leaving the review by Esc and while saving", () => {
  it("gives Esc the way back: it asks after a correction, answers the question with keep reviewing, and is gone on the import step", async () => {
    const back = vi.fn<(b: (() => void) | null) => void>();
    g.root.classList.add("rz-app");
    await act(() => render(h(ReceiptsPage, { api: api(), onBack: () => undefined, registerBack: back }), g.root));
    const last = () => back.mock.calls[back.mock.calls.length - 1][0];
    expect(last()).toBeNull();
    await type(await area(), REWE_BON);
    await tap(byLabel("Read text"));
    expect(last()).toBeTypeOf("function");
    await tap(g.root.querySelector('button[aria-label="Remove line KIWI GOLD"]'));
    await act(() => last()!());
    expect(g.root.querySelector(".rz-bon-fuss-frage")).not.toBeNull();
    await act(() => last()!());
    expect(g.root.querySelector(".rz-bon-fuss-frage")).toBeNull();
    await act(() => last()!());
    await tap(byLabel("Discard"));
    expect(g.root.querySelector(".rz-bon-import")).not.toBeNull();
    expect(last()).toBeNull();
  });

  it("does not leave while a save is on its way", async () => {
    let done: (v: SaveOutcome) => void = () => undefined;
    const a = api({ save: vi.fn(() => new Promise<SaveOutcome>((r) => (done = r))) });
    await toReview(a);
    await tap(byLabel("Save"));
    expect(byLabel("Discard")?.disabled).toBe(true);
    await tap(g.root.querySelector(".rz-ue-titelzeile button"));
    expect(g.root.querySelector(".rz-bon-fuss")).not.toBeNull();
    await act(async () =>
      done({ ok: true, path: "x.md", folder: "f", chain: "REWE", date: "2026-12-04", totalCents: 935 }),
    );
    // The save goes through the session (one at a time for the view), which takes a few more ticks.
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    expect(g.root.textContent).toContain("Receipt saved");
  });
});

describe("the AI route for a picture", () => {
  const picture = { name: "bon.png", data: new ArrayBuffer(4), kind: "image" as const, fileKind: "png" as const };
  const withPicture = (over: Partial<ReceiptsApi> = {}) =>
    api({
      pickFromVault: vi.fn(async () => ({ name: "bon.png", size: 4, read: async () => new ArrayBuffer(4) })),
      readFile: vi.fn(async () => ({ ok: false as const, message: "This is a picture.", aiSource: picture })),
      ...over,
    });

  it("names the provider and what the picture holds before the click, and sends nothing until then", async () => {
    const a = withPicture();
    await mount(a);
    await tap(byLabel("Choose from Obsidian"));
    const text = g.root.textContent ?? "";
    expect(text).toContain("Google Gemini");
    expect(text).toContain("model gem-1");
    expect(text).toContain("card");
    expect(text).toContain("TSE data");
    expect(text).toContain("only after your click");
    expect(a.readWithAi).not.toHaveBeenCalled();
    await tap(byLabel("Read with my AI"));
    expect(a.readWithAi).toHaveBeenCalledTimes(1);
    expect(a.readWithAi).toHaveBeenCalledWith(picture, undefined);
    expect(g.root.querySelectorAll("li.rz-bon-zeile").length).toBeGreaterThan(5);
  });

  it("has one main button: the offer of the AI, not the file, while a picture waits for the click", async () => {
    await mount(withPicture());
    expect(byLabel("Choose from Obsidian")!.classList.contains("rz-knopf-haupt")).toBe(true);
    await tap(byLabel("Choose from Obsidian"));
    expect(byLabel("Read with my AI")!.classList.contains("rz-knopf-haupt")).toBe(true);
    // The ways to a file are away while a file is chosen; "Remove" brings them back.
    expect(byLabel("Choose from Obsidian")).toBeUndefined();
    expect(g.root.querySelectorAll(".rz-knopf-haupt").length).toBe(1);
    await tap(byLabel("Remove"));
    expect(byLabel("Choose from Obsidian")).toBeDefined();
  });

  it("says that there is no AI and offers no button", async () => {
    const a = withPicture({ aiInfo: () => ({ state: "none", provider: "", model: "", unsure: false }) });
    await mount(a);
    await tap(byLabel("Choose from Obsidian"));
    expect(g.root.textContent).toContain("To read pictures you need your own AI");
    expect(byLabel("Read with my AI")).toBeUndefined();
    expect(a.readWithAi).not.toHaveBeenCalled();
  });

  it("says that the model takes no pictures and offers no button", async () => {
    await mount(withPicture({ aiInfo: () => ({ state: "no-images", provider: "Groq", model: "m-1", unsure: false }) }));
    await tap(byLabel("Choose from Obsidian"));
    expect(g.root.textContent).toContain("m-1 at Groq does not take pictures");
    expect(byLabel("Read with my AI")).toBeUndefined();
  });

  it("keeps the offer after a failed read and makes one request per click", async () => {
    const a = withPicture({ readWithAi: vi.fn(async () => ({ ok: false as const, message: "No date." })) });
    await mount(a);
    await tap(byLabel("Choose from Obsidian"));
    await tap(byLabel("Read with my AI"));
    expect(g.root.querySelector('[role="alert"]')?.textContent).toContain("No date.");
    expect(a.readWithAi).toHaveBeenCalledTimes(1);
    expect(byLabel("Read with my AI")).toBeDefined();
  });

  it("offers nothing for a pasted text that cannot be read", async () => {
    await mount(api());
    await type(await area(), "nothing useful");
    await tap(byLabel("Read text"));
    expect(byLabel("Read with my AI")).toBeUndefined();
  });

  it("tells the user to check the lines of an AI read before saving", async () => {
    const a = withPicture({
      readWithAi: vi.fn(async () => {
        const r = readReceiptText(REWE_BON);
        if (!r.ok) throw new Error("fixture");
        return {
          ok: true as const,
          draft: { receipt: r.receipt, source: "ai-photo" as const, packHints: r.receipt.lines.map(() => "") },
        };
      }),
    });
    await mount(a);
    await tap(byLabel("Choose from Obsidian"));
    await tap(byLabel("Read with my AI"));
    expect(g.root.textContent).toContain("Read by your AI, please compare with the receipt");
  });
});

describe("review of a receipt the general reader read", () => {
  const toGeneric = async (a: ReceiptsApi, text: string) => {
    await mount(a);
    await type(await area(), text);
    await tap(byLabel("Read text"));
  };
  const saveButton = () => g.root.querySelector<HTMLButtonElement>(".rz-knopf-haupt")!;

  it("says it was read by the general reader and saves with the chain found", async () => {
    const a = api();
    await toGeneric(a, LIDL_LIKE_BON);
    expect(g.root.textContent).toContain("General reader: please check");
    expect(g.root.textContent).toContain("Store read from the head: Lidl");
    expect(g.root.querySelectorAll(".rz-hinweis").length).toBe(1);
    expect(band()?.textContent).toContain("General reader: please check");
    expect(g.root.textContent).not.toContain("does not know this store");
    expect(saveButton().disabled).toBe(false);
    await tap(byLabel("Save"));
    expect(a.save.mock.calls[0][1].chain).toBe("Lidl");
  });

  it("asks for the chain with suggestions and cannot be saved without one", async () => {
    const a = api();
    await toGeneric(a, UNKNOWN_STORE_BON);
    expect(g.root.textContent).toContain("Store missing, please enter it");
    expect(saveButton().disabled).toBe(true);
    const field = cell("Store");
    expect(g.root.querySelectorAll(`datalist#${field.getAttribute("list")} option`).length).toBeGreaterThan(15);
    await type(field, "Frischemarkt Beispiel");
    expect(saveButton().disabled).toBe(false);
    await tap(saveButton());
    expect(a.save.mock.calls[0][1].chain).toBe("Frischemarkt Beispiel");
  });

  it("has no date: asks for it, blocks Save, and takes a picked 2026-12-04", async () => {
    await toGeneric(api(), "Lidl\nBrot 5,00 B\nSumme 5,00\nBar 5,00\n");
    expect(g.root.textContent).toContain("Date missing");
    expect(saveButton().disabled).toBe(true);
    await type(cell("Date"), "2026-12-04");
    expect(saveButton().disabled).toBe(false);
    expect(g.root.textContent).not.toContain("Date missing");
  });

  it("says in the same box that the chain reader could not read the bon", async () => {
    const text = REWE_BON.replace("Datum:   04.12.2026\nUhrzeit: 12:34:56 Uhr", "Bondatum: 04.12.2026 12:34");
    await toGeneric(api(), text);
    expect(g.root.textContent).toContain("The REWE reader could not read the receipt, the general reader did.");
    expect(g.root.querySelectorAll(".rz-hinweis").length).toBe(1);
    expect(band()?.textContent).toContain("The REWE reader could not read the receipt, the general reader did.");
  });

  it("does not say it for a REWE bon", async () => {
    await toReview(api());
    expect(g.root.textContent).not.toContain("general reader");
  });
});

describe("the AI offer in the review of a general read", () => {
  const GENERIC = `Kleinladen am Eck
Hauptstrasse 1

KAFFEE                   4,99
MILCH                    1,09
SUMME EUR                5,00
Datum: 05.12.2026
`;
  const generic = (over: Partial<ReceiptDraft> = {}, a: Partial<ReceiptsApi> = {}) => {
    const r = readReceiptText(GENERIC);
    if (!r.ok) throw new Error(`fixture: ${r.reason}`);
    const draft: ReceiptDraft = {
      receipt: r.receipt,
      source: "pdf",
      packHints: r.receipt.lines.map(() => ""),
      original: { name: "bon.pdf", data: new ArrayBuffer(4), kind: "pdf" },
      ...over,
    };
    return api({
      ...a,
      pickFromVault: vi.fn(async () => ({ name: "bon.pdf", size: 4, read: async () => new ArrayBuffer(4) })),
      readFile: vi.fn(async () => ({ ok: true as const, draft })),
    });
  };
  const open = async (a: ReceiptsApi) => {
    await mount(a);
    await tap(byLabel("Choose from Obsidian"));
  };

  it("offers the AI read when the lines differ from the printed total, with the same text before the click", async () => {
    const spy = vi.fn<ReceiptsApi["readWithAi"]>(async () => ({ ok: false, message: "x" }));
    const a = generic({}, { readWithAi: spy });
    await open(a);
    expect(g.root.textContent).toContain("differ from the total");
    expect(g.root.textContent).toContain("Your receipt goes to Google Gemini");
    expect(g.root.textContent).toContain("except in the original");
    expect(spy).not.toHaveBeenCalled();
    await tap(byLabel("Read with my AI"));
    expect(spy).toHaveBeenCalledTimes(1);
    const given = spy.mock.calls[0]?.[0];
    expect([given?.name, given?.kind, given?.fileKind, given?.data instanceof ArrayBuffer]).toEqual([
      "bon.pdf",
      "pdf",
      "pdf",
      true,
    ]);
  });
  it("offers nothing when the lines add up to the printed total", async () => {
    const sum = readReceiptText(GENERIC.replace("5,00", "6,08"));
    if (!sum.ok) throw new Error("fixture");
    await open(generic({ receipt: sum.receipt }));
    expect(g.root.textContent).not.toContain("differ from the total");
    expect(byLabel("Read with my AI")).toBeUndefined();
  });
  it("offers nothing without an original (pasted text)", async () => {
    await open(generic({ original: undefined, source: "text" }));
    expect(g.root.textContent).toContain("differ from the total");
    expect(byLabel("Read with my AI")).toBeUndefined();
  });
  it("offers nothing when no AI is set up", async () => {
    await open(generic({}, { aiInfo: () => ({ state: "none", provider: "", model: "", unsure: false }) }));
    expect(byLabel("Read with my AI")).toBeUndefined();
    expect(g.root.textContent).not.toContain("To read pictures you need");
  });
  it("keeps the band green for an AI read with a matching sum and a date, with one neutral line about where the lines come from", async () => {
    const ai = readReceiptText(REWE_BON);
    if (!ai.ok) throw new Error("fixture");
    const a = generic(
      {},
      {
        readWithAi: vi.fn(async () => ({
          ok: true as const,
          draft: { receipt: ai.receipt, source: "ai-photo" as const, packHints: ai.receipt.lines.map(() => "") },
        })),
      },
    );
    await open(a);
    await tap(byLabel("Read with my AI"));
    expect(band()?.classList.contains("rz-hinweis-ok")).toBe(true);
    expect(band()?.classList.contains("rz-hinweis-warn")).toBe(false);
    expect(band()?.querySelectorAll(".rz-bon-band-note")).toHaveLength(1);
    expect(band()?.textContent).toContain("Read by your AI");
  });
  it("marks an AI read without a store: yellow band, the reason, announced, and Save blocked", async () => {
    const ai = readReceiptText(REWE_BON);
    if (!ai.ok) throw new Error("fixture");
    const a = generic(
      {},
      {
        readWithAi: vi.fn(async () => ({
          ok: true as const,
          draft: {
            receipt: { ...ai.receipt, chain: "" },
            source: "ai-photo" as const,
            packHints: ai.receipt.lines.map(() => ""),
          },
        })),
      },
    );
    await open(a);
    await tap(byLabel("Read with my AI"));
    expect(band()?.classList.contains("rz-hinweis-warn")).toBe(true);
    expect(band()?.textContent).toContain("Store missing");
    expect(g.root.querySelector(".rz-sr")?.textContent).toBe("Store or date missing or not plausible.");
    expect(g.root.querySelector<HTMLButtonElement>(".rz-knopf-haupt")?.disabled).toBe(true);
  });

  it("replaces the draft with the AI read, and says where the strips meet in the same box as the check note", async () => {
    const ai = readReceiptText(REWE_BON);
    if (!ai.ok) throw new Error("fixture");
    const a = generic(
      {},
      {
        readWithAi: vi.fn(async () => ({
          ok: true as const,
          draft: {
            receipt: { ...ai.receipt, totalCents: 100 },
            source: "ai-photo" as const,
            packHints: ai.receipt.lines.map(() => ""),
          },
        })),
      },
    );
    await open(a);
    await tap(byLabel("Read with my AI"));
    const boxes = [...g.root.querySelectorAll(".rz-hinweis-warn")].filter((b) =>
      b.textContent?.includes("Read by your AI"),
    );
    expect(boxes).toHaveLength(1);
    expect(boxes[0].textContent).toContain("a line may be doubled or missing");
  });
});

describe("the date of a draft and the replaced draft", () => {
  const rewe = () => {
    const r = readReceiptText(REWE_BON);
    if (!r.ok) throw new Error("fixture");
    return r.receipt;
  };
  const withDraft = (draft: ReceiptDraft, over: Partial<ReceiptsApi> = {}) =>
    api({
      ...over,
      pickFromVault: vi.fn(async () => ({ name: "bon.pdf", size: 4, read: async () => new ArrayBuffer(4) })),
      readFile: vi.fn(async () => ({ ok: true as const, draft })),
    });
  const open = async (a: ReceiptsApi) => {
    await mount(a);
    await tap(byLabel("Choose from Obsidian"));
  };
  const saveButton = () => g.root.querySelector<HTMLButtonElement>(".rz-knopf-haupt")!;

  for (const [name, source, parser] of [
    ["an AI picture read", "ai-photo", "gem-1"],
    ["a chain reader", "pdf", "rewe"],
  ] as const) {
    it(`marks a missing date of ${name}, blocks Save and takes a picked date`, async () => {
      const receipt = { ...rewe(), date: "", parser };
      await open(withDraft({ receipt, source, packHints: receipt.lines.map(() => "") }));
      expect(g.root.textContent).toContain("Date missing, please pick it");
      expect(cell("Date").classList.contains("rz-bon-falsch")).toBe(true);
      expect(saveButton().disabled).toBe(true);
      await type(cell("Date"), "2026-12-09");
      expect(cell("Date").classList.contains("rz-bon-falsch")).toBe(false);
      expect(g.root.textContent).not.toContain("Date missing");
      expect(saveButton().disabled).toBe(false);
    });
  }

  const openDraft = async (over: Partial<Receipt>, parser = "rewe") => {
    const receipt = { ...rewe(), parser, ...over };
    const a = withDraft({ receipt, source: "pdf", packHints: receipt.lines.map(() => "") });
    await open(a);
    return a;
  };

  it.each([
    ["12.34", "12:34"],
    ["99:12", undefined],
  ])("drops or reads the stored time %j when the review opens, so the receipt can be saved", async (time, saved) => {
    const a = await openDraft({ time });
    expect(saveButton().disabled).toBe(false);
    expect(cell("Time").classList.contains("rz-bon-falsch")).toBe(false);
    await tap(saveButton());
    expect(a.save.mock.calls.at(-1)?.[1].time).toBe(saved);
  });

  it("marks a date after tomorrow or before 2000 in red, says why and blocks Save", async () => {
    await openDraft({ date: "2999-01-01" });
    expect(cell("Date").classList.contains("rz-bon-falsch")).toBe(true);
    expect(g.root.textContent).toContain("before 2000 or after tomorrow");
    expect(g.root.textContent).not.toContain("Date missing, please pick it");
    expect(saveButton().disabled).toBe(true);
    await type(cell("Date"), "1999-05-05");
    expect(saveButton().disabled).toBe(true);
    await type(cell("Date"), "2026-12-04");
    expect(saveButton().disabled).toBe(false);
    expect(cell("Date").classList.contains("rz-bon-falsch")).toBe(false);
  });

  it("keeps the old time and marks the field while a picker is half typed", async () => {
    await openDraft({});
    const time = cell("Time");
    Object.defineProperty(time, "validity", { value: { badInput: true }, configurable: true });
    await type(time, "");
    expect(time.classList.contains("rz-bon-falsch")).toBe(true);
    expect(saveButton().disabled).toBe(false);
    expect(g.root.textContent).toContain("12:34");
    expect(g.root.textContent).not.toContain("Without a time");
    Object.defineProperty(time, "validity", { value: { badInput: false }, configurable: true });
    await type(time, "13:05");
    expect(time.classList.contains("rz-bon-falsch")).toBe(false);
  });

  it("clears the time with its button and saves the receipt without one, and the field stays empty", async () => {
    const a = await openDraft({});
    expect(cell("Time").value).toBe("12:34");
    await tap(g.root.querySelector('button[aria-label="Remove time"]'));
    expect(cell("Time").value).toBe("");
    expect(g.root.querySelector('button[aria-label="Remove time"]')).toBeNull();
    expect(g.root.querySelector(".rz-bon-kopfzeile-text")?.textContent).not.toContain("12:34");
    await tap(saveButton());
    expect(a.save.mock.calls.at(-1)?.[1].time).toBeUndefined();
  });

  it("clears a time that was marked half typed, and takes a reset that comes as a change event", async () => {
    await openDraft({});
    const time = cell("Time");
    Object.defineProperty(time, "validity", { value: { badInput: true }, configurable: true });
    await type(time, "");
    expect(time.classList.contains("rz-bon-falsch")).toBe(true);
    await tap(g.root.querySelector('button[aria-label="Remove time"]'));
    expect(cell("Time").classList.contains("rz-bon-falsch")).toBe(false);
    expect(cell("Time").value).toBe("");
    Object.defineProperty(time, "validity", { value: { badInput: false }, configurable: true });
    await type(cell("Time"), "13:05");
    expect(g.root.querySelector(".rz-bon-kopfzeile-text")?.textContent).toContain("13:05");
    const t = cell("Time");
    await act(async () => {
      t.value = "";
      t.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(g.root.querySelector(".rz-bon-kopfzeile-text")?.textContent).not.toContain("13:05");
  });

  it("does not write over a date typed digit by digit, and marks the year 0002 as out of range", async () => {
    await openDraft({});
    const date = cell("Date");
    await type(date, "0002-12-04");
    expect(cell("Date").value).toBe("0002-12-04");
    expect(cell("Date").classList.contains("rz-bon-falsch")).toBe(true);
    expect(g.root.textContent).toContain("before 2000 or after tomorrow");
    expect(saveButton().disabled).toBe(true);
    await type(date, "0202-12-04");
    expect(cell("Date").value).toBe("0202-12-04");
    await type(date, "2026-12-04");
    expect(cell("Date").classList.contains("rz-bon-falsch")).toBe(false);
  });

  it("empties the field itself when the time is cleared, also one that is half typed, and puts the focus on the row, never in the input", async () => {
    await openDraft({});
    const time = cell("Time");
    Object.defineProperty(time, "validity", { value: { badInput: true }, configurable: true });
    time.value = "09:15";
    await type(time, "");
    time.value = "09:15";
    await tap(g.root.querySelector('button[aria-label="Remove time"]'));
    expect(cell("Time").value).toBe("");
    expect(cell("Time").defaultValue).toBe("");
    expect(g.root.ownerDocument.activeElement).not.toBe(cell("Time"));
    expect(g.root.ownerDocument.activeElement).toBe(cell("Time").closest(".rz-bon-zelle-reihe"));
  });

  it("ignores a change that a picker, still open at the tap on the clear button, sends after it, and says the time was removed", async () => {
    const a = await openDraft({});
    const old = cell("Time");
    const focus = vi.spyOn(old, "focus");
    old.focus();
    focus.mockClear();
    expect(g.root.ownerDocument.activeElement).toBe(old);
    await tap(g.root.querySelector('button[aria-label="Remove time"]'));
    await act(async () => {
      old.value = "12:34";
      old.dispatchEvent(new Event("change", { bubbles: true }));
      old.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(focus).not.toHaveBeenCalled();
    expect(cell("Time").value).toBe("");
    expect(g.root.querySelector(".rz-bon-kopfzeile-text")?.textContent).not.toContain("12:34");
    expect(g.root.querySelector('.rz-bon-zelle-reihe [role="status"]')?.textContent).toBe("Time removed");
    await tap(saveButton());
    expect(a.save.mock.calls.at(-1)?.[1].time).toBeUndefined();
  });

  it("shows and saves the AI read after it replaces the general read, not the first read", async () => {
    const first = {
      ...rewe(),
      parser: GENERIC_PARSER,
      date: "2026-12-01",
      totalCents: 99999,
      lines: rewe().lines.slice(0, 1),
    };
    const ai = { ...rewe(), date: "2026-12-05", totalCents: 222, parser: "gem-1" };
    const a = withDraft(
      {
        receipt: first,
        source: "pdf",
        packHints: [""],
        original: { name: "bon.pdf", data: new ArrayBuffer(4), kind: "pdf" },
      },
      {
        readWithAi: vi.fn(async () => ({
          ok: true as const,
          draft: { receipt: ai, source: "ai-photo" as const, packHints: ai.lines.map(() => "") },
        })),
      },
    );
    await open(a);
    expect(cell("Date").value).toBe("2026-12-01");
    await tap(byLabel("Read with my AI"));
    expect(cell("Date").value).toBe("2026-12-05");
    await tap(saveButton());
    const [draft, saved] = a.save.mock.calls[0];
    expect(draft.source).toBe("ai-photo");
    expect([saved.date, saved.totalCents, saved.lines.length]).toEqual(["2026-12-05", 222, ai.lines.length]);
  });
});
