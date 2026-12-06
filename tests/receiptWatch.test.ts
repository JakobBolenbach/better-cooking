// The events of the receipt index (ADR 0014): create and modify only from the layout being ready on (the create of every existing file while the vault
// loads is never seen), only paths inside the places, rename moves the open state, a late plugin waits for the first resolved like any other.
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
  return { TFile };
});

import { TFile } from "obsidian";
import { ReceiptIndex } from "../src/receiptIndex";
import { insideAny, watchReceipts } from "../src/receiptWatch";

const NOTE = "---\nbetter-cooking: receipt\nchain: Cache\ndate: 2026-03-05\ntotal: 1\n---\n";

function setup(layoutReady: boolean) {
  const handlers = new Map<string, ((...a: never[]) => void)[]>();
  const on = (name: string, f: (...a: never[]) => void) => {
    handlers.set(name, [...(handlers.get(name) ?? []), f]);
    return { name };
  };
  let ready: (() => void) | undefined;
  const cached = { frontmatter: { "better-cooking": "receipt", chain: "Cache", date: "2026-03-05", total: 1 } };
  const app = {
    workspace: { layoutReady, onLayoutReady: (f: () => void) => (layoutReady ? f() : (ready = f)) },
    metadataCache: { on, getFileCache: () => cached },
    vault: { on, cachedRead: async () => NOTE.replace("Cache", "Text") },
  };
  const plugin = { app, registerEvent: () => undefined } as never;
  const index = new ReceiptIndex({ vault: app.vault, metadataCache: app.metadataCache });
  watchReceipts(plugin, index, (p) => insideAny(p, ["Kassenbons"]));
  const fire = (name: string, ...args: unknown[]) => handlers.get(name)?.forEach((f) => f(...(args as never[])));
  return { index, fire, handlers, layout: () => ready?.() };
}

const file = (path: string) => new (TFile as unknown as new (p: string) => TFile)(path);

describe("watchReceipts", () => {
  it("registers create and modify only when the layout is ready", () => {
    const s = setup(false);
    expect(s.handlers.has("create")).toBe(false);
    s.layout();
    expect(s.handlers.has("create")).toBe(true);
    expect(s.handlers.has("modify")).toBe(true);
  });

  it("puts a modified note of the places in the open set, so its head is read, and trusts the cache for the others", async () => {
    const s = setup(true);
    s.fire("resolved");
    const a = file("Kassenbons/2026/a.md");
    const b = file("Kassenbons/2026/b.md");
    s.fire("modify", a);
    expect((await s.index.head(a))?.fields.chain).toBe("Text");
    expect((await s.index.head(b))?.fields.chain).toBe("Cache");
  });

  it("ignores a note outside the places", async () => {
    const s = setup(true);
    s.fire("resolved");
    const out = file("Other/a.md");
    s.fire("modify", out);
    expect((await s.index.head(out))?.fields.chain).toBe("Cache");
  });

  it("leaves the open set when the cache has parsed the file", async () => {
    const s = setup(true);
    s.fire("resolved");
    const a = file("Kassenbons/2026/a.md");
    s.fire("modify", a);
    a.stat.mtime = 2;
    s.fire("changed", a, NOTE.replace("Cache", "New"));
    expect((await s.index.head(a))?.fields.chain).toBe("New");
  });

  it("does not trust the cache for a plugin that starts after the layout was ready, until the first resolved comes", async () => {
    const late = setup(true);
    expect((await late.index.head(file("Kassenbons/a.md")))?.fields.chain).toBe("Text");
    late.fire("resolved");
    expect((await late.index.head(file("Kassenbons/b.md")))?.fields.chain).toBe("Cache");
    expect((await setup(false).index.head(file("Kassenbons/a.md")))?.fields.chain).toBe("Text");
  });

  it("does not tell the index about the delete of a note outside the places", () => {
    const s = setup(true);
    const seen = vi.fn();
    s.index.onChange(seen);
    s.fire("delete", file("Other/a.md"));
    expect(seen).not.toHaveBeenCalled();
    s.fire("delete", file("Kassenbons/2026/a.md"));
    expect(seen).toHaveBeenCalledTimes(1);
  });
});
