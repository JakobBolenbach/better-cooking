// "View and apply" on the card of a proposal whose job no note carries (#171, ADR 0007): the decision for the card, the
// compare-and-set of the note to the proposal's job, and the way on through the normal review of this device.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));
vi.mock("../src/notice", () => import("./stubs/obsidianFake"));

import { notices } from "./stubs/obsidianFake";
import { parseRecipe } from "../src/parse";
import { setLanguage } from "../src/i18n";
import { NOTE, PROPOSAL, backups, firstVersion, job, proposalText, setup } from "./improveFake";
import type { Job } from "../src/types";

const MIN = 60_000;
const timers: { ms: number }[] = [];

beforeEach(() => {
  notices.length = 0;
  timers.length = 0;
  setLanguage("de");
  vi.stubGlobal("window", { setTimeout: (_f: unknown, ms: number) => timers.push({ ms }), clearTimeout: vi.fn() });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-28T01:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const later = (min: number) => vi.setSystemTime(Date.now() + min * MIN);
const withSource = () => proposalText().replace(/^quelle:.*$/m, "quelle: https://example.org/r");
/** The note after the merge of the other device's edit: it kept the old `auftrag` and 'fertig'. */
const overwritten = () =>
  firstVersion().replace("auftrag: rz-m1-0001", "auftrag: rz-alt-0000").replace("offen", "fertig");
const noJobNote = () => overwritten().replace(/auftrag: .*\n/, "");

/** The card: the proposal is seen, and the grace period is over. */
async function onCard(note: string, jobs: Job[]) {
  const s = setup({ [PROPOSAL]: withSource(), [NOTE]: note }, jobs);
  await s.service.handle(PROPOSAL);
  later(3);
  await s.service.handle(PROPOSAL);
  return s;
}

describe("which card a proposal gets", () => {
  it("a job that failed here: at once the card to apply, with the auftrag the note had", async () => {
    const s = await onCard(overwritten(), [job({ since: Date.now(), error: "Abgelehnt" })]);
    expect(s.service.orphanList()).toMatchObject([
      { kind: "diverged", note: { path: NOTE, title: "Linsensuppe", job: "rz-alt-0000" } },
    ]);
  });
  it("a job that timed out here: the same", async () => {
    const s = await onCard(overwritten(), [job({ timedOut: true })]);
    expect(s.service.orphanList()).toMatchObject([{ kind: "diverged" }]);
  });
  it("an unknown job: waits for the sync time, then the card to apply; the note without any auftrag counts", async () => {
    const s = await onCard(noJobNote(), []);
    expect(s.service.orphanList()).toMatchObject([{ kind: "waiting", since: expect.any(Number) as number }]);
    later(24 * 60);
    await s.service.handle(PROPOSAL);
    const [card] = s.service.orphanList();
    expect(card).toMatchObject({ kind: "diverged", note: { path: NOTE } });
    expect(card.note?.job).toBeUndefined();
  });
  it("a job that is open here keeps the waiting card", async () => {
    const s = await onCard(overwritten(), [job({ since: Date.now() })]);
    expect(s.service.orphanList()).toMatchObject([{ kind: "waiting" }]);
  });
});

describe("'View and apply'", () => {
  it("binds the note to the job of the proposal as 'offen' and hands it to the review: a view, backup and undo like any other", async () => {
    const s = await onCard(overwritten(), [job({ since: Date.now(), error: "Abgelehnt" })]);
    const r = await s.service.orphan(PROPOSAL, "apply");
    expect(r).toEqual({ ok: true, review: NOTE });
    expect(parseRecipe("x", s.text(NOTE))).toMatchObject({
      job: "rz-m1-0001",
      importState: "offen",
      title: "Linsensuppe",
    });
    // The card is gone, the failed end of the job is not true any more, the review waits.
    expect(s.service.orphanList()).toEqual([]);
    const [j] = s.plugin.settings.jobs;
    expect(j).toMatchObject({ id: "rz-m1-0001", review: { proposal: PROPOSAL, target: NOTE } });
    expect(j).not.toHaveProperty("error");
    expect(s.service.mark([{ ...parseRecipe(NOTE, s.text(NOTE)), imageSrcs: [] }])[0].improvement).toBe("ready");
    // Not decided again by the event that the write causes, even on the device that started the job.
    await s.service.handle(PROPOSAL);
    expect(parseRecipe("x", s.text(NOTE)).title).toBe("Linsensuppe");
    expect(s.store.has(PROPOSAL)).toBe(true);
    // The normal review: what changes, then apply with a backup of the version before.
    const pre = await s.service.preview(NOTE);
    expect(pre).toMatchObject({ ok: true, via: "proposal" });
    expect((await s.service.apply(NOTE, [])).ok).toBe(true);
    expect(parseRecipe("x", s.text(NOTE))).toMatchObject({ title: "Rote Linsensuppe", importState: "fertig" });
    expect(backups(s)).toHaveLength(1);
    expect(s.store.has(PROPOSAL)).toBe(false);
    expect(s.plugin.settings.jobs).toEqual([]);
  });

  it("an unknown job gets a hidden record that holds the review; a note without auftrag is bound too", async () => {
    const s = await onCard(noJobNote(), []);
    later(24 * 60);
    await s.service.handle(PROPOSAL);
    expect(await s.service.orphan(PROPOSAL, "apply")).toEqual({ ok: true, review: NOTE });
    expect(parseRecipe("x", s.text(NOTE))).toMatchObject({ job: "rz-m1-0001", importState: "offen" });
    expect(s.plugin.settings.jobs).toMatchObject([{ id: "rz-m1-0001", improve: true, review: { target: NOTE } }]);
    expect((await s.service.apply(NOTE, [])).ok).toBe(true);
    expect(s.plugin.settings.jobs).toEqual([]);
  });

  it("changes nothing if the note carries another auftrag than when the card was built, says so and looks again", async () => {
    const s = await onCard(overwritten(), [job({ timedOut: true })]);
    const changed = overwritten().replace("rz-alt-0000", "rz-neu-1111");
    s.store.set(NOTE, changed);
    timers.length = 0;
    const r = await s.service.orphan(PROPOSAL, "apply");
    expect(r).toEqual({
      ok: false,
      message: "Die Notiz wurde inzwischen geändert, deshalb wurde nichts übernommen. Die Karte wird neu geprüft.",
    });
    expect(s.text(NOTE)).toBe(changed);
    expect(s.store.has(PROPOSAL)).toBe(true);
    expect(s.plugin.settings.jobs).toEqual([job({ timedOut: true })]);
    expect(timers).toHaveLength(1);
    // Looked at again, the card names the new auftrag.
    await s.service.handle(PROPOSAL);
    expect(s.service.orphanList()).toMatchObject([{ kind: "diverged", note: { job: "rz-neu-1111" } }]);
    expect(await s.service.orphan(PROPOSAL, "apply")).toMatchObject({ ok: true });
  });

  it("is refused for any other card", async () => {
    const s = setup({ [PROPOSAL]: proposalText() }, []);
    await s.service.handle(PROPOSAL);
    later(3);
    await s.service.handle(PROPOSAL);
    expect(s.service.orphanList()).toMatchObject([{ kind: "waiting" }]);
    expect(await s.service.orphan(PROPOSAL, "apply")).toMatchObject({ ok: false });
    expect(s.store.has(PROPOSAL)).toBe(true);
  });

  it("discarding in the review leaves the note usable: closed in the state its content has", async () => {
    const s = await onCard(overwritten(), [job({ timedOut: true })]);
    await s.service.orphan(PROPOSAL, "apply");
    expect(parseRecipe("x", s.text(NOTE)).importState).toBe("offen");
    expect(await s.service.discard(NOTE)).toMatchObject({ ok: true });
    expect(parseRecipe("x", s.text(NOTE))).toMatchObject({ importState: "fertig", title: "Linsensuppe" });
    expect(s.store.has(PROPOSAL)).toBe(false);
    expect(s.plugin.settings.jobs).toEqual([]);
  });

  it("discard on the card itself removes the proposal and the job, and touches no note", async () => {
    const s = await onCard(overwritten(), [job({ timedOut: true })]);
    expect(await s.service.orphan(PROPOSAL, "discard")).toMatchObject({ ok: true });
    expect(s.text(NOTE)).toBe(overwritten());
    expect(s.store.has(PROPOSAL)).toBe(false);
    expect(s.plugin.settings.jobs).toEqual([]);
  });
});
