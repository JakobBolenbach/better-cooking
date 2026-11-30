// A proposal discarded on a device that did not start its job (#160, ADR 0007): data.json tells the starting device,
// which closes the first version with the reason and removes the job, instead of running into the timeout.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));
vi.mock("../src/notice", () => import("./stubs/obsidianFake"));

import { notices } from "./stubs/obsidianFake";
import { parseRecipe } from "../src/parse";
import { setLanguage } from "../src/i18n";
import { withDiscarded } from "../src/improveJobs";
import { isOpenImprove } from "../src/improveBusy";
import { syncOpen } from "../src/importSync";
import { checkJobs } from "../src/processor";
import { DEFAULTS, type Settings } from "../src/settings";
import { merge3 } from "../src/settingsMerge";
import { NOTE, PROPOSAL, firstVersion, job, partialVersion, proposalText, setup } from "./improveFake";

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const later = (min: number) => vi.setSystemTime(Date.now() + min * MIN);
const settings = (jobs: Settings["jobs"]): Settings => ({ ...DEFAULTS, noteFormat: "de", jobs });
const hidden = () => withDiscarded([], "rz-m1-0001", Date.now())[0];

beforeEach(() => {
  notices.length = 0;
  setLanguage("de");
  vi.stubGlobal("window", { setTimeout: vi.fn(() => 1), clearTimeout: vi.fn() });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-30T10:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("withDiscarded", () => {
  it("marks a known job and gives up its review", () => {
    const review = { proposal: PROPOSAL, target: NOTE };
    const [j] = withDiscarded([job({ review })], "rz-m1-0001", 5);
    expect(j).toMatchObject({ id: "rz-m1-0001", device: "d1", discarded: true });
    expect(j.review).toBeUndefined();
  });
  it("adds a hidden record for a job unknown here, and leaves a marked job alone", () => {
    const jobs = withDiscarded([], "rz-m1-0001", 5, "github");
    expect(jobs).toEqual([
      { id: "rz-m1-0001", input: "", kind: "improve", since: 5, processor: "github", improve: true, discarded: true },
    ]);
    expect(withDiscarded(jobs, "rz-m1-0001", 9)).toBe(jobs);
  });
});

describe("a discarded job is let go", () => {
  it("is not open, does not keep the sync waiting and never times out", () => {
    const j = job({ discarded: true, since: 0 });
    expect(isOpenImprove(j)).toBe(false);
    expect(syncOpen(j, Date.now())).toBe(false);
    const r = checkJobs([j], [], () => undefined, Date.now());
    expect(r.pending).toEqual([j]);
  });
});

describe("merge3: the mark sticks (data.json)", () => {
  const started = () => job({ note: NOTE });
  it("the device that discarded keeps its mark when the job of the starting device comes in", () => {
    const out = merge3(settings([]), settings([hidden()]), settings([started()]));
    expect(out.jobs).toMatchObject([{ id: "rz-m1-0001", device: "d1", note: NOTE, discarded: true }]);
  });
  it("the starting device gets the mark and keeps its device, also from a hidden record", () => {
    const out = merge3(settings([started()]), settings([started()]), settings([hidden()]));
    expect(out.jobs).toMatchObject([{ id: "rz-m1-0001", device: "d1", note: NOTE, discarded: true }]);
  });
  it("a job removed by the starting device after it settled falls away on the other device", () => {
    const marked = { ...started(), discarded: true as const };
    expect(merge3(settings([marked]), settings([marked]), settings([])).jobs).toEqual([]);
  });
});

describe("the device that did not start the job discards the card", () => {
  const card = async (jobs: Settings["jobs"]) => {
    const s = setup({ [PROPOSAL]: proposalText() }, jobs, "d2");
    await s.service.handle(PROPOSAL);
    later(3);
    await s.service.handle(PROPOSAL);
    expect(s.service.orphanList()).toMatchObject([{ kind: "waiting" }]);
    expect(await s.service.orphan(PROPOSAL, "discard")).toMatchObject({ ok: true });
    expect(s.store.has(PROPOSAL)).toBe(false);
    return s;
  };
  it("a job unknown here: a hidden record carries the mark", async () => {
    const s = await card([]);
    expect(s.plugin.settings.jobs).toMatchObject([{ id: "rz-m1-0001", improve: true, discarded: true }]);
  });
  it("the job of the other device: it is kept with its device and marked", async () => {
    const s = await card([job()]);
    expect(s.plugin.settings.jobs).toMatchObject([{ id: "rz-m1-0001", device: "d1", discarded: true }]);
  });
  it("a card of an own job is closed here as before", async () => {
    const s = setup({ [PROPOSAL]: proposalText() }, [job()], "d1");
    await s.service.handle(PROPOSAL);
    later(3);
    await s.service.handle(PROPOSAL);
    await s.service.orphan(PROPOSAL, "discard");
    expect(s.plugin.settings.jobs).toEqual([]);
  });
});

describe("the device that started the job", () => {
  const reason = "Die Verbesserung wurde auf einem anderen Gerät verworfen. Es bleibt bei der ersten Fassung.";
  it("closes a partial first version with the reason, says so once and removes the job", async () => {
    const s = setup({ [NOTE]: partialVersion() }, [job({ discarded: true })], "d1");
    await s.service.afterReconcile(s.plugin.settings.jobs);
    const r = parseRecipe("x", s.text(NOTE));
    expect(r.importState).toBe("teilweise");
    expect(r.importError).toContain(reason);
    expect(r.job).toBe("rz-m1-0001");
    expect(s.plugin.settings.jobs).toEqual([]);
    expect(notices).toEqual([
      "Verbesserung von „Linsensuppe“ auf einem anderen Gerät verworfen. Es bleibt bei der ersten Fassung.",
    ]);
    // A stale data.json brings the job back: the note is closed already, nothing is said twice.
    await s.plugin.save({ jobs: [job({ discarded: true })] });
    await s.service.afterReconcile(s.plugin.settings.jobs);
    expect(notices).toHaveLength(1);
    expect(s.plugin.settings.jobs).toEqual([]);
  });
  it("closes a complete first version as finished, without an error line, and tells the user", async () => {
    const s = setup({ [NOTE]: firstVersion() }, [job({ discarded: true })], "d1");
    await s.service.afterReconcile(s.plugin.settings.jobs);
    const r = parseRecipe("x", s.text(NOTE));
    expect(r.importState).toBe("fertig");
    expect(r.importError).toBeFalsy();
    expect(notices).toHaveLength(1);
  });
  it("settles when the jobs change on another device (merge of data.json)", async () => {
    const s = setup({ [NOTE]: partialVersion() }, [job({ discarded: true })], "d1");
    s.service.jobsChanged();
    await vi.waitFor(() => expect(s.plugin.settings.jobs).toEqual([]));
    expect(parseRecipe("x", s.text(NOTE)).importError).toContain(reason);
  });
  it("drops a copy of the proposal that is still here, and the note waits for the settling", async () => {
    const s = setup({ [NOTE]: firstVersion(), [PROPOSAL]: proposalText() }, [job({ discarded: true })], "d1");
    await s.service.handle(PROPOSAL);
    expect(s.store.has(PROPOSAL)).toBe(false);
    expect(parseRecipe("x", s.text(NOTE)).title).toBe("Linsensuppe");
    expect(s.plugin.settings.jobs).toHaveLength(1);
  });
});

describe("another device with the mark", () => {
  it("leaves the job and the note to the starting device, and tidies the job up after seven days", async () => {
    const s = setup({ [NOTE]: firstVersion() }, [job({ discarded: true })], "d2");
    const before = s.text(NOTE);
    await s.service.afterReconcile(s.plugin.settings.jobs);
    expect(s.text(NOTE)).toBe(before);
    expect(s.plugin.settings.jobs).toHaveLength(1);
    expect(notices).toEqual([]);
    later((8 * DAY) / MIN);
    await s.service.afterReconcile(s.plugin.settings.jobs);
    expect(s.plugin.settings.jobs).toEqual([]);
  });
});
