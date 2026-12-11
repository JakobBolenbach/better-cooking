// Receipts in the vault (ADR 0014, part 1): reads a picked PDF or pasted text into a draft for the review, proposes items from the earlier receipts,
// names a duplicate, and on "Save" writes one note per receipt into `<receipts folder>/<year>/` and, only if the user chose, the original into the
// attachments folder beside it. Nothing is written before the user confirms; a failed save leaves no half note and no stray original (the note is written first, the original after it). The pure parts are
// src/receiptNote.ts, src/receiptPlaces.ts, src/receiptMatch.ts and src/receipts/. Tested in tests/receiptsService.test.ts.
import { Notice, normalizePath, type App, type TFile } from "obsidian";
import { joinPath } from "./folder";
import { errorText } from "./failedText";
import { tr, type Key } from "./i18n";
import type { ListFiles } from "./listFiles";
import { priceComparisonOn } from "./priceSwitch";
import { eligibleStop, feedRowsOf } from "./receiptFeed";
import type { FeedRequest, FeedSummary } from "./receiptFeedWrite";
import { linkTarget } from "./storesCells";
import { parseStoresNote } from "./storesNote";
import type { NoteLang } from "./noteFormat";
import { buildMemory, propose, type Memory, type NoteChoices } from "./receiptMatch";
import { dedupOf, finalize, frontMatterOf, noteText, problems, receiptFileBase, yearOf } from "./receiptNote";
import type { ReceiptFound } from "./moveNotesPlan";
import { insideAny } from "./receiptWatch";
import { ReceiptIndex, type ReceiptEntry } from "./receiptIndex";
import { attachmentsFolder, placeSet, writeFolder } from "./receiptPlaces";
import { readReceiptPdf } from "./receipts/readPdf";
import { readReceiptText, type ImportFailure, type ImportResult } from "./receipts/readReceipt";
import { RECEIPT_MAX_BYTES } from "./receipts/textLines";
import { RECEIPT_MAX_FILE_BYTES, fileKind, type FileKind } from "./receiptFile";
import { readWithVision, type Pictured, type ReceiptVision, type VisionInfo } from "./receiptsAi";
import type { Receipt, ReceiptSource } from "./receipts/types";
import { createNote, ensureFolder, findFile, findFolder, pathTaken } from "./vaultNames";
import type { Settings } from "./settings";

/** What the plugin gives the service. */
export interface ReceiptsHost {
  app: App;
  noteLang: () => NoteLang;
  settings: () => Pick<Settings, "receiptsFolder" | "keepReceiptOriginal" | "shopExperimental">;
  lists: Pick<ListFiles, "settle" | "receipts" | "layout" | "storesPath" | "besideDir">;
  /** The Stores note: its text, and the price book rows of a receipt (ADR 0014, part 6). */
  stores: { read: () => Promise<string>; feedReceipt: (req: FeedRequest) => Promise<FeedSummary> };
  /** The user's own AI for pictures (ADR 0014, route 2, src/receiptVision.ts); without it the route says there is no AI. */
  vision?: ReceiptVision;
}

/** A read receipt for the review: the lines to correct, the pack sizes earlier receipts suggest (never filled in), and the bytes of the original (in memory only). */
export interface ReceiptDraft {
  receipt: Receipt;
  source: ReceiptSource;
  /** Per line: the pack size an earlier receipt of the chain had for the same printed name; "" when none. */
  packHints: string[];
  original?: { name: string; data: ArrayBuffer; kind?: FileKind };
}

/** What the AI route can read on a click: the bytes of a picture or of a PDF whose text could not be read. Held in memory only. */
export interface AiSource extends Pictured {
  name: string;
  fileKind: FileKind;
}

/**
 * A failure may carry `aiSource`: the page then offers the AI route on a click (nothing is sent before). `quiet` says the message is no error but the plain
 * fact that this file has no reader of our own (a picture, a PDF that is a scan): the page shows it as calm text under the chosen file, not as a warning.
 */
export type ReadOutcome =
  { ok: true; draft: ReceiptDraft } | { ok: false; message: string; aiSource?: AiSource; quiet?: boolean };
/** What Save did to the price book: the counts, or why it could not (the receipt itself is saved either way). */
export type FeedOutcome = FeedSummary | { error: string };
export type SaveOutcome =
  | {
      ok: true;
      path: string;
      folder: string;
      /** What was written (the chain cut to the safe set, the day, the printed total), so that the page says what it saved, not what was typed. */
      chain: string;
      date: string;
      totalCents: number;
      fed?: FeedOutcome;
    }
  | { ok: false; message: string };

const FAILURES: Record<ImportFailure, Key> = {
  size: "receiptsErrSize",
  pages: "receiptsErrPages",
  items: "receiptsErrItems",
  scan: "receiptsErrScan",
  failed: "receiptsErrFailed",
  empty: "receiptsErrEmpty",
  layout: "receiptsErrLayout",
  total: "receiptsErrTotal",
  lines: "receiptsErrLines",
};

/** The name of a kept original: the receipt's name and the extension of what was read (a PDF or a picture). */
const originalName = (base: string, kind: FileKind = "pdf"): string => `${base}.${kind}`;

/**
 * Failures of a text PDF after which the pages may go to the user's own AI as pictures (on a click). A record over every `ImportFailure`, so that a new
 * failure of the readers has to be decided here: a file that is too big, too long or broken is not offered, a text no reader could read is.
 */
const OFFERS_AI: Record<ImportFailure, boolean> = {
  size: false,
  pages: false,
  items: false,
  failed: false,
  empty: false,
  scan: true,
  layout: true,
  lines: true,
  total: true,
};

/** A marked note as the name matching and the duplicate check read it (from its text, through the index). */
interface Known extends NoteChoices {
  path: string;
  dedup: string;
  /** The raw `original` field (a link), or "". */
  original: string;
}

const knownOf = (e: ReceiptEntry): Known => ({
  path: e.path,
  dedup: e.fields.dedup,
  original: e.fields.original,
  chain: e.fields.chain,
  date: e.fields.date,
  lines: e.lines ?? [],
});

export class ReceiptsService {
  /** What was read from the marked notes, once per change time, by the rule of ADR 0014 "Reading the marker and the fields for the readers" (src/receiptIndex.ts). */
  readonly index: ReceiptIndex;

  constructor(private host: ReceiptsHost) {
    this.index = new ReceiptIndex({ vault: host.app.vault, metadataCache: host.app.metadataCache });
  }

  private get vault() {
    return this.host.app.vault;
  }

  private places(): string[] {
    return placeSet(this.host.settings().receiptsFolder, this.host.noteLang(), this.host.lists.besideDir());
  }

  /** The folder a new receipt goes to: the setting, else the layout's place or the other one that holds a marked receipt (src/receiptPlaces.ts). */
  async folder(): Promise<string> {
    await this.host.lists.settle();
    await this.host.lists.receipts.settle(this.places());
    return writeFolder({
      explicit: this.host.settings().receiptsFolder,
      layout: this.host.lists.layout.current(),
      lang: this.host.noteLang(),
      base: this.host.lists.besideDir(),
      exists: (p) => findFolder(this.vault, p) !== null,
      holds: (p) => this.host.lists.receipts.holds(p),
    });
  }

  /**
   * The marked receipts of every place of the set (ADR 0014 "Reading more than one place"), each with the path of the original its `original` link
   * resolves to: what the move command moves (ADR 0015 step 5). Only a note whose head was read and carries the marker counts; one that cannot be read is left out.
   */
  async markedReceipts(): Promise<ReceiptFound[]> {
    await this.host.lists.settle();
    await this.host.lists.receipts.settle(this.places());
    const out: ReceiptFound[] = [];
    for (const place of this.places()) {
      for (const f of this.host.lists.receipts.files(place)) {
        const k = await this.readNote(f);
        if (k)
          out.push({
            place,
            note: f.path,
            ...(k.fields.original ? { original: this.originalPath(k.fields.original, f.path) } : {}),
          });
      }
    }
    return out;
  }

  /** The vault path a link `[[path|alias]]` in the field `original` resolves to, when the file is there. */
  private originalPath(link: string, from: string): string | undefined {
    const target = /^\[\[([^\]|#]+)/.exec(link.trim())?.[1]?.trim();
    if (!target) return undefined;
    const cache = this.host.app.metadataCache as {
      getFirstLinkpathDest?: (l: string, f: string) => { path: string } | null;
    };
    return cache?.getFirstLinkpathDest?.(target, from)?.path ?? findFile(this.vault, target)?.path;
  }

  // ---------------------------------------------------------------- reading a file or a text

  /** A PDF: a file over the size cap is refused before its bytes are read at all. */
  async readPdf(name: string, size: number, read: () => Promise<ArrayBuffer>): Promise<ReadOutcome> {
    if (size > RECEIPT_MAX_BYTES) return this.draftOf({ ok: false, reason: "size" }, "pdf");
    const data = await read();
    // pdf.js transfers the buffer it is given to its worker and leaves it empty: it reads a copy, and the original keeps its bytes.
    const r = await readReceiptPdf(data.slice(0));
    const out = await this.draftOf(r, "pdf", { name, data, kind: "pdf" });
    // A PDF whose text could not be read may go to the user's own AI as pictures, on a click (ADR 0014, route 2).
    return !out.ok && !r.ok && OFFERS_AI[r.reason]
      ? { ...out, aiSource: { name, data, kind: "pdf", fileKind: "pdf" }, quiet: r.reason === "scan" }
      : out;
  }

  /**
   * A file the user picked, from the device or from the vault (or a drop): a PDF is read as above, a picture is offered to
   * the user's own AI and nothing is read or sent yet, anything else is refused. The kind comes from the first bytes, not from the name or the type the
   * system gives: a file is read up to 15 MB to see them, and a PDF is then held to its own cap of 5 MB.
   */
  async readFile(name: string, size: number, read: () => Promise<ArrayBuffer>): Promise<ReadOutcome> {
    if (size > RECEIPT_MAX_FILE_BYTES)
      return { ok: false, message: tr(/\.pdf$/i.test(name) ? "receiptsErrSize" : "receiptsErrImageSize") };
    const data = await read();
    const kind = fileKind(data);
    if (kind === "pdf") return this.readPdf(name, data.byteLength, async () => data);
    if (!kind) return { ok: false, message: tr("receiptsErrType") };
    return {
      ok: false,
      message: tr("receiptsImageIntro"),
      aiSource: { name, data, kind: "image", fileKind: kind },
      quiet: true,
    };
  }

  /** What the page says before the click on "Read with my AI": the provider and model of the AI `aiId` (the one the user chose), and whether the click can do anything. */
  visionInfo(aiId: string | undefined): VisionInfo {
    return this.host.vision?.info(aiId) ?? { state: "none", provider: "", model: "", unsure: false };
  }

  /** A request to the AI is on its way (one at a time: a second click, or a second page, waits). */
  private aiBusy = false;

  /** The AI route, only on the user's click: one request with the pictures to the AI the user chose (`aiId`, fixed before anything is awaited), the answer checked, then a draft for the review. One request at a time. */
  async readWithAi(source: AiSource, aiId: string | undefined): Promise<ReadOutcome> {
    if (this.aiBusy) return { ok: false, message: tr("receiptsAiBusy") };
    this.aiBusy = true;
    let r;
    try {
      r = await readWithVision(this.host.vision, { kind: source.kind, data: source.data.slice(0) }, aiId);
    } finally {
      this.aiBusy = false;
    }
    if (!r.ok) return { ok: false, message: r.message };
    return this.draftOf({ ok: true, receipt: r.receipt }, "ai-photo", {
      name: source.name,
      data: source.data,
      kind: source.fileKind,
    });
  }

  async readText(text: string): Promise<ReadOutcome> {
    return this.draftOf(readReceiptText(text), "text");
  }

  private async draftOf(
    r: ImportResult,
    source: ReceiptSource,
    original?: ReceiptDraft["original"],
  ): Promise<ReadOutcome> {
    if (!r.ok) return { ok: false, message: tr(FAILURES[r.reason]) };
    const memory = await this.memory();
    const lines = r.receipt.lines.map((l) => ({ ...l, item: propose(memory, r.receipt.chain, l).item }));
    const packHints = r.receipt.lines.map((l) => propose(memory, r.receipt.chain, l).packHint);
    return {
      ok: true,
      draft: { receipt: { ...r.receipt, lines }, source, packHints, ...(original ? { original } : {}) },
    };
  }

  // ---------------------------------------------------------------- the earlier receipts

  /** Is a path inside one of the places? (The events of the index are only kept for these.) */
  inPlaces(path: string): boolean {
    return insideAny(path, this.places());
  }

  /** The notes of every place of the set, each path once (the places do not lie inside one another). The markers are not settled here: the readers read each note themselves and check the marker in its text; `settle` stays with `folder()` and the move. */
  placeFiles(): TFile[] {
    const all = this.places().flatMap((p) => this.host.lists.receipts.files(p));
    return [...new Map(all.map((f) => [f.path, f])).values()];
  }

  /** The marked notes of the places, each read once per change time (a note without the marker is never read as a receipt). */
  private async known(): Promise<Known[]> {
    const out: Known[] = [];
    for (const f of this.placeFiles()) {
      const k = await this.readNote(f);
      if (k) out.push(knownOf(k));
    }
    return out;
  }

  /** The entry of a note read from its text; undefined without the marker or when the note cannot be read. */
  private async readNote(f: TFile): Promise<ReceiptEntry | undefined> {
    try {
      return await this.index.body(f);
    } catch {
      return undefined;
    }
  }

  private async memory(): Promise<Memory> {
    return buildMemory(await this.known());
  }

  /** The path of a marked note that has the same dedup hash in any place (the review names it; the user may still save). */
  async duplicate(r: Receipt): Promise<string | undefined> {
    const dedup = dedupOf(finalize(r));
    return (await this.known()).find((k) => k.dedup === dedup)?.path;
  }

  // ---------------------------------------------------------------- saving

  /**
   * Writes the receipt the user confirmed: the note with all its fields first, then the original if the user chose it, then the link to the
   * original in the note. If a step fails, what was written before is trashed again, so there is no half note and no stray original.
   */
  async save(draft: ReceiptDraft, edited: Receipt, keepOriginal: boolean, feed = false): Promise<SaveOutcome> {
    const receipt = finalize(edited);
    if (problems(receipt).length) return { ok: false, message: tr("receiptsSaveFailed", { error: tr("failed") }) };
    const written: TFile[] = [];
    try {
      const folder = await this.folder();
      const dedup = dedupOf(receipt);
      const year = await ensureFolder(this.vault, joinPath(folder, yearOf(receipt)));
      const base = this.freeBase(year, receipt, dedup);
      const file = await createNote(this.vault, year, base, base, noteText(receipt, this.host.noteLang()));
      written.push(file);
      await this.setFields(file, frontMatterOf(receipt, { source: draft.source }));
      if (keepOriginal && draft.original) {
        const original = await this.writeOriginal(folder, base, draft.original.data, draft.original.kind);
        written.push(original);
        await this.setFields(file, { original: `[[${original.path}]]` });
      }
      this.index.forget(file.path);
      return {
        ok: true,
        path: file.path,
        folder,
        chain: receipt.chain,
        date: receipt.date,
        totalCents: receipt.totalCents,
        ...(feed && priceComparisonOn(this.host.settings()) ? { fed: await this.feed(file, receipt) } : {}),
      };
    } catch (e) {
      for (const f of written)
        await this.host.app.fileManager.trashFile(f).catch(() => new Notice(tr("receiptsFileLeft", { file: f.path })));
      return { ok: false, message: tr("receiptsSaveFailed", { error: errorText(e) }) };
    }
  }

  // ---------------------------------------------------------------- the price book

  /** The stop of the Stores note that would carry the receipt's prices (ADR 0014 "Store"); undefined when no stop of the chain is in use. */
  async priceBookStop(chain: string): Promise<string | undefined> {
    return eligibleStop(await this.host.stores.read(), chain);
  }

  /** The vault path a link of a Source cell resolves to, from the Stores note. */
  private resolveLink(target: string, from: string): TFile | undefined {
    const cache = this.host.app.metadataCache as { getFirstLinkpathDest?: (l: string, f: string) => TFile | null };
    return cache?.getFirstLinkpathDest?.(target, from) ?? findFile(this.vault, `${target}.md`) ?? undefined;
  }

  /** The text of a link to a receipt note that Obsidian resolves from the Stores note: the shortest form, else the path without `.md`. */
  private linkTo(file: TFile, from: string): string {
    const cache = this.host.app.metadataCache as {
      fileToLinktext?: (f: TFile, from: string, omit?: boolean) => string;
    };
    return linkTarget(cache?.fileToLinktext?.(file, from, true)) ?? file.path.replace(/\.md$/, "");
  }

  /**
   * The rows of the saved receipt into the price book. A row belongs to a receipt only if its link resolves to a note that carries the marker (read from
   * the head of the note, not from the folder); every other row is a hand row and is not looked at. A failure leaves the saved receipt as it is.
   */
  private async feed(file: TFile, receipt: Receipt): Promise<FeedOutcome> {
    try {
      const from = this.host.lists.storesPath();
      const text = await this.host.stores.read();
      const targets = new Set(parseStoresNote(text).prices.flatMap((p) => (p.fields.note ? [p.fields.note] : [])));
      const owner = new Map<string, string>();
      for (const t of targets) {
        const f = this.resolveLink(t, from);
        if (f && (await this.readNote(f))) owner.set(t, f.path);
      }
      const note = this.linkTo(file, from);
      owner.set(note, file.path);
      return await this.host.stores.feedReceipt({
        note,
        notePath: file.path,
        chain: receipt.chain,
        date: receipt.date,
        rows: feedRowsOf(receipt),
        owner: (t) => owner.get(t),
      });
    } catch (e) {
      return { error: errorText(e) };
    }
  }

  private setFields(file: TFile, fields: Record<string, unknown>): Promise<void> {
    return this.host.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
      for (const [k, v] of Object.entries(fields)) fm[k] = v;
    });
  }

  /** The first file name that is free in the year folder: 6 characters of the id, then 8, then a counter. */
  private freeBase(dir: string, r: Receipt, dedup: string): string {
    for (let n = 0; n < 100; n++) {
      const base = receiptFileBase(r, dedup, n);
      if (!pathTaken(this.vault, joinPath(dir, `${base}.md`))) return base;
    }
    return receiptFileBase(r, dedup, 100);
  }

  private async writeOriginal(folder: string, base: string, data: ArrayBuffer, kind?: FileKind): Promise<TFile> {
    const dir = await ensureFolder(
      this.vault,
      attachmentsFolder(folder, this.host.noteLang(), this.host.lists.besideDir()),
    );
    let n = 0;
    let path = joinPath(dir, originalName(base, kind));
    while (pathTaken(this.vault, path)) path = joinPath(dir, originalName(`${base} ${++n}`, kind));
    return this.vault.createBinary(normalizePath(path), data);
  }

  /** Opens a saved note. */
  async open(path: string): Promise<void> {
    const file = findFile(this.vault, path);
    if (file) await this.host.app.workspace.getLeaf("tab").openFile(file);
    else new Notice(tr("receiptsNoteMissing", { path }));
  }
}
