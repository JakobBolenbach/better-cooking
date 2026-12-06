// The reading rule of ADR 0014 "Reading the marker and the fields for the readers": body readers take the text, readers without a body take the metadata
// cache only while it counts as current (first `resolved` came, path not in the open set), one note never mixes cache and text, an entry is kept for
// its change time, and a note that changes while it is read is not stored. Invented notes.
import { describe, expect, it, vi } from "vitest";
import type { TFile } from "obsidian";
import { ReceiptIndex } from "../src/receiptIndex";

const note = (chain: string, total: string) =>
  `---\nbetter-cooking: receipt\nchain: ${chain}\ndate: 2026-03-05\ntotal: ${total}\n---\n\n## Lines\n\n| Printed name | Total |\n| --- | --- |\n| KIWI | 3,16 |\n`;

function setup(text = note("REWE", "10")) {
  const file = { path: "K/2026/a.md", extension: "md", stat: { mtime: 1 } } as unknown as TFile;
  const state = {
    text,
    cache: {
      frontmatter: { "better-cooking": "receipt", chain: "FROM CACHE", date: "2026-03-05", total: 11 },
    } as unknown,
  };
  const cachedRead = vi.fn(async () => state.text);
  const getFileCache = vi.fn(() => state.cache as never);
  const index = new ReceiptIndex({ vault: { cachedRead }, metadataCache: { getFileCache } });
  return { file, state, index, cachedRead, getFileCache };
}

describe("ReceiptIndex", () => {
  it("reads the text before the first resolved and does not ask the cache", async () => {
    const { file, index, cachedRead, getFileCache } = setup();
    expect((await index.head(file))?.fields.chain).toBe("REWE");
    expect(cachedRead).toHaveBeenCalledTimes(1);
    expect(getFileCache).not.toHaveBeenCalled();
  });

  it("takes the cache after the first resolved, as text fields never mixed with it", async () => {
    const { file, index, cachedRead } = setup();
    index.resolved();
    const e = await index.head(file);
    expect(e?.fields).toMatchObject({ chain: "FROM CACHE", total: "11" });
    expect(e?.lines).toBeUndefined();
    expect(cachedRead).not.toHaveBeenCalled();
  });

  it("reads the text again for a path in the open set (create or modify, no changed yet)", async () => {
    const { file, index, cachedRead } = setup();
    index.resolved();
    index.opened(file.path);
    expect((await index.head(file))?.fields.chain).toBe("REWE");
    expect(cachedRead).toHaveBeenCalledTimes(1);
  });

  it("leaves the open set on changed and then trusts the cache again", async () => {
    const { file, index, cachedRead, state } = setup();
    index.resolved();
    index.opened(file.path);
    file.stat.mtime = 2;
    index.changed(file, note("Penny", "5"));
    expect((await index.head(file))?.fields.chain).toBe("Penny");
    // the entry is the text the event handed over: no read was needed
    expect(cachedRead).not.toHaveBeenCalled();
    file.stat.mtime = 3;
    expect((await index.head(file))?.fields.chain).toBe("FROM CACHE");
    expect(state.cache).toBeTruthy();
  });

  it("moves the open state on rename, and the entry is dropped", async () => {
    const { file, index } = setup();
    index.resolved();
    index.opened("K/2026/old.md");
    index.renamed(file.path, "K/2026/old.md");
    expect((await index.head(file))?.fields.chain).toBe("REWE");
  });

  it("falls back to the text when the cache has no entry", async () => {
    const { file, index, state } = setup();
    index.resolved();
    state.cache = null;
    expect((await index.head(file))?.fields.chain).toBe("REWE");
  });

  it("body readers take the text and its table, also after resolved", async () => {
    const { file, index, cachedRead } = setup();
    index.resolved();
    await index.head(file);
    file.stat.mtime = 2;
    const e = await index.body(file);
    expect(e?.fields.chain).toBe("REWE");
    expect(e?.lines?.[0].totalCents).toBe(316);
    expect(cachedRead).toHaveBeenCalledTimes(1);
    await index.body(file);
    await index.head(file);
    expect(cachedRead).toHaveBeenCalledTimes(1);
  });

  it("reads a note once per change time and again when its mtime changes", async () => {
    const { file, index, cachedRead, state } = setup();
    await index.body(file);
    await index.body(file);
    expect(cachedRead).toHaveBeenCalledTimes(1);
    file.stat.mtime = 2;
    state.text = note("Penny", "5");
    expect((await index.body(file))?.fields.chain).toBe("Penny");
    expect(cachedRead).toHaveBeenCalledTimes(2);
  });

  it("does not store what it read while the note changed", async () => {
    const { file, index, cachedRead } = setup();
    cachedRead.mockImplementationOnce(async () => {
      file.stat.mtime = 2;
      return note("REWE", "10");
    });
    await index.body(file);
    await index.body(file);
    expect(cachedRead).toHaveBeenCalledTimes(2);
  });

  it("never reads a note without the marker as a receipt, and remembers that", async () => {
    const { file, index, cachedRead } = setup("---\ntitle: other\n---\nbody");
    expect(await index.body(file)).toBeUndefined();
    expect(await index.head(file)).toBeUndefined();
    expect(cachedRead).toHaveBeenCalledTimes(1);
  });

  it("tells the listeners after a change, a delete and a rename", () => {
    const { file, index } = setup();
    const f = vi.fn();
    const stop = index.onChange(f);
    index.changed(file, note("REWE", "1"));
    index.deleted(file.path);
    index.renamed("b.md", "a.md");
    expect(f).toHaveBeenCalledTimes(3);
    stop();
    index.deleted("x");
    expect(f).toHaveBeenCalledTimes(3);
  });
});
