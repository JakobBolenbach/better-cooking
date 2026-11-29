// The review path of improvement proposals (ADR 0007): what the dialog shows and does, who may apply, and when.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));
vi.mock("../src/notice", () => import("./stubs/obsidianFake"));

import { actions, notices } from "./stubs/obsidianFake";
import { parseRecipe } from "../src/parse";
import { recipeNote } from "../src/recipeNote";
import { setLanguage } from "../src/i18n";
import { DEFAULT_FORMAT } from "../src/noteFormat";
import { fingerprints, storedHashes } from "../src/fingerprint";
import { isEditablePart } from "../src/refetch";
import { COVER, NOTE, PROPOSAL, TIMELINE, backups, first, firstVersion, job, proposalText, setup } from "./improveFake";

const MIN = 60_000;

beforeEach(() => {
  notices.length = 0;
  actions.length = 0;
  setLanguage("de");
  vi.stubGlobal("window", { setTimeout: vi.fn(() => 1), clearTimeout: vi.fn() });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-27T10:00:00Z"));
});
afterEach(() => vi.useRealTimers());

/** Another device's job: the proposal is held back ten minutes, then it waits for review. */
const toReview = async (s: ReturnType<typeof setup>) => {
  await s.service.handle(PROPOSAL);
  vi.setSystemTime(Date.now() + 11 * MIN);
  await s.service.handle(PROPOSAL);
};

const view = (text: string) => ({ ...parseRecipe(NOTE, text), imageSrcs: [] });
/** A proposal with exactly the parts of the first version: only the import state differs. */
const sameParts = () =>
  recipeNote(first, { today: "2026-11-28", format: DEFAULT_FORMAT })
    .replace(/import: \w+/, "import: fertig")
    .replace("typ: rezept", "typ: rezept\nauftrag: rz-m1-0001");

describe("a proposal that changes nothing but the import state", () => {
  it("is shown as one change, 'import state', on another device, and applying it writes the state", async () => {
    const before = firstVersion();
    const s = setup({ [NOTE]: before, [PROPOSAL]: sameParts() }, [job({ device: "d2" })]);
    await toReview(s);
    const pre = await s.service.preview(NOTE);
    expect(pre).toMatchObject({ ok: true, via: "proposal", changes: [{ part: "state" }] });
    const done = await s.service.apply(NOTE, []);
    expect(done.ok).toBe(true);
    expect(parseRecipe("x", s.text(NOTE)).importState).toBe("fertig");
    expect(s.store.has(PROPOSAL)).toBe(false);
  });

  it("is applied at once on the starting device", async () => {
    const s = setup({ [NOTE]: firstVersion(), [PROPOSAL]: sameParts() });
    await s.service.handle(PROPOSAL);
    expect(parseRecipe("x", s.text(NOTE)).importState).toBe("fertig");
    expect(s.plugin.settings.jobs).toEqual([]);
  });

  it("lists a missing timeline graphic as a change of its own", async () => {
    const s = setup({ [NOTE]: firstVersion(), [PROPOSAL]: sameParts(), [TIMELINE]: "<svg/>" }, [job({ device: "d2" })]);
    await toReview(s);
    const pre = await s.service.preview(NOTE);
    expect(pre.ok && pre.changes.map((c) => c.part).sort()).toEqual(["state", "timeline"]);
  });
});

describe("Discard in the review dialog", () => {
  it("deletes the proposal with its images, closes the job and leaves the first version in the state it has without a job", async () => {
    const before = firstVersion();
    const s = setup({ [NOTE]: before, [PROPOSAL]: proposalText(), [COVER]: "i", [TIMELINE]: "<svg/>" }, [
      job({ device: "d2" }),
    ]);
    await toReview(s);
    expect(await s.service.discard(NOTE)).toMatchObject({ ok: true });
    const r = parseRecipe("x", s.text(NOTE));
    expect(r).toMatchObject({ importState: "fertig", title: "Linsensuppe" });
    expect(r.steps).toEqual([{ text: "Alles kochen." }]);
    expect([...s.store.keys()]).toEqual([NOTE]);
    expect(s.plugin.settings.jobs).toEqual([]);
    expect(backups(s)).toEqual([]);
    expect(s.service.mark([view(s.text(NOTE))])[0].improvement).toBeUndefined();
    expect(await s.service.discard(NOTE)).toMatchObject({ ok: false });
  });

  it("does not touch a note that no longer says 'offen'", async () => {
    const done = firstVersion().replace("import: offen", "import: fertig");
    const s = setup({ [NOTE]: done, [PROPOSAL]: proposalText() }, [job({ device: "d2", improve: true })]);
    await toReview(s);
    await s.service.discard(NOTE);
    expect(s.text(NOTE)).toBe(done);
  });
});

describe("a note without a fingerprint it can read", () => {
  const withoutHash = () => firstVersion().replace(/^import_hash:.*\n/m, "");
  it.each([
    ["none", withoutHash],
    ["one of another version", () => firstVersion().replace(/^import_hash:.*$/m, 'import_hash: "v9;title:abc"')],
    ["a broken one", () => firstVersion().replace(/^import_hash:.*$/m, 'import_hash: "kaputt"')],
  ])("always asks first, even on the starting device (%s)", async (_name, text) => {
    const before = text();
    const s = setup({ [NOTE]: before, [PROPOSAL]: proposalText() });
    await s.service.handle(PROPOSAL);
    expect(s.text(NOTE)).toBe(before);
    expect(s.store.has(PROPOSAL)).toBe(true);
    expect(s.service.mark([view(before)])[0].improvement).toBe("ready");
  });

  it("counts every part as edited by you: replaced only where ticked", async () => {
    const before = withoutHash();
    const s = setup({ [NOTE]: before, [PROPOSAL]: proposalText() });
    await s.service.handle(PROPOSAL);
    const pre = await s.service.preview(NOTE);
    expect(pre.ok && pre.edited.length).toBeGreaterThan(0);
    expect(pre.ok && pre.edited).toEqual(expect.arrayContaining(["title", "ingredients", "steps"]));
    // only the title ticked: it is replaced, the rest of the recipe stays (the import state is not a part you edit)
    expect((await s.service.apply(NOTE, ["title"])).ok).toBe(true);
    const r = parseRecipe("x", s.text(NOTE));
    expect(r.title).toBe("Rote Linsensuppe");
    expect(r.steps).toEqual([{ text: "Alles kochen." }]);
    expect(r.ingredients[0].ingredients).toEqual(["250 g Linsen", "1 Zwiebel"]);
  });
});

describe("the job after a dialog apply", () => {
  it("is closed on every device, whoever started it", async () => {
    const other = job({ id: "rz-m1-0009" });
    const s = setup({ [NOTE]: firstVersion(), [PROPOSAL]: proposalText() }, [job({ device: "d2" }), other]);
    await toReview(s);
    expect(s.plugin.settings.jobs).toHaveLength(2);
    await s.service.apply(NOTE, []);
    expect(s.plugin.settings.jobs).toEqual([other]);
  });

  it("is closed when there was nothing to write", async () => {
    const same = firstVersion().replace("import: offen", "import: fertig");
    const s = setup({ [NOTE]: same, [PROPOSAL]: sameParts() }, [job({ device: "d2" })]);
    await toReview(s);
    const r = await s.service.apply(NOTE, []);
    expect(r.ok).toBe(true);
    expect(s.plugin.settings.jobs).toEqual([]);
    expect(s.store.has(PROPOSAL)).toBe(false);
  });
});

describe("another device gives the starting device time", () => {
  it("shows only a hint for ten minutes, then the banner, and the job keeps the review", async () => {
    const before = firstVersion();
    const s = setup({ [NOTE]: before, [PROPOSAL]: proposalText() }, [job({ device: "d2" })]);
    await s.service.handle(PROPOSAL);
    expect(s.service.mark([view(before)])[0].improvement).toBe("waiting");
    expect(s.plugin.settings.jobs[0]).not.toHaveProperty("review");
    vi.setSystemTime(Date.now() + 9 * MIN);
    await s.service.handle(PROPOSAL);
    expect(s.service.mark([view(before)])[0].improvement).toBe("waiting");
    vi.setSystemTime(Date.now() + 2 * MIN);
    await s.service.handle(PROPOSAL);
    expect(s.service.mark([view(before)])[0].improvement).toBe("ready");
    expect(s.plugin.settings.jobs[0].review).toEqual({ proposal: PROPOSAL, target: NOTE });
  });

  it("shows the banner at once when the job is no longer known, failed or dropped", async () => {
    for (const jobs of [[], [job({ device: "d2", errorKey: "noImprovementArrived" as const })]]) {
      const before = firstVersion();
      const s = setup({ [NOTE]: before, [PROPOSAL]: proposalText() }, jobs);
      await s.service.handle(PROPOSAL);
      expect(s.service.mark([view(before)])[0].improvement).toBe("ready");
    }
  });

  it("does not wait on the device that started the job: the banner is for it when it must ask", async () => {
    const before = firstVersion().replace("- 1 Zwiebel", "- 2 Zwiebeln");
    const s = setup({ [NOTE]: before, [PROPOSAL]: proposalText() });
    await s.service.handle(PROPOSAL);
    expect(s.service.mark([view(before)])[0].improvement).toBe("ready");
  });
});

describe("a job that is not an improvement job", () => {
  it("never applies on its own: the user is asked", async () => {
    const before = firstVersion();
    const s = setup({ [NOTE]: before, [PROPOSAL]: proposalText() }, [job({ improve: undefined })]);
    await s.service.handle(PROPOSAL);
    expect(s.text(NOTE)).toBe(before);
    expect(s.service.mark([view(before)])[0].improvement).toBe("ready");
  });
});

describe("the dialog shows the proposal against the note", () => {
  it("gives the note's and the proposal's version of every changed part, as plain data", async () => {
    const s = setup(
      {
        [NOTE]: firstVersion().replace("- 1 Zwiebel", "- 2 Zwiebeln"),
        [PROPOSAL]: proposalText().replace("1 l Brühe", "1 l Brühe <% tp.x %>"),
      },
      [job({ device: "d2" })],
    );
    await toReview(s);
    const pre = await s.service.preview(NOTE);
    if (!pre.ok) throw new Error("preview");
    const c = pre.compare;
    expect(c?.title).toEqual({
      before: { kind: "text", text: "Linsensuppe" },
      after: { kind: "text", text: "Rote Linsensuppe" },
    });
    expect(c?.ingredients?.before).toEqual({
      kind: "ingredients",
      groups: [{ ingredients: ["250 g Linsen", "2 Zwiebeln"] }],
    });
    const after = c?.ingredients?.after;
    expect(after?.kind === "ingredients" && after.groups[0].ingredients[0]).toBe("250 g rote Linsen");
    expect(JSON.stringify(c?.steps?.after)).toContain("Zwiebel glasig dünsten.");
    // Defused like what would be written; the state has no part.
    expect(JSON.stringify(c)).not.toContain("<%");
    expect(c).not.toHaveProperty("state");
    expect(pre.processor).toBe("claude");
    expect(pre.unknown).toBe(false);
  });

  it("says that edits cannot be known for a note without a fingerprint", async () => {
    const note = firstVersion().replace(/^import_hash:.*\n/m, "");
    const s = setup({ [NOTE]: note, [PROPOSAL]: proposalText() }, [job({ device: "d2" })]);
    await toReview(s);
    const pre = await s.service.preview(NOTE);
    expect(pre).toMatchObject({ ok: true, unknown: true });
  });
});

describe("applying from the review dialog", () => {
  it("takes every part the user chose, writes the full fingerprint and offers Undo", async () => {
    const note = firstVersion().replace(/^import_hash:.*\n/m, "");
    const s = setup({ [NOTE]: note, [PROPOSAL]: proposalText() }, [job({ device: "d2" })]);
    await toReview(s);
    const pre = await s.service.preview(NOTE);
    if (!pre.ok) throw new Error("preview");
    const all = pre.changes.map((c) => c.part).filter((p) => isEditablePart(p));
    const done = await s.service.apply(NOTE, all, undefined, []);
    expect(done.ok).toBe(true);
    const r = parseRecipe("x", s.text(NOTE));
    expect(r.title).toBe("Rote Linsensuppe");
    expect(storedHashes(r)).toEqual(fingerprints(s.text(NOTE), DEFAULT_FORMAT.fields));
    // Undo is offered, and it brings the note back as it was.
    expect(notices).toContain("Verbessert: Rote Linsensuppe");
    actions[0].run();
    await vi.waitFor(() => expect(notices).toContain("Verbesserung zurückgenommen."));
    expect(s.text(NOTE)).not.toContain("Rote Linsensuppe");
  });

  it("leaves a part out that the user did not choose", async () => {
    const s = setup({ [NOTE]: firstVersion(), [PROPOSAL]: proposalText() }, [job({ device: "d2" })]);
    await toReview(s);
    const done = await s.service.apply(NOTE, [], undefined, ["steps"]);
    expect(done.ok).toBe(true);
    const r = parseRecipe("x", s.text(NOTE));
    expect(r.title).toBe("Rote Linsensuppe");
    expect(r.steps).toEqual([{ text: "Alles kochen." }]);
  });
});
