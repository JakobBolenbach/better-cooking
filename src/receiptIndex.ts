// The in-memory index of the receipt notes and the reading rule of ADR 0014 "Reading the marker and the fields for the readers", built from the public API
// only (`cachedRead`, `getFileCache`, the events `create`, `modify`, `changed`, `rename`, `delete` and the first `resolved`, `TFile.stat.mtime`).
// One entry per path, kept for the change time it was built under; an entry is built from one source and never mixes cache and text:
//  - body readers (the name matching, the category totals) take the text of the note (`cachedRead`, or the text `changed` hands over);
//  - readers without a body (month, chain, duplicate check, marker) take the metadata cache entry only while it counts as current (the first `resolved`
//    of the session has come and the path is not in the open set), else the text.
// The open set holds the paths that got a `create` or `modify` and wait for their `changed`. Obsidian types only as types; tested in tests/receiptIndex.test.ts.
import type { CachedMetadata, TFile } from "obsidian";
import { readHead, readLines, RECEIPT_KEY, RECEIPT_VALUE } from "./receiptNote";
import type { ReceiptLine } from "./receipts/types";

/** The front matter fields the readers use, all as text (the text of a note and the cache give numbers and words differently). */
export interface ReceiptFields {
  chain: string;
  date: string;
  time: string;
  total: string;
  currency: string;
  deposit: string;
  dedup: string;
  original: string;
}

/** One marked note. `lines` is there when the entry was built from the text of the note. */
export interface ReceiptEntry {
  path: string;
  fields: ReceiptFields;
  lines?: ReceiptLine[];
}

interface Stored {
  mtime: number;
  /** undefined: the note carries no marker. */
  entry?: ReceiptEntry;
}

/** What the index needs of Obsidian. */
export interface IndexHost {
  vault: { cachedRead: (f: TFile) => Promise<string> };
  metadataCache?: { getFileCache: (f: TFile) => Pick<CachedMetadata, "frontmatter"> | null };
}

const FIELDS: (keyof ReceiptFields)[] = ["chain", "date", "time", "total", "currency", "deposit", "dedup", "original"];

const text = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");

const fieldsOf = (get: (k: string) => unknown): ReceiptFields =>
  Object.fromEntries(FIELDS.map((k) => [k, text(get(k))])) as unknown as ReceiptFields;

/** The entry of a note from its text (front matter and table of one string), or undefined without the marker. */
export function entryFromText(path: string, body: string): ReceiptEntry | undefined {
  const head = readHead(body);
  if (head?.[RECEIPT_KEY] !== RECEIPT_VALUE) return undefined;
  return { path, fields: fieldsOf((k) => head[k]), lines: readLines(body) };
}

export class ReceiptIndex {
  private stored = new Map<string, Stored>();
  private open = new Set<string>();
  private resolvedYet = false;
  private listeners = new Set<() => void>();

  constructor(private host: IndexHost) {}

  // ---------------------------------------------------------------- events

  /** The first `resolved` of the session: the cache is indexed. A plugin that starts after that (enabled while Obsidian runs) calls this at start. */
  resolved(): void {
    this.resolvedYet = true;
  }

  /** `create` or `modify` of a note after the layout was ready: its cache entry may not be parsed yet. */
  opened(path: string): void {
    this.open.add(path);
    this.stored.delete(path);
  }

  /** The cache parsed a file (`changed`): `data` is the text that version was built from. */
  changed(file: TFile, data: string): void {
    this.open.delete(file.path);
    if (file.extension.toLowerCase() === "md")
      this.stored.set(file.path, { mtime: file.stat.mtime, entry: entryFromText(file.path, data) });
    this.notify();
  }

  deleted(path: string): void {
    this.open.delete(path);
    this.stored.delete(path);
    this.notify();
  }

  /** The open state moves to the new path (`changed` does not fire for a rename); the entry is dropped. */
  renamed(path: string, old: string): void {
    if (this.open.delete(old)) this.open.add(path);
    this.stored.delete(old);
    this.stored.delete(path);
    this.notify();
  }

  /** A note was written by the plugin: its entry is read again. */
  forget(path: string): void {
    this.stored.delete(path);
  }

  /** Called after a change of a note; returns how to stop. */
  onChange(f: () => void): () => void {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  }

  private notify(): void {
    for (const f of this.listeners) f();
  }

  // ---------------------------------------------------------------- reading

  private current(f: TFile): Stored | undefined {
    const s = this.stored.get(f.path);
    return s && s.mtime === f.stat.mtime ? s : undefined;
  }

  /** The metadata cache entry counts as current: the first `resolved` has come and the path waits for no `changed`. */
  private cacheCurrent(path: string): boolean {
    return this.resolvedYet && !this.open.has(path);
  }

  /** The entry of a marked note from its text, stored only when the note did not change during the read; undefined without the marker. */
  private async fromText(f: TFile): Promise<ReceiptEntry | undefined> {
    const mtime = f.stat.mtime;
    const entry = entryFromText(f.path, await this.host.vault.cachedRead(f));
    if (f.stat.mtime === mtime) this.stored.set(f.path, { mtime, entry });
    return entry;
  }

  /** The text of a note: for readers that need its table. Throws when the file cannot be read. */
  async body(f: TFile): Promise<ReceiptEntry | undefined> {
    const had = this.current(f);
    if (had && (!had.entry || had.entry.lines)) return had.entry;
    return this.fromText(f);
  }

  /** The fields of a note, without its table where the cache may be trusted. Throws when the file cannot be read. */
  async head(f: TFile): Promise<ReceiptEntry | undefined> {
    const had = this.current(f);
    if (had) return had.entry;
    const fm = this.cacheCurrent(f.path) ? this.host.metadataCache?.getFileCache(f)?.frontmatter : undefined;
    if (!fm) return this.fromText(f);
    const entry = fm[RECEIPT_KEY] === RECEIPT_VALUE ? { path: f.path, fields: fieldsOf((k) => fm[k]) } : undefined;
    this.stored.set(f.path, { mtime: f.stat.mtime, entry });
    return entry;
  }
}
