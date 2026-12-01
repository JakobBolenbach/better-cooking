import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));
vi.mock("../src/notice", () => import("./stubs/obsidianFake"));

import { actions, notices } from "./stubs/obsidianFake";
import { parseRecipe } from "../src/parse";
import { setLanguage } from "../src/i18n";
import { assumptionInfo, CONFIRM_FIELDS } from "../src/assumptionState";
import { fingerprints, formatHash } from "../src/fingerprint";
import { DEFAULT_FORMAT } from "../src/noteFormat";
import { confirmNoteAssumptions } from "../src/assumptionService";
import { reconcileJobs } from "../src/jobReconcile";
import { NOTE, PROPOSAL, firstVersion, job, proposalText, setup } from "./improveFake";

beforeEach(() => {
  notices.length = 0;
  actions.length = 0;
  setLanguage("de");
  vi.stubGlobal("window", { setTimeout: vi.fn(() => 1), clearTimeout: vi.fn() });
});

const read = (t: string) => parseRecipe("x", t);
/** A proposal whose second step is an assumption; `extra` goes into its frontmatter. */
const assumed = (extra = "", state = "fertig") =>
  proposalText(extra, state).replace("Linsen und Brühe zugeben.", "Linsen und Brühe zugeben. (Annahme: Menge fehlt)");

describe("a proposal with assumed steps is merged", () => {
  it("the note becomes teilweise with the plugin's own sentence, whatever the processor said", async () => {
    const s = setup({ [NOTE]: firstVersion(), [PROPOSAL]: assumed() });
    await s.service.handle(PROPOSAL);
    expect(read(s.text(NOTE))).toMatchObject({
      importState: "teilweise",
      importError: "1 von 2 Schritten angenommen.",
    });
  });

  it("keeps a reason of the processor and adds the sentence last", async () => {
    const p = assumed("", "teilweise").replace(/import_fehler:.*/, "import_fehler: Mengen fehlen");
    const s = setup({ [NOTE]: firstVersion(), [PROPOSAL]: p });
    await s.service.handle(PROPOSAL);
    expect(read(s.text(NOTE)).importError).toBe("Mengen fehlen 1 von 2 Schritten angenommen.");
  });

  it("drops a confirmation and a fingerprint the processor wrote: the assumptions are pending", async () => {
    const forged = formatHash({ steps: "zzzz" });
    const s = setup({
      [NOTE]: firstVersion(),
      [PROPOSAL]: assumed(`\n${CONFIRM_FIELDS.de}: ${forged}\nimport_hash: ${forged}`),
    });
    await s.service.handle(PROPOSAL);
    const text = s.text(NOTE);
    expect(text).not.toContain(CONFIRM_FIELDS.de);
    expect(assumptionInfo(text, DEFAULT_FORMAT)).toMatchObject({ pending: true, confirmed: false });
  });

  it("a proposal without assumptions leaves the state as the proposal says", async () => {
    const s = setup({ [NOTE]: firstVersion(), [PROPOSAL]: proposalText() });
    await s.service.handle(PROPOSAL);
    expect(read(s.text(NOTE)).importState).toBe("fertig");
  });

  it("a new merge that replaces the steps makes an earlier confirmation invalid", async () => {
    const s = setup({ [NOTE]: firstVersion(), [PROPOSAL]: assumed() });
    await s.service.handle(PROPOSAL);
    await confirmNoteAssumptions(s.plugin as never, NOTE);
    expect(assumptionInfo(s.text(NOTE), DEFAULT_FORMAT).confirmed).toBe(true);
    s.plugin.settings.jobs = [job()];
    s.store.set(
      NOTE,
      s
        .text(NOTE)
        .replace(/^(job|auftrag):.*$/m, "auftrag: rz-m1-0001")
        .replace(/import: \w+/, "import: offen"),
    );
    s.store.set(PROPOSAL, assumed().replace("Zwiebel glasig dünsten.", "Zwiebel andünsten."));
    await s.service.handle(PROPOSAL);
    expect(assumptionInfo(s.text(NOTE), DEFAULT_FORMAT)).toMatchObject({ confirmed: false, pending: true });
  });
});

describe("confirming on the recipe page", () => {
  const merged = async () => {
    const s = setup({ [NOTE]: firstVersion(), [PROPOSAL]: assumed() });
    await s.service.handle(PROPOSAL);
    notices.length = 0;
    actions.length = 0;
    return s;
  };

  it("writes the field and lifts the note to fertig, with Undo that restores the note exactly", async () => {
    const s = await merged();
    const before = s.text(NOTE);
    expect(await confirmNoteAssumptions(s.plugin as never, NOTE)).toBe(true);
    const r = read(s.text(NOTE));
    expect(r).toMatchObject({ importState: "fertig", importError: undefined });
    expect(s.text(NOTE)).toContain(CONFIRM_FIELDS.de);
    expect(s.text(NOTE)).toContain("(Annahme: Menge fehlt)");
    expect(notices).toEqual(["Annahmen bestätigt."]);
    expect(actions).toHaveLength(1);
    actions[0].run();
    await new Promise((r) => setTimeout(r, 0));
    expect(s.text(NOTE)).toBe(before);
  });

  it("Undo does nothing when the note changed in between", async () => {
    const s = await merged();
    await confirmNoteAssumptions(s.plugin as never, NOTE);
    s.store.set(NOTE, `${s.text(NOTE)}\nNotiz`);
    actions[0].run();
    await new Promise((r) => setTimeout(r, 0));
    expect(s.text(NOTE)).toContain("Notiz");
    expect(s.text(NOTE)).toContain(CONFIRM_FIELDS.de);
  });

  it("refuses while an improvement runs for the note", async () => {
    const s = await merged();
    s.plugin.settings.jobs = [job()];
    expect(await confirmNoteAssumptions(s.plugin as never, NOTE)).toBe(false);
    expect(s.text(NOTE)).not.toContain(CONFIRM_FIELDS.de);
    expect(notices[0]).toContain("konnten nicht bestätigt werden");
  });

  it("refuses a note that is still offen and one without assumptions", async () => {
    const s = setup({ [NOTE]: firstVersion().replace("Alles kochen.", "Alles kochen. (Annahme)") }, []);
    expect(await confirmNoteAssumptions(s.plugin as never, NOTE)).toBe(false);
    const t = setup({ [NOTE]: firstVersion().replace("import: offen", "import: fertig") }, []);
    expect(await confirmNoteAssumptions(t.plugin as never, NOTE)).toBe(false);
  });
});

describe("a processor note arrives", () => {
  const hash = (t: string) => formatHash({ steps: fingerprints(t, DEFAULT_FORMAT.fields).steps });

  it("reconcile drops its confirmation and applies the assumption part, once, without a second write", async () => {
    const base = firstVersion().replace("Alles kochen.", "Alles kochen. (Annahme: geraten)");
    const forged = base
      .replace("import: offen", `import: fertig\n${CONFIRM_FIELDS.de}: ${hash(base)}\nimport_hash: ${hash(base)}`)
      .replace(/^auftrag:.*\n/m, "");
    const s = setup({ [NOTE]: forged }, []);
    const p = s.plugin as never as {
      settings: { jobs: unknown[] };
      improve: object;
      save: (x: object) => Promise<void>;
    };
    p.improve = { proposals: () => [], afterReconcile: async () => undefined };
    const id = "rz-m1-0001";
    const arrived = { ...parseRecipe(NOTE, forged), job: id };
    p.settings.jobs = [
      {
        id,
        input: "https://example.org/r",
        kind: "webseite",
        since: Date.now(),
        processor: "claude",
        key: "example.org/r",
      },
    ];
    await reconcileJobs(p as never, [arrived] as never);
    const text = s.text(NOTE);
    expect(text).not.toContain(CONFIRM_FIELDS.de);
    expect(text).not.toContain("import_hash");
    expect(read(text)).toMatchObject({ importState: "teilweise", importError: "1 von 1 Schritten angenommen." });
  });
});
