// The receipts service on a layout harness, shared by the tests of the service (tests/receiptsService.test.ts, tests/receiptsFeedService.test.ts). The test
// file must mock "obsidian" with a `TFile` class (see tests/receiptsService.test.ts).
import { vi } from "vitest";
import { ReceiptsService, type ReceiptDraft } from "../src/receiptsService";
import { readHead } from "../src/receiptNote";
import { layoutSetup } from "./layoutHarness";
import { REWE_BON } from "./receipts/fixtures";

type Setup = ReturnType<typeof layoutSetup>;

/** The service on a layout harness; `processFrontMatter` writes the keys into the head of the stored text like Obsidian does. */
export function setup(
  existing: string[] | Record<string, string> = {},
  o: Parameters<typeof layoutSetup>[1] = { newInstall: true },
) {
  const r: Setup = layoutSetup(existing, o);
  const trashed: string[] = [];
  const processFrontMatter = vi.fn(async (f: { path: string }, fn: (fm: Record<string, unknown>) => void) => {
    const text = r.texts.get(f.path) ?? "";
    const fm: Record<string, unknown> = { ...(readHead(text) ?? {}) };
    fn(fm);
    const body = text.replace(/^---\n[\s\S]*?\n---\n/, "");
    const head = Object.entries(fm).map(([k, v]) =>
      Array.isArray(v) ? `${k}:\n${v.map((x) => `  - ${x}`).join("\n")}` : `${k}: ${String(v)}`,
    );
    r.texts.set(f.path, `---\n${head.join("\n")}\n---\n${body}`);
  });
  const basename = (p: string) => p.slice(p.lastIndexOf("/") + 1).replace(/\.md$/, "");
  const app = {
    ...r.plugin.app,
    metadataCache: {
      ...r.plugin.app.metadataCache,
      getFirstLinkpathDest: (t: string) =>
        [...r.files.values()].find((f) => f.path === `${t}.md` || basename(f.path) === t) ?? null,
      fileToLinktext: (f: { path: string }) => basename(f.path),
    },
    fileManager: { processFrontMatter, trashFile: vi.fn(async (f: { path: string }) => void trashed.push(f.path)) },
  };
  // The price comparison is on here (the price book is fed); a test of the off case flips it.
  const flags = { shopExperimental: true };
  const service = new ReceiptsService({
    app: app as never,
    noteLang: r.plugin.noteLang,
    settings: () => ({ ...r.plugin.settings, ...flags }),
    lists: r.lists,
    stores: r.stores,
  });
  return { ...r, service, trashed, processFrontMatter, flags };
}

export const pdf = (n = 8) => new ArrayBuffer(n);

export async function draftOf(
  s: ReturnType<typeof setup>,
  text = REWE_BON,
  source: "pdf" | "text" = "text",
): Promise<ReceiptDraft> {
  const r = await s.service.readText(text);
  if (!r.ok) throw new Error(r.message);
  return { ...r.draft, source, ...(source === "pdf" ? { original: { name: "bon.pdf", data: pdf() } } : {}) };
}
