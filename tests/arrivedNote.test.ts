// Regression guard for #720: a processor note that arrives the normal way is not written, byte for byte, in either
// note language. A write right after a sync collides with the next change from the processor.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));
vi.mock("../src/notice", () => import("./stubs/obsidianFake"));

import { reconcileJobs } from "../src/jobReconcile";
import { parseRecipe } from "../src/parse";
import { NOTE, setup } from "./improveFake";

beforeEach(() => vi.stubGlobal("window", { setTimeout: vi.fn(() => 1), clearTimeout: vi.fn() }));

const ID = "rz-m1-0001";
const german = `---\ntyp: rezept\nauftrag: ${ID}\nimport: fertig\nimport_fehler: ""\n---\n# Pizza\n\n## Zutaten\n- 500 g Mehl\n\n## Schritte\n1. Kneten.\n2. Backen. (Annahme: Zeit fehlt)\n`;
const english = `---\ntype: recipe\njob: ${ID}\nimport: done\n---\n# Pizza\n\n## Ingredients\n- 500 g flour\n\n## Steps\n1. Knead.\n2. Bake. (Assumption: no time given)\n`;

describe("a processor note arrives the normal way (#720)", () => {
  it.each([
    ["German", german],
    ["English", english],
    ["English with a byte order mark and CRLF", `\uFEFF${english.replace(/\n/g, "\r\n")}`],
  ])("%s: nothing is written", async (_, text) => {
    const s = setup({ [NOTE]: text }, []);
    const p = s.plugin as never as {
      settings: { jobs: unknown[] };
      improve: object;
      app: { vault: { process: () => unknown; modify: () => unknown } };
    };
    p.improve = { proposals: () => [], afterReconcile: async () => undefined };
    const process = vi.spyOn(p.app.vault, "process");
    const job = { id: ID, input: "https://example.org/r", kind: "webseite", since: Date.now() };
    p.settings.jobs = [{ ...job, processor: "claude", key: "example.org/r" }];
    const arrived = { ...parseRecipe(NOTE, text), job: ID };
    await reconcileJobs(p as never, [arrived] as never);
    expect(process).not.toHaveBeenCalled();
    expect(s.text(NOTE)).toBe(text);
  });
});
