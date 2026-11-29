// A review whose note lost its job ID (#146, ADR 0007): the proposal no longer counts for the note, so nothing blocks
// and the dialog shows nothing; the review is closed and the proposal stays as a card, never lost.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));
vi.mock("../src/notice", () => import("./stubs/obsidianFake"));

import { notices } from "./stubs/obsidianFake";
import { setLanguage } from "../src/i18n";
import { mergeProposal } from "../src/improveApply";
import { improvementBusy } from "../src/improveBusy";
import { NOTE, PROPOSAL, firstVersion, job, proposalText, setup } from "./improveFake";

const MIN = 60_000;

beforeEach(() => {
  notices.length = 0;
  setLanguage("de");
  vi.stubGlobal("window", { setTimeout: vi.fn(() => 1), clearTimeout: vi.fn() });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-28T01:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const later = (min: number) => vi.setSystemTime(Date.now() + min * MIN);
const withSource = () => proposalText().replace(/^quelle:.*$/m, "quelle: https://example.org/r");

/** Another device's job, the proposal waits for review; then the note loses its `auftrag` (a hand edit or a sync conflict). */
async function lostId() {
  const s = setup({ [PROPOSAL]: withSource(), [NOTE]: firstVersion() }, [job({ device: "d2" })]);
  await s.service.handle(PROPOSAL);
  later(11);
  await s.service.handle(PROPOSAL);
  expect(s.plugin.settings.jobs[0]?.review).toBeDefined();
  s.store.set(NOTE, firstVersion().replace(/auftrag: .*\n/, ""));
  return s;
}

describe("a review whose note lost its job ID", () => {
  it("does not block feedback, with or without the service having looked again", async () => {
    const s = await lostId();
    expect(improvementBusy(s.plugin.settings.jobs, { path: NOTE })).toBeUndefined();
  });
  it("shows nothing in the review dialog", async () => {
    const s = await lostId();
    expect(await s.service.preview(NOTE)).toMatchObject({ ok: false });
  });
  it("is closed when the service looks again: the job is gone, the proposal stays as a card", async () => {
    const s = await lostId();
    later(3);
    await s.service.handle(PROPOSAL);
    expect(s.plugin.settings.jobs).toEqual([]);
    expect(s.store.has(PROPOSAL)).toBe(true);
    expect(s.service.orphanList()).toHaveLength(1);
    later(24 * 60);
    await s.service.handle(PROPOSAL);
    expect(s.service.orphanList()).toMatchObject([{ kind: "diverged", note: { path: NOTE } }]);
  });
  it("is not merged into a note that does not carry the proposal's job ID (compare-and-set in the write)", async () => {
    const lost = firstVersion().replace(/auftrag: .*\n/, "");
    const s = setup({ [PROPOSAL]: withSource(), [NOTE]: lost }, [job()]);
    const [proposal, note] = [PROPOSAL, NOTE].map((p) => s.plugin.app.vault.getFileByPath(p) as never);
    expect(await mergeProposal(s.plugin as never, proposal, note, [])).toEqual({ kind: "conflict" });
    expect(s.store.get(NOTE)).toBe(lost);
    expect(s.store.has(PROPOSAL)).toBe(true);
  });
});
