import { describe, expect, it } from "vitest";
import {
  chainSeconds,
  countRequest,
  doneText,
  NO_REQUESTS,
  remainingSeconds,
  remainingText,
  requestsText,
  withRequest,
  withStep,
  type RequestCount,
} from "../src/fetchCounts";
import type { StoreProgress } from "../src/fetchProgress";
import type { RequestEvent } from "../src/fetchProgress";

const run = (...events: RequestEvent[]): RequestCount => events.reduce(countRequest, NO_REQUESTS);
const sent = (ahead?: number, open?: true): RequestEvent => ({ phase: "sent", ahead, open });
const done = (ms?: number): RequestEvent => (ms === undefined ? { phase: "done" } : { phase: "done", ms });

describe("countRequest", () => {
  it("counts the requests sent and done, and the answer times of those that were answered", () => {
    const c = run(sent(), done(400), sent(), done(), sent());
    expect(c).toEqual({ sent: 3, done: 2, answers: 1, answerMs: 400 });
  });

  it("knows the total from a hint: the requests sent so far (this one included) plus those that follow", () => {
    const c = run(sent(), done(300), sent(15), done(500));
    expect(c.total).toBe(2 + 15);
    expect(run(sent(), sent(0)).total).toBe(2);
  });

  it("keeps the total while requests stay within it, and a later hint replaces it", () => {
    let c = run(sent(2));
    expect(c.total).toBe(3);
    c = countRequest(c, sent());
    expect(c.total).toBe(3);
    c = countRequest(c, sent(10));
    expect(c.total).toBe(13);
  });

  it("drops a total that proves too low and never makes a new one up", () => {
    const c = run(sent(1), sent(), sent());
    expect(c.sent).toBe(3);
    expect(c.total).toBeUndefined();
    expect(c.open).toBeUndefined();
  });

  it("remembers that more requests follow beyond the hint, until the next hint says otherwise", () => {
    expect(run(sent(5, true)).open).toBe(true);
    expect(run(sent(5, true), sent(4)).open).toBeUndefined();
  });
});

describe("requestsText", () => {
  it("says nothing before a request ended", () => {
    expect(requestsText(undefined, "de", true)).toBe("");
    expect(requestsText(run(sent()), "de", true)).toBe("");
  });

  it("names the requests done, of the total where it is known, in German and in English", () => {
    const some = run(sent(), done(1), sent(), done(1), sent(), done(1));
    expect(requestsText(some, "de", true)).toBe("3 Anfragen");
    expect(requestsText(some, "en", true)).toBe("3 requests");
    expect(requestsText(run(sent(), done(1)), "de", true)).toBe("1 Anfrage");
    expect(requestsText(run(sent(), done(1)), "en", true)).toBe("1 request");
    const known = run(sent(), done(1), sent(16), done(1), sent(), done(1));
    expect(requestsText(known, "de", true)).toBe("3 von 18 Anfragen");
    expect(requestsText(known, "en", true)).toBe("3 of 18 requests");
  });

  it("names only the count when more follows beyond the total, so the total is no promise", () => {
    const open = run(sent(), done(1), sent(25, true), done(1));
    expect(open).toMatchObject({ total: 27, open: true });
    expect(requestsText(open, "de", true)).toBe("2 Anfragen");
    expect(requestsText(open, "en", true)).toBe("2 requests");
  });

  it("names only the count while a later part follows, even for an exact total", () => {
    const offers = run(sent(), done(1), sent(24), done(1));
    expect(offers.total).toBe(26);
    expect(requestsText(offers, "de", false)).toBe("2 Anfragen");
    expect(requestsText(offers, "en", false)).toBe("2 requests");
    expect(requestsText(offers, "en", true)).toBe("2 of 26 requests");
  });

  it("says '1 request' and not '1 of 1 requests' for a total of one", () => {
    const one = run(sent(0), done(1));
    expect(requestsText(one, "de", true)).toBe("1 Anfrage");
    expect(requestsText(one, "en", true)).toBe("1 request");
  });

  it("falls back to the plain count when the total is below what is done", () => {
    expect(requestsText({ sent: 4, done: 4, total: 3, answers: 4, answerMs: 4 }, "en", true)).toBe("4 requests");
  });
});

const store = (over: Partial<StoreProgress> = {}): StoreProgress => ({
  id: "penny",
  name: "Penny",
  step: "offers",
  later: false,
  requests: { sent: 8, done: 7, total: 18, answers: 7, answerMs: 7 * 800 },
  ...over,
});

describe("remainingSeconds", () => {
  it("is the known requests left times the pause and the average answer time", () => {
    // 11 left, 0.5 s pause + 0.8 s answer = 1.3 s each
    expect(remainingSeconds([store()], 500)).toBeCloseTo(14.3, 5);
  });

  it("gives none without a known total", () => {
    const { total: _t, ...unknown } = store().requests!;
    expect(remainingSeconds([store({ requests: unknown })], 500)).toBeUndefined();
    expect(remainingSeconds([store({ requests: undefined })], 500)).toBeUndefined();
  });

  it("gives none while the chain is open-ended or has a later part planned or unknown", () => {
    expect(remainingSeconds([store({ requests: { ...store().requests!, open: true } })], 500)).toBeUndefined();
    expect(remainingSeconds([store({ later: true })], 500)).toBeUndefined();
    expect(remainingSeconds([store({ later: undefined })], 500)).toBeUndefined();
  });

  it("gives none before two answers were timed: one sample is no average", () => {
    expect(
      remainingSeconds([store({ requests: { ...store().requests!, answers: 1, answerMs: 800 } })], 500),
    ).toBeUndefined();
  });

  it("gives none while any chain that is not done cannot be estimated, even if another can", () => {
    const waiting: StoreProgress = { id: "aldi-sued", name: "Aldi Süd", step: "waiting" };
    expect(remainingSeconds([store(), waiting], 500)).toBeUndefined();
  });

  it("takes the longest chain, since the chains run side by side, and skips the chains that are done", () => {
    const slow = store({ id: "a", requests: { sent: 3, done: 2, total: 12, answers: 2, answerMs: 2 * 2000 } });
    const fast = store({ id: "b", requests: { sent: 5, done: 4, total: 6, answers: 4, answerMs: 4 * 200 } });
    const finished = store({ id: "c", step: "done", requests: undefined, later: undefined });
    // slow: 10 x (0.5 + 2.0) = 25 s; fast: 2 x 0.7 = 1.4 s
    expect(remainingSeconds([fast, slow, finished], 500)).toBeCloseTo(25, 5);
  });

  it("gives none when nothing is left to wait for", () => {
    expect(remainingSeconds([], 500)).toBeUndefined();
    expect(remainingSeconds([store({ step: "done" })], 500)).toBeUndefined();
    expect(remainingSeconds([store({ requests: { ...store().requests!, done: 18 } })], 500)).toBeUndefined();
  });
});

describe("remainingText", () => {
  it("is empty without an estimate", () => {
    expect(remainingText(undefined, "de")).toBe("");
    expect(remainingText(0, "de")).toBe("");
  });

  it("rounds up under 5 s, to 5 s steps under a minute, and to minutes after", () => {
    expect(remainingText(0.2, "de")).toBe("noch etwa 1 s");
    expect(remainingText(3.4, "de")).toBe("noch etwa 4 s");
    expect(remainingText(4.9, "de")).toBe("noch etwa 5 s");
    expect(remainingText(14.3, "de")).toBe("noch etwa 15 s");
    expect(remainingText(22, "de")).toBe("noch etwa 20 s");
    expect(remainingText(56, "de")).toBe("noch etwa 55 s");
    expect(remainingText(58, "de")).toBe("noch etwa 1 min");
    expect(remainingText(95, "de")).toBe("noch etwa 2 min");
    expect(remainingText(600, "de")).toBe("noch etwa 10 min");
  });

  it("is written in English too", () => {
    expect(remainingText(14.3, "en")).toBe("about 15 s left");
    expect(remainingText(130, "en")).toBe("about 2 min left");
  });
});

describe("chainSeconds and doneText", () => {
  it("counts the seconds of a chain up to now, and stops at its end once it is done", () => {
    expect(chainSeconds({ ...store(), began: 1_000 }, 10_900)).toBe(9);
    expect(chainSeconds({ ...store(), step: "done", began: 1_000, until: 4_500 }, 99_000)).toBe(3);
    expect(chainSeconds(store(), 5_000)).toBeUndefined();
    expect(chainSeconds({ ...store(), began: 9_000 }, 1_000)).toBe(0);
  });

  it("says only how many chains are done, so a live region speaks when that changes and not at every request", () => {
    const stores = [store({ step: "done" }), store({ id: "x" }), store({ id: "y" })];
    expect(doneText(stores, "de")).toBe("1 von 3 Ketten fertig");
    expect(doneText(stores, "en")).toBe("1 of 3 chains done");
    expect(doneText([], "de")).toBe("");
    // the same text while the requests of a chain go on
    const more = withRequest(stores, "x", { phase: "sent", ahead: undefined, open: undefined });
    expect(doneText(more, "de")).toBe(doneText(stores, "de"));
  });
});

describe("withStep and withRequest", () => {
  const base: StoreProgress[] = [
    { id: "a", name: "A", step: "waiting", began: 100 },
    { id: "b", name: "B", step: "waiting", began: 100 },
  ];

  it("moves one chain and leaves the others, keeping the start of the chain", () => {
    const next = withStep(base, "a", { step: "offers", since: 500, later: true });
    expect(next[0]).toEqual({ id: "a", name: "A", step: "offers", began: 100, since: 500, later: true });
    expect(next[1]).toBe(base[1]);
  });

  it("forgets the old answer for `later` at a new step, and keeps the counts", () => {
    let s = withStep(base, "a", { step: "offers", since: 500, later: true });
    s = withRequest(s, "a", { phase: "sent", ahead: undefined, open: undefined });
    s = withStep(s, "a", { step: "regular", since: 900 });
    expect(s[0].later).toBeUndefined();
    expect(s[0].requests?.sent).toBe(1);
  });

  it("forgets the total and the open end at a new part, so exact offers give no estimate for the regular prices", () => {
    let s = withStep(base, "a", { step: "offers", since: 500, later: true });
    s = withRequest(s, "a", sent());
    s = withRequest(s, "a", { phase: "done", ms: 300 });
    s = withRequest(s, "a", sent(0));
    s = withRequest(s, "a", { phase: "done", ms: 300 });
    expect(s[0].requests).toMatchObject({ total: 2, done: 2 });
    s = withStep(s, "a", { step: "regular", since: 900, later: false });
    expect(s[0].requests).toMatchObject({ sent: 2, done: 2, answers: 2 });
    expect(s[0].requests?.total).toBeUndefined();
    expect(s[0].requests?.open).toBeUndefined();
    expect(remainingSeconds([s[0]], 500)).toBeUndefined();
    // the part that starts says its own length with its first request
    s = withRequest(s, "a", sent(3));
    expect(s[0].requests?.total).toBe(6);
  });

  it("keeps the total from offers to flyer to reading: those steps are one download, not a new part", () => {
    let s = withStep(base, "a", { step: "offers", since: 500 });
    s = withRequest(s, "a", sent(4));
    s = withStep(s, "a", { step: "flyer", since: 600 });
    s = withStep(s, "a", { step: "reading", since: 700 });
    expect(s[0].requests?.total).toBe(5);
  });

  it("keeps the total within one step and at the end of the download that runs long", () => {
    let s = withStep(base, "a", { step: "flyer", since: 500 });
    s = withRequest(s, "a", sent(4));
    s = withStep(s, "a", { step: "late", since: 190_500 });
    expect(s[0].requests?.total).toBe(5);
  });

  it("starts the seconds with the first step, not with the run: a chain that waits has none", () => {
    const waiting: StoreProgress[] = [{ id: "a", name: "A", step: "waiting" }];
    expect(chainSeconds(waiting[0], 40_000)).toBeUndefined();
    const going = withStep(waiting, "a", { step: "offers", since: 41_000 });
    expect(going[0].began).toBe(41_000);
    const end = withStep(going, "a", { step: "done", since: 45_000 });
    expect(chainSeconds(end[0], 99_000)).toBe(4);
    // a chain skipped without a request has no seconds either
    expect(chainSeconds(withStep(waiting, "a", { step: "done", since: 50_000 })[0], 99_000)).toBeUndefined();
  });

  it("gives a chain that is done its end time and keeps its counts; its seconds then stop", () => {
    let s = withRequest(base, "a", { phase: "sent", ahead: undefined, open: undefined });
    s = withRequest(s, "a", { phase: "done", ms: 300 });
    s = withStep(s, "a", { step: "done", since: 4_100 });
    expect(s[0]).toMatchObject({ step: "done", until: 4_100, requests: { done: 1 } });
    expect(chainSeconds(s[0], 60_000)).toBe(4);
  });

  it("keeps the seconds of a flyer download that runs long", () => {
    let s = withStep(base, "a", { step: "flyer", since: 500 });
    s = withStep(s, "a", { step: "late", since: 190_500 });
    expect(s[0].since).toBe(500);
  });
});
