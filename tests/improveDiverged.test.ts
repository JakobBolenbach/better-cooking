// "View and apply" on the card of a proposal whose job no note carries (#171, ADR 0007): the decision for the card, the
// view that writes nothing, and the one write of "Apply" (a merge that binds the note to the proposal's job).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));
vi.mock("../src/notice", () => import("./stubs/obsidianFake"));

import { notices } from "./stubs/obsidianFake";
import { parseRecipe } from "../src/parse";
import { setLanguage } from "../src/i18n";
import { FOLDER, NOTE, PROPOSAL, backups, firstVersion, job, proposalText, setup } from "./improveFake";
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
  it("a job that is open here keeps the waiting card, and one started on this device says so", async () => {
    const s = await onCard(overwritten(), [job({ since: Date.now() })]);
    expect(s.service.orphanList()).toMatchObject([{ kind: "waiting", here: true }]);
  });
  it("a note that an open job J2 runs for is not offered: the card waits, also after the waiting time (H1)", async () => {
    const j2 = job({ id: "rz-j2-0002", since: Date.now() });
    const busy = overwritten().replace("rz-alt-0000", "rz-j2-0002").replace("fertig", "offen");
    const s = await onCard(busy, [job({ timedOut: true }), j2]);
    expect(s.service.orphanList()).toMatchObject([{ kind: "waiting" }]);
    later(24 * 60);
    await s.service.handle(PROPOSAL);
    expect(s.service.orphanList()).toMatchObject([{ kind: "waiting", note: { path: NOTE } }]);
    expect(await s.service.orphan(PROPOSAL, "view")).toMatchObject({ ok: false });
  });
  it("a note with a review waiting on it is not offered either (H1)", async () => {
    const review = { proposal: `${FOLDER}/Verbesserungen/rz-j2-0002.md`, target: NOTE };
    const s = await onCard(overwritten(), [job({ timedOut: true }), job({ id: "rz-j2-0002", review })]);
    expect(s.service.orphanList()).toMatchObject([{ kind: "waiting" }]);
  });
  it("a failed proposal is never offered: only discarding, no view, no new recipe (H2)", async () => {
    const failed = withSource()
      .replace(/import: \w+/, "import: fehler")
      .replace(/import_fehler:.*/, "import_fehler: kaputt");
    const s = setup({ [PROPOSAL]: failed, [NOTE]: overwritten() }, [job({ timedOut: true, device: "d2" })]);
    await s.service.handle(PROPOSAL);
    later(3);
    await s.service.handle(PROPOSAL);
    expect(s.service.orphanList()).toMatchObject([{ kind: "failed" }]);
    expect(await s.service.orphan(PROPOSAL, "view")).toMatchObject({ ok: false });
    expect(await s.service.orphan(PROPOSAL, "save")).toMatchObject({ ok: false });
    expect(s.store.has(PROPOSAL)).toBe(true);
    expect(await s.service.orphan(PROPOSAL, "discard")).toMatchObject({ ok: true });
    expect(s.text(NOTE)).toBe(overwritten());
  });
  it("a note without a source is found by the path its job remembers (M3), and the proposal is never saved as a recipe", async () => {
    const noSource = overwritten().replace(/^quelle:.*\n/m, "");
    expect(noSource).not.toContain("quelle:");
    const s = setup({ [PROPOSAL]: proposalText().replace(/^quelle:.*\n/m, ""), [NOTE]: noSource }, [
      job({ timedOut: true, note: NOTE }),
    ]);
    await s.service.handle(PROPOSAL);
    later(3);
    await s.service.handle(PROPOSAL);
    expect(s.service.orphanList()).toMatchObject([{ kind: "diverged", note: { path: NOTE } }]);
    // The same job without a note path finds nothing: no source, no tie.
    const lost = setup({ [PROPOSAL]: proposalText().replace(/^quelle:.*\n/m, ""), [NOTE]: noSource }, [
      job({ timedOut: true }),
    ]);
    await lost.service.handle(PROPOSAL);
    later(24 * 60);
    await lost.service.handle(PROPOSAL);
    expect(lost.service.orphanList()).toMatchObject([{ kind: "gone" }]);
    expect(await lost.service.orphan(PROPOSAL, "save")).toMatchObject({ ok: false });
    expect([...lost.store.keys()].filter((k) => !k.includes("Verbesserungen"))).toEqual([NOTE]);
  });
});

describe("'View and apply'", () => {
  const diverged = () => onCard(overwritten(), [job({ since: Date.now(), error: "Abgelehnt" })]);

  it("viewing writes nothing: not the note, not the jobs; it only names the note to look at", async () => {
    const s = await diverged();
    const jobs = structuredClone(s.plugin.settings.jobs);
    const r = await s.service.orphan(PROPOSAL, "view");
    expect(r).toEqual({ ok: true, review: NOTE });
    expect(s.text(NOTE)).toBe(overwritten());
    expect(s.plugin.settings.jobs).toEqual(jobs);
    expect(s.store.has(PROPOSAL)).toBe(true);
    expect(s.service.orphanList()).toMatchObject([{ kind: "diverged" }]);
    // The dialog shows the proposal against the note like any review.
    expect(await s.service.preview(NOTE)).toMatchObject({ ok: true, via: "proposal" });
    // Closing the dialog is cancelling: still nothing changed, the card stays.
    s.service.cancel(NOTE);
    expect(s.text(NOTE)).toBe(overwritten());
    expect(s.service.orphanList()).toMatchObject([{ kind: "diverged" }]);
  });

  it("the proposal is not decided again while the dialog is open: handle applies nothing", async () => {
    const s = await diverged();
    await s.service.orphan(PROPOSAL, "view");
    await s.service.handle(PROPOSAL);
    await s.service.handle(PROPOSAL);
    expect(s.text(NOTE)).toBe(overwritten());
    expect(s.store.has(PROPOSAL)).toBe(true);
    expect(await s.service.preview(NOTE)).toMatchObject({ ok: true });
  });

  it("'Apply' writes once: the merge with the proposal's job ID and state, a backup, the proposal cleaned up, the job closed", async () => {
    const s = await diverged();
    await s.service.orphan(PROPOSAL, "view");
    const process = vi.spyOn(s.plugin.app.vault, "process");
    const r = await s.service.apply(NOTE, []);
    expect(r.ok).toBe(true);
    expect(process.mock.calls.filter(([f]) => f.path === NOTE)).toHaveLength(1);
    expect(parseRecipe("x", s.text(NOTE))).toMatchObject({
      job: "rz-m1-0001",
      title: "Rote Linsensuppe",
      importState: "fertig",
    });
    expect(backups(s)).toHaveLength(1);
    expect(s.store.has(PROPOSAL)).toBe(false);
    expect(s.plugin.settings.jobs).toEqual([]);
    expect(s.service.orphanList()).toEqual([]);
  });

  it("an unknown job and a note without auftrag: bound and applied the same way", async () => {
    const s = await onCard(noJobNote(), []);
    later(24 * 60);
    await s.service.handle(PROPOSAL);
    expect(await s.service.orphan(PROPOSAL, "view")).toEqual({ ok: true, review: NOTE });
    expect((await s.service.apply(NOTE, [])).ok).toBe(true);
    expect(parseRecipe("x", s.text(NOTE))).toMatchObject({ job: "rz-m1-0001", title: "Rote Linsensuppe" });
    expect(s.plugin.settings.jobs).toEqual([]);
  });

  it("a conflict: the note carries another auftrag than when the card was built; nothing is written, the card is looked at again", async () => {
    const s = await diverged();
    await s.service.orphan(PROPOSAL, "view");
    const changed = overwritten().replace("rz-alt-0000", "rz-neu-1111");
    s.store.set(NOTE, changed);
    timers.length = 0;
    const r = await s.service.apply(NOTE, []);
    expect(r).toEqual({
      ok: false,
      message: "Die Notiz wurde inzwischen geändert, deshalb wurde nichts übernommen. Die Karte wird neu geprüft.",
    });
    expect(s.text(NOTE)).toBe(changed);
    expect(s.store.has(PROPOSAL)).toBe(true);
    expect(backups(s)).toEqual([]);
    expect(timers).toHaveLength(1);
    await s.service.handle(PROPOSAL);
    expect(s.service.orphanList()).toMatchObject([{ kind: "diverged", note: { job: "rz-neu-1111" } }]);
    expect(await s.service.apply(NOTE, [])).toMatchObject({ ok: true });
  });

  it("a conflict when a review has been entered for the note meanwhile (busy is checked again at apply)", async () => {
    const s = await diverged();
    await s.service.orphan(PROPOSAL, "view");
    const review = { proposal: `${FOLDER}/Verbesserungen/rz-j2-0002.md`, target: NOTE };
    s.plugin.settings.jobs = [...s.plugin.settings.jobs, job({ id: "rz-j2-0002", review })];
    expect(await s.service.apply(NOTE, [])).toMatchObject({ ok: false });
    expect(s.text(NOTE)).toBe(overwritten());
    expect(backups(s)).toEqual([]);
  });

  it("viewing is refused if the note changed after the card was built", async () => {
    const s = await diverged();
    s.store.set(NOTE, overwritten().replace("rz-alt-0000", "rz-neu-1111"));
    expect(await s.service.orphan(PROPOSAL, "view")).toMatchObject({ ok: false });
  });

  it("is refused for any other card", async () => {
    const s = setup({ [PROPOSAL]: proposalText() }, []);
    await s.service.handle(PROPOSAL);
    later(3);
    await s.service.handle(PROPOSAL);
    expect(s.service.orphanList()).toMatchObject([{ kind: "waiting" }]);
    expect(await s.service.orphan(PROPOSAL, "view")).toMatchObject({ ok: false });
    expect(s.store.has(PROPOSAL)).toBe(true);
  });

  it("discarding in the dialog removes the proposal and the job and leaves the note as it is", async () => {
    const s = await diverged();
    await s.service.orphan(PROPOSAL, "view");
    expect(await s.service.discard(NOTE)).toMatchObject({ ok: true });
    expect(s.text(NOTE)).toBe(overwritten());
    expect(s.store.has(PROPOSAL)).toBe(false);
    expect(s.plugin.settings.jobs).toEqual([]);
  });

  it("discard on the card itself does the same", async () => {
    const s = await diverged();
    expect(await s.service.orphan(PROPOSAL, "discard")).toMatchObject({ ok: true });
    expect(s.text(NOTE)).toBe(overwritten());
    expect(s.store.has(PROPOSAL)).toBe(false);
  });
});
