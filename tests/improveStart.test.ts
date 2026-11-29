// The common start of an improvement job (src/improveStart.ts) for feedback (#120) and "Retry": reserve, bind the note,
// send; accepted, clearly refused, or no answer at all.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));
vi.mock("../src/notice", () => import("./stubs/obsidianFake"));

import { improveNow, improveWith, sendFeedback } from "../src/feedbackService";
import { retryJob } from "../src/jobRetry";
import { SESSION_ID, tidyJobs } from "../src/improveTarget";
import { parseRecipe } from "../src/parse";
import { setLanguage } from "../src/i18n";
import { FOLDER, NOTE, PROPOSAL, firstVersion, job, proposalText, setup } from "./improveFake";
import type { Job } from "../src/types";

const done = () => firstVersion().replace(/import: \w+/, "import: fertig");
const noJob = () => done().replace(/auftrag: .*\n/, "");
const read = (text: string) => parseRecipe("x", text);

type Sent = { ok: boolean; message?: string; job?: string; unsure?: true };
type Improve = { id?: string; feedback?: string };

/** What `plugin.sendJob` does: on success the real job takes the reservation's place. */
function host(
  text: string,
  jobs: Job[] = [],
  ready = { ai: false, claude: true, github: false },
  device = "d1",
  files: Record<string, string> = {},
) {
  const s = setup({ [NOTE]: text, ...files }, jobs, device);
  const seen: { reserved?: Job; note?: string }[] = [];
  const sendJob = vi.fn(
    async (_e: unknown, input: string, p: string, _l?: string, improve?: Improve): Promise<Sent> => {
      seen.push({ reserved: s.plugin.settings.jobs.find((j) => j.id === improve?.id), note: s.text(NOTE) });
      const j: Job = {
        id: improve!.id!,
        input,
        kind: "x",
        since: Date.now(),
        processor: p as "claude",
        improve: true,
        device,
      };
      if (improve?.feedback) j.feedback = improve.feedback;
      s.plugin.settings.jobs = s.plugin.settings.jobs.map((x) => (x.id === j.id ? j : x));
      return { ok: true, message: "gesendet", job: j.id };
    },
  );
  Object.assign(s.plugin, { processorInfo: () => ({ ready }), sendJob, secret: () => null, improve: s.service });
  return {
    s,
    sendJob,
    seen,
    send: (t = "Ofen auf 200 °C") => sendFeedback(s.plugin as never, NOTE, t),
    retry: (id: string) => retryJob(s.plugin as never, id),
    refuse: (message = "Abgelehnt") => sendJob.mockResolvedValueOnce({ ok: false, message }),
    noAnswer: (message = "Keine Verbindung") => sendJob.mockResolvedValueOnce({ ok: false, message, unsure: true }),
  };
}

beforeEach(() => {
  setLanguage("de");
  vi.stubGlobal("window", { setTimeout: vi.fn(() => 1), clearTimeout: vi.fn() });
});
afterEach(() => vi.useRealTimers());

describe("feedback to a processor", () => {
  it("reserves the job, binds the note to it as 'offen', and only then sends", async () => {
    const t = host(done());
    const r = await t.send("  Ofen auf 200 °C\n");
    expect(r).toEqual({ ok: true, message: "Hinweis an Claude gesendet. Die Verbesserung kommt später." });
    const [e, input, processor, , improve] = t.sendJob.mock.calls[0];
    expect(e).toMatchObject({ kind: "webseite", url: "https://example.org/r" });
    expect(input).toBe("https://example.org/r");
    expect(processor).toBe("claude");
    expect(improve).toMatchObject({ feedback: "Ofen auf 200 °C" });
    expect(improve!.id).toMatch(/^rz-[0-9a-z]+-[0-9a-z]{4}$/);
    // at the time of the request: a reservation of this session, and the note already carries the ID as 'offen'
    expect(t.seen[0].reserved).toMatchObject({ starting: SESSION_ID, improve: true, feedback: "Ofen auf 200 °C" });
    expect(read(t.seen[0].note!)).toMatchObject({ job: improve!.id, importState: "offen" });
    // afterwards: the real job, no reservation
    expect(t.s.plugin.settings.jobs).toHaveLength(1);
    expect(t.s.plugin.settings.jobs[0]).not.toHaveProperty("starting");
    expect(read(t.s.text(NOTE))).toMatchObject({ job: improve!.id, importState: "offen" });
  });
  describe("a waiting review that does not fit the note (it lost its job ID, #146)", () => {
    const review = { proposal: PROPOSAL, target: NOTE };
    const stale = () => job({ id: "rz-alt-0000", review, device: "d2", note: NOTE });
    const files = { [PROPOSAL]: proposalText().replace("rz-m1-0001", "rz-alt-0000") };

    it("stays untouched when the start is refused or throws", async () => {
      for (const fail of ["refuse", "throw"]) {
        const t = host(noJob(), [stale()], undefined, "d1", files);
        if (fail === "refuse") t.refuse();
        else t.sendJob.mockRejectedValueOnce(new Error("kaputt"));
        await t.send().catch(() => undefined);
        expect(t.s.plugin.settings.jobs.find((j) => j.id === "rz-alt-0000")).toMatchObject({ review });
        expect(t.s.store.has(PROPOSAL)).toBe(true);
      }
    });
    it("gives up its review once the new run is on its way: the job stays, the proposal waits as a card, never to save", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-11-30T10:00:00Z"));
      const t = host(noJob(), [stale()], undefined, "d1", files);
      expect((await t.send()).ok).toBe(true);
      const old = t.s.plugin.settings.jobs.find((j) => j.id === "rz-alt-0000");
      expect(old).toMatchObject({ improve: true, note: NOTE });
      expect(old).not.toHaveProperty("review");
      expect(t.s.store.has(PROPOSAL)).toBe(true);
      await t.s.service.handle(PROPOSAL);
      vi.setSystemTime(Date.now() + 3 * 60_000);
      await t.s.service.handle(PROPOSAL);
      const cards = t.s.service.orphanList();
      expect(cards).toHaveLength(1);
      expect(cards[0].kind).not.toBe("orphan");
      expect(await t.s.service.orphan(PROPOSAL, "save")).toMatchObject({ ok: false });
    });
    it("a retry of another run on that note does the same", async () => {
      const failed = job({ error: "Abgelehnt", note: NOTE });
      const t = host(done(), [failed, stale()], undefined, "d1", files);
      expect((await t.retry("rz-m1-0001")).ok).toBe(true);
      expect(t.s.plugin.settings.jobs.find((j) => j.id === "rz-alt-0000")).not.toHaveProperty("review");
    });
    it("keeps the note's path for a job only known from its review", async () => {
      const hidden = { ...stale(), note: undefined };
      const t = host(noJob(), [hidden], undefined, "d1", files);
      expect((await t.send()).ok).toBe(true);
      expect(t.s.plugin.settings.jobs.find((j) => j.id === "rz-alt-0000")).toMatchObject({ note: NOTE });
    });
  });
  it("binds a note that had no job ID", async () => {
    const t = host(noJob());
    expect((await t.send()).ok).toBe(true);
    expect(read(t.s.text(NOTE))).toMatchObject({ importState: "offen" });
    expect(read(t.s.text(NOTE)).job).toBe(t.sendJob.mock.calls[0][4]!.id);
  });
  it("sends the note's text when there is no source, or when the source is no real link", async () => {
    for (const none of [
      done()
        .replace(/quelle: .*\n/, "")
        .replace(/^Quelle:.*$/m, ""),
      done()
        .replace(/quelle: .*\n/, 'quelle: "ftp://x.example/a"\n')
        .replace(/^Quelle:.*$/m, ""),
      done()
        .replace(/quelle: .*\n/, 'quelle: "[[Mamas Buch]]"\n')
        .replace(/^Quelle:.*$/m, ""),
    ]) {
      const t = host(none);
      await t.send();
      expect(t.sendJob.mock.calls[0][0]).toMatchObject({ kind: "text" });
      expect(t.sendJob.mock.calls[0][1]).toMatch(/^# Linsensuppe/);
      expect(t.sendJob.mock.calls[0][1]).toContain("- 250 g Linsen");
    }
  });
  it("a clear refusal closes the note in the state its content has and keeps the job as a failed one with the reason (#171)", async () => {
    const t = host(noJob());
    t.refuse();
    expect(await t.send()).toEqual({ ok: false, message: "Abgelehnt" });
    const jobs = t.s.plugin.settings.jobs;
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ improve: true, error: "Abgelehnt" });
    expect(jobs[0]).not.toHaveProperty("starting");
    expect(read(t.s.text(NOTE))).toMatchObject({ importState: "fertig", job: jobs[0].id });
    // The page says so (and offers "Retry") until a new run replaces it.
    expect(t.s.service.mark([{ ...read(t.s.text(NOTE)), imageSrcs: [] }])[0].improveFailed).toEqual({
      job: jobs[0].id,
      processor: "claude",
      kind: "notStarted",
      why: "Abgelehnt",
    });
  });
  it("a new run replaces the failed one and the line goes away (#171)", async () => {
    const t = host(noJob());
    t.refuse();
    await t.send();
    const first = t.s.plugin.settings.jobs[0].id;
    expect((await t.send("neuer Versuch")).ok).toBe(true);
    const jobs = t.s.plugin.settings.jobs;
    expect(jobs).toHaveLength(1);
    expect(jobs[0].id).not.toBe(first);
    expect(jobs[0].retryOf?.map((o) => o.job)).toEqual([first]);
    expect(t.s.service.mark([{ ...read(t.s.text(NOTE)), imageSrcs: [] }])[0].improveFailed).toBeUndefined();
  });
  it("no answer at all: the reservation becomes a normal job marked unsure, the note stays 'offen'", async () => {
    const t = host(done());
    t.noAnswer();
    const r = await t.send();
    expect(r.ok).toBe(true);
    expect(r.message).toContain("unklar");
    const jobs = t.s.plugin.settings.jobs;
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ unsure: true, improve: true });
    expect(jobs[0]).not.toHaveProperty("starting");
    expect(read(t.s.text(NOTE))).toMatchObject({ importState: "offen", job: jobs[0].id });
    // 'offen' is never without a job: it is open, so nothing else may start until it ends
    expect((await t.send()).message).toContain("läuft schon eine Verbesserung");
  });
  it("after an unsure start the time limit and 'Retry' apply, and a retry sends again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-27T10:00:00Z"));
    const t = host(done());
    t.noAnswer();
    await t.send();
    const unsure = t.s.plugin.settings.jobs[0];
    // the time limit passes: the job ends as 'no improvement', the note is closed
    vi.setSystemTime(Date.now() + 30 * 60_000);
    const ended: Job = { ...unsure, errorKey: "noImprovementArrived" };
    t.s.plugin.settings.jobs = [ended];
    await t.s.service.afterReconcile([ended]);
    expect(read(t.s.text(NOTE)).importState).toBe("fertig");
    const r = await t.retry(unsure.id);
    expect(r.ok).toBe(true);
    expect(t.sendJob).toHaveBeenCalledTimes(2);
    const next = t.s.plugin.settings.jobs;
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({ retryOf: [{ job: unsure.id }], feedback: "Ofen auf 200 °C" });
    expect(read(t.s.text(NOTE))).toMatchObject({ importState: "offen", job: next[0].id });
  });
  it("refuses without feedback, without a processor, and while an improvement runs or waits", async () => {
    const a = host(done(), [], { ai: true, claude: false, github: false });
    expect((await a.send("Ofen")).ok).toBe(false);
    const b = host(done(), [], { ai: false, claude: false, github: false });
    expect(await b.send()).toMatchObject({ message: "Ein Hinweis braucht deine eigene KI oder einen Verarbeiter." });
    const running = host(done(), [job()]);
    expect(await running.send()).toMatchObject({
      message: expect.stringContaining("läuft schon eine Verbesserung") as string,
    });
    const review = { proposal: `${FOLDER}/Verbesserungen/rz-m1-0001.md`, target: NOTE };
    const waiting = host(done(), [job({ review })]);
    expect(await waiting.send()).toMatchObject({
      message: expect.stringContaining("wartet eine Verbesserung auf deine Prüfung") as string,
    });
    for (const t of [a, b, running, waiting]) expect(t.sendJob).not.toHaveBeenCalled();
  });
  it("replaces a failed or timed out earlier run like a retry", async () => {
    const old = job({ errorKey: "noImprovementArrived", feedback: "alt" });
    const t = host(firstVersion(), [old]);
    expect((await t.send()).ok).toBe(true);
    const id = t.sendJob.mock.calls[0][4]!.id!;
    expect(t.s.plugin.settings.jobs).toHaveLength(1);
    expect(t.s.plugin.settings.jobs[0]).toMatchObject({ id, retryOf: [{ job: "rz-m1-0001" }] });
    expect(read(t.s.text(NOTE)).job).toBe(id);
  });
  it("a second click while the first is on its way does nothing", async () => {
    const t = host(done());
    let release!: () => void;
    t.sendJob.mockImplementationOnce(() => new Promise((r) => (release = () => r({ ok: true, message: "gesendet" }))));
    const first = t.send();
    await vi.waitFor(() => expect(t.sendJob).toHaveBeenCalled());
    expect(await t.send()).toEqual({ ok: true });
    release();
    await first;
    expect(t.sendJob).toHaveBeenCalledTimes(1);
  });
  it("uses GitHub when only that is set up", async () => {
    const t = host(done(), [], { ai: false, claude: false, github: true });
    await t.send();
    expect(t.sendJob.mock.calls[0][2]).toBe("github");
  });
});

describe("Retry of an improvement job", () => {
  const failed = (o: Partial<Job> = {}) => job({ errorKey: "noImprovementArrived", ...o });
  it("is refused if the note no longer carries the job ID", async () => {
    const t = host(firstVersion().replace("auftrag: rz-m1-0001", "auftrag: rz-other-0002"), [failed()]);
    expect(await t.retry("rz-m1-0001")).toMatchObject({
      ok: false,
      message: expect.stringContaining("gehört nicht mehr") as string,
    });
    expect(t.sendJob).not.toHaveBeenCalled();
    expect(t.s.plugin.settings.jobs).toHaveLength(1);
  });
  it("binds the note to the new ID as 'offen' again, replaces the old job and keeps the feedback", async () => {
    const closed = firstVersion()
      .replace("import: offen", "import: teilweise")
      .replace(/import_fehler:.*/, 'import_fehler: "Keine Verbesserung angekommen."');
    const t = host(closed, [failed({ feedback: "mehr Salz" })]);
    expect(await t.retry("rz-m1-0001")).toMatchObject({ ok: true });
    const id = t.sendJob.mock.calls[0][4]!.id!;
    expect(t.sendJob.mock.calls[0][4]).toMatchObject({ feedback: "mehr Salz" });
    expect(read(t.s.text(NOTE))).toMatchObject({ job: id, importState: "offen" });
    expect(read(t.s.text(NOTE)).importError).toBeFalsy();
    expect(t.s.plugin.settings.jobs).toHaveLength(1);
    expect(t.s.plugin.settings.jobs[0]).toMatchObject({ id, retryOf: [{ job: "rz-m1-0001" }] });
  });
  it("passes on 'unsure': the job exists, the message says it is unclear, the old job is replaced", async () => {
    const t = host(firstVersion(), [failed()]);
    t.noAnswer();
    const r = await t.retry("rz-m1-0001");
    expect(r.ok).toBe(true);
    expect(r.message).toContain("unklar");
    expect(t.s.plugin.settings.jobs).toHaveLength(1);
    expect(t.s.plugin.settings.jobs[0]).toMatchObject({ unsure: true, retryOf: [{ job: "rz-m1-0001" }] });
    expect(t.s.plugin.settings.jobs[0]).not.toHaveProperty("starting");
  });
  it("a clear refusal closes the note again and the new failed run replaces the old one (#171)", async () => {
    const t = host(firstVersion(), [failed()]);
    t.refuse();
    expect(await t.retry("rz-m1-0001")).toMatchObject({ ok: false, message: "Abgelehnt" });
    const jobs = t.s.plugin.settings.jobs;
    expect(jobs).toMatchObject([{ error: "Abgelehnt", retryOf: [{ job: "rz-m1-0001" }] }]);
    expect(jobs[0].id).not.toBe("rz-m1-0001");
    expect(read(t.s.text(NOTE))).toMatchObject({ importState: "fertig", job: jobs[0].id });
  });
  it("a late proposal of the first ID is dropped once the new run replaced it", async () => {
    const t = host(firstVersion(), [failed()]);
    await t.retry("rz-m1-0001");
    const dir = `${FOLDER}/Verbesserungen`;
    t.s.store.set(PROPOSAL, proposalText());
    t.s.store.set(`${dir}/rz-m1-0001.md`, proposalText());
    await t.s.service.handle(PROPOSAL);
    expect(t.s.store.has(PROPOSAL)).toBe(false);
    expect(read(t.s.text(NOTE)).title).toBe("Linsensuppe");
  });
  it("sends a normal job again with the same input and replaces it", async () => {
    const t = host(firstVersion(), [
      job({ improve: undefined, errorKey: "noRecipeArrived", id: "rz-n-0001", input: "https://example.org/x" }),
    ]);
    t.sendJob.mockResolvedValueOnce({ ok: true, message: "gesendet", job: "rz-n-0002" });
    t.s.plugin.settings.jobs = [...t.s.plugin.settings.jobs, { ...job(), id: "rz-n-0002", improve: undefined }];
    expect(await t.retry("rz-n-0001")).toMatchObject({ ok: true });
    expect(t.s.plugin.settings.jobs.map((j) => j.id)).toEqual(["rz-n-0002"]);
    expect(t.s.plugin.settings.jobs[0]).toMatchObject({ retryOf: [{ job: "rz-n-0001" }] });
  });
});

describe("an empty hint and 'Improve with …' (#171)", () => {
  const both = { ai: true, claude: true, github: false };
  it("feedback to a processor may be empty: a run without a hint", async () => {
    const t = host(done());
    expect((await t.send("  \n ")).ok).toBe(true);
    const [, , , , improve] = t.sendJob.mock.calls[0];
    expect(improve!.feedback).toBeUndefined();
    expect(t.s.plugin.settings.jobs[0]).not.toHaveProperty("feedback");
    expect(read(t.s.text(NOTE))).toMatchObject({ importState: "offen", job: t.s.plugin.settings.jobs[0].id });
  });
  it("sends an improvement job without a hint to Claude, also when the own AI is set up", async () => {
    const t = host(done().replace(/import_weg:.*\n/, ""), [], both);
    const r = await improveNow(t.s.plugin as never, NOTE);
    expect(r).toEqual({ ok: true, message: "Claude verbessert „Linsensuppe“, das dauert ein paar Minuten." });
    const [e, input, processor, , improve] = t.sendJob.mock.calls[0];
    expect(e).toMatchObject({ kind: "webseite" });
    expect(input).toBe("https://example.org/r");
    expect(processor).toBe("claude");
    expect(improve!.feedback).toBeUndefined();
    expect(t.s.plugin.settings.jobs).toMatchObject([{ improve: true, processor: "claude", id: improve!.id }]);
    expect(read(t.s.text(NOTE))).toMatchObject({ importState: "offen", job: improve!.id });
  });
  it("goes to GitHub with the words for it when only GitHub is set up", async () => {
    const t = host(done(), [], { ai: false, claude: false, github: true });
    expect(await improveNow(t.s.plugin as never, NOTE)).toMatchObject({
      ok: true,
      message: expect.stringContaining("nach dem nächsten Git-Sync") as string,
    });
    expect(t.sendJob.mock.calls[0][2]).toBe("github");
  });
  it("a clear refusal closes the note and leaves the failed job for the line on the page", async () => {
    const t = host(done());
    t.refuse("Token abgelehnt");
    expect(await improveNow(t.s.plugin as never, NOTE)).toEqual({ ok: false, message: "Token abgelehnt" });
    expect(t.s.plugin.settings.jobs).toMatchObject([{ error: "Token abgelehnt" }]);
    expect(read(t.s.text(NOTE)).importState).toBe("fertig");
  });
  it("refuses a note that the processor read, while something runs or waits, and without a processor", async () => {
    const byProcessor = host(
      done()
        .replace(/import_hash:.*\n/, "")
        .replace(/import_weg:.*\n/, ""),
    );
    expect(await improveNow(byProcessor.s.plugin as never, NOTE)).toEqual({
      ok: false,
      message: "Dieses Rezept hat Claude oder GitHub schon gelesen.",
    });
    const running = host(done(), [job()]);
    expect(await improveNow(running.s.plugin as never, NOTE)).toMatchObject({
      ok: false,
      message: expect.stringContaining("läuft schon eine Verbesserung") as string,
    });
    const none = host(done(), [], { ai: true, claude: false, github: false });
    expect(await improveNow(none.s.plugin as never, NOTE)).toMatchObject({ ok: false });
    for (const t of [byProcessor, running, none]) expect(t.sendJob).not.toHaveBeenCalled();
  });
  it("a second click while the first is on its way does nothing", async () => {
    const t = host(done());
    await Promise.all([improveNow(t.s.plugin as never, NOTE), improveNow(t.s.plugin as never, NOTE)]);
    expect(t.sendJob).toHaveBeenCalledTimes(1);
  });
  it("improveWith: the processor for a recipe that is offered the button, nothing for others", () => {
    const t = host(done(), [], both);
    const view = { ...read(t.s.text(NOTE)), imageSrcs: [] };
    expect(improveWith(t.s.plugin as never, view)).toBe("claude");
    expect(improveWith(t.s.plugin as never, { ...view, translationOf: "X" })).toBeUndefined();
    expect(improveWith(t.s.plugin as never, { ...view, improving: {} })).toBeUndefined();
    const none = host(done(), [], { ai: true, claude: false, github: false });
    expect(improveWith(none.s.plugin as never, view)).toBeUndefined();
  });
});

describe("the job remembers its note, and ended jobs go after a week (#171)", () => {
  it("a run for a note remembers the note's path, whether it is accepted or refused", async () => {
    const ok = host(done());
    await improveNow(ok.s.plugin as never, NOTE);
    expect(ok.s.plugin.settings.jobs).toMatchObject([{ note: NOTE }]);
    const refused = host(done());
    refused.refuse();
    await improveNow(refused.s.plugin as never, NOTE);
    expect(refused.s.plugin.settings.jobs).toMatchObject([{ note: NOTE, error: "Abgelehnt" }]);
  });

  it("follows a rename of the note, like the target of a review", async () => {
    const t = host(done());
    await improveNow(t.s.plugin as never, NOTE);
    t.s.service.start();
    const to = `${FOLDER}/Neu.md`;
    t.s.store.set(to, t.s.text(NOTE));
    t.s.fire("rename", { path: to }, NOTE);
    await vi.waitFor(() => expect(t.s.plugin.settings.jobs[0].note).toBe(to));
  });

  it("a failed or timed-out improvement job is tidied up after 7 days, a younger one and one in review stay", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    const day = 24 * 3_600_000;
    const old = Date.now() - 8 * day;
    const young = Date.now() - 6 * day;
    const review = { proposal: "p", target: "t" };
    const jobs = [
      job({ id: "rz-a-0001", since: old, error: "x" }),
      job({ id: "rz-a-0002", since: old, timedOut: true }),
      job({ id: "rz-a-0003", since: young, error: "x" }),
      job({ id: "rz-a-0004", since: old, error: "x", review }),
      job({ id: "rz-a-0005", since: old, error: "x", improve: undefined }),
    ];
    const s = host(done(), jobs).s;
    await tidyJobs(s.plugin as never, () => false);
    expect(s.plugin.settings.jobs.map((j) => j.id)).toEqual(["rz-a-0003", "rz-a-0004", "rz-a-0005"]);
  });

  it("Retry of a note without a link sends the text of the note as it is now, not the text of the first try (N5)", async () => {
    const noLink = done().replace(/^quelle:.*\n/m, "");
    const t = host(noLink, [job({ errorKey: "noImprovementArrived", input: "alter Text der ersten Fassung" })]);
    expect((await t.retry("rz-m1-0001")).ok).toBe(true);
    const input = t.sendJob.mock.calls[0][1];
    expect(input).toContain("# Linsensuppe");
    expect(input).not.toContain("alter Text");
    expect(t.sendJob.mock.calls[0][0]).toMatchObject({ kind: expect.not.stringMatching(/webseite/) as string });
  });
});

describe("a proposal that is here blocks Retry, and the line does not show (R4)", () => {
  it("Retry is refused while a proposal of the run was seen or waits for a look; nothing is sent", async () => {
    const t = host(firstVersion(), [job({ device: "d2", errorKey: "noImprovementArrived" })]);
    t.s.store.set(PROPOSAL, proposalText());
    await t.s.service.handle(PROPOSAL);
    expect(t.s.service.proposals()).toHaveLength(1);
    const before = structuredClone(t.s.plugin.settings.jobs);
    expect(await t.retry("rz-m1-0001")).toEqual({
      ok: false,
      message:
        "Für dieses Rezept liegt schon eine Verbesserung bereit. Sieh sie dir an, bevor du es noch einmal versuchst.",
    });
    expect(t.sendJob).not.toHaveBeenCalled();
    expect(t.s.plugin.settings.jobs).toEqual(before);
  });

  it("a note with a banner or a seen proposal shows no line of an ended improvement", async () => {
    const t = host(firstVersion(), [job({ device: "d2", errorKey: "noImprovementArrived", timedOut: true })]);
    const view = { ...read(t.s.text(NOTE)), imageSrcs: [] };
    expect(t.s.service.mark([view])[0].improveFailed).toMatchObject({ kind: "timedOut" });
    t.s.store.set(PROPOSAL, proposalText());
    await t.s.service.handle(PROPOSAL);
    expect(t.s.service.mark([view])[0].improveFailed).toBeUndefined();
  });

  it("the 7-day tidy-up keeps a job whose proposal is seen here", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    const old = Date.now() - 8 * 24 * 3_600_000;
    const s = host(done(), [
      job({ id: "rz-a-0001", since: old, error: "x" }),
      job({ id: "rz-a-0002", since: old, error: "x" }),
    ]).s;
    await tidyJobs(s.plugin as never, (id) => id === "rz-a-0002");
    expect(s.plugin.settings.jobs.map((j) => j.id)).toEqual(["rz-a-0002"]);
  });
});
