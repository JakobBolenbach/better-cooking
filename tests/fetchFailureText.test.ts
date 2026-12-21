import { describe, expect, it } from "vitest";
import { FetchFailure, type BinaryResponse, type FetchResponse } from "../src/chains/types";
import { createHostPace } from "../src/hostPace";
import { createPriceGet, type Clock } from "../src/priceFetch";
import { entryText, failedOutcome, summarizeRun, type RunEntry } from "../src/fetchStatus";
import { mergeRun } from "../src/fetchMerge";
import { many, outcome, run, WEEK, write } from "./fetchMergeHelpers";

const clock: Clock = {
  now: () => 1_000_000,
  sleep: async () => undefined,
  after: () => () => undefined,
};
const page: FetchResponse = { status: 200, text: "<html></html>", headers: {}, bytes: 13 };
const HOST = "https://www.aldi-nord.de/a";
const make = (transport: () => Promise<FetchResponse>, extra: Partial<Parameters<typeof createPriceGet>[1]> = {}) =>
  createPriceGet(
    { hosts: ["www.aldi-nord.de", "assets.leaflets.schwarz"], maxBytes: 1000 },
    { transport, clock, pace: createHostPace(), ...extra },
  );

describe("what a failed request is called (#688)", () => {
  it("a transport that rejects is offline, whatever it rejects with", async () => {
    const s = make(() => Promise.reject(new Error("net::ERR_FAILED")));
    await expect(s.get(HOST)).rejects.toMatchObject({ kind: "offline" });
  });

  it("a throw of our own code after the answer arrived is no connection problem", async () => {
    const s = make(async () => page, {
      binaryTransport: async () => ({ status: 200, headers: {}, bytes: 5, data: undefined as unknown as ArrayBuffer }),
    });
    const got = await s
      .binary()("https://assets.leaflets.schwarz/x.pdf")
      .catch((e: unknown) => e);
    expect(got).toBeInstanceOf(Error);
    expect(got).not.toBeInstanceOf(FetchFailure);
    expect(failedOutcome(got, []).status).toBe("error");
  });

  it("a hook that throws while the big file is sent is an error, not offline", async () => {
    const bin: BinaryResponse = { status: 200, headers: {}, bytes: 5, data: new ArrayBuffer(5) };
    const s = make(async () => page, { binaryTransport: async () => bin });
    const get = s.binary(undefined, {
      onSent: () => {
        throw new TypeError("boom");
      },
    });
    const got = await get("https://assets.leaflets.schwarz/x.pdf").catch((e: unknown) => e);
    expect(got).toBeInstanceOf(TypeError);
    expect(failedOutcome(got, []).status).toBe("error");
  });

  it("a hook that throws leaves no host held and no unhandled rejection, also when the request fails afterwards", async () => {
    const unhandled: unknown[] = [];
    const note = (r: unknown): number => unhandled.push(r);
    process.on("unhandledRejection", note);
    try {
      const pace = createHostPace();
      const s = make(async () => page, {
        pace,
        binaryTransport: async () => {
          await Promise.resolve();
          throw new Error("net::ERR_FAILED");
        },
      });
      const get = s.binary(undefined, {
        onSent: () => {
          throw new TypeError("boom");
        },
      });
      await expect(get("https://assets.leaflets.schwarz/x.pdf")).rejects.toBeInstanceOf(TypeError);
      await new Promise((r) => setTimeout(r, 10));
      expect(pace.busy("assets.leaflets.schwarz")).toBe(false);
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", note);
    }
  });

  it("keeps why the part did not get through", () => {
    for (const kind of ["offline", "server", "timeout"] as const)
      expect(failedOutcome(new FetchFailure(kind, "x"), [])).toMatchObject({ status: "offline", failure: kind });
    expect(failedOutcome(new FetchFailure("blocked", "x"), [])).not.toHaveProperty("failure");
  });

  it("keeps the class of a code error in the note, not its text", () => {
    const note = failedOutcome(new TypeError("x is undefined"), []).note;
    expect(note).toContain("(TypeError)");
    expect(note).not.toContain("undefined");
  });
});

const entry = (
  name: string,
  extra: Partial<RunEntry> = {},
  status: RunEntry["outcome"]["status"] = "offline",
): RunEntry => ({
  name,
  outcome: { status, products: [], urls: [] },
  offers: 0,
  regular: 0,
  ...extra,
});
const ok = (name: string): RunEntry => entry(name, { offers: 3 }, "ok");
const nothing = (name: string): RunEntry => entry(name, { nothingDue: true }, "ok");
const reached = (name: string): RunEntry => entry(name, {}, "ok");

describe("the line of a failed chain", () => {
  it("says no answer, no answer in time and a server problem apart, with what to do", () => {
    const de = (why: RunEntry["why"]) => entryText(entry("Penny", { why }), "de");
    expect(de("offline")).toContain("keine Antwort");
    expect(de("offline")).toContain("Internetverbindung");
    expect(de("timeout")).toContain("nicht rechtzeitig");
    expect(de("server")).toContain("gerade ein Problem");
    for (const why of ["offline", "timeout", "server"] as const) {
      expect(de(why)).not.toContain("keine Verbindung");
      expect(de(why)).toContain("Preise holen");
    }
    expect(entryText(entry("Penny", { why: "timeout" }), "en")).toContain("did not answer in time");
    expect(entryText(entry("Penny", { why: "server" }), "en")).toContain("problem right now");
  });

  it("a code error is not shown as no connection", () => {
    const line = entryText(entry("Penny", {}, "error"), "de");
    expect(line).toBe("Penny: etwas ist schiefgegangen. Die bisherigen Preise bleiben.");
  });

  it("says nothing about earlier prices when there were none", () => {
    for (const status of ["offline", "error", "blocked"] as const) {
      const line = entryText(entry("Penny", { why: "offline", nothingKept: true }, status), "de");
      expect(line, status).not.toMatch(/Preise (bleiben|vom)|üblichen/);
      expect(line.endsWith(" "), status).toBe(false);
    }
  });

  it("keeps the earlier prices only while they are valid", () => {
    const kept = (e: Partial<RunEntry>, lang: "de" | "en") => entryText(entry("Penny", { why: "offline", ...e }), lang);
    expect(kept({}, "de")).toContain("Die bisherigen Preise bleiben.");
    expect(kept({ expired: true }, "de")).not.toContain("bisherigen Preise bleiben");
    expect(kept({ expired: true }, "de")).toContain("üblichen Preise");
    expect(kept({ expired: true }, "en")).toContain("usual prices");
    expect(kept({ expired: true }, "en")).not.toContain("kept");
    expect(entryText(entry("Penny", { expired: true }, "error"), "de")).toContain("üblichen Preise");
    const blocked = entry("Penny", { keptDay: "2026-12-01", expired: true }, "blocked");
    expect(entryText(blocked, "de")).not.toContain("bleiben");
    expect(entryText(entry("Penny", { keptDay: "2026-12-01" }, "blocked"), "de")).toContain("Preise vom");
  });
});

describe("the summary of a run", () => {
  it("is one line when every chain that was asked could not be reached", () => {
    const text = summarizeRun([entry("A"), entry("B", { why: "timeout" }), entry("C", { why: "server" })], "de");
    expect(text).toBe(
      "Keine der angefragten Ketten hat geantwortet. Prüfe die Internetverbindung und tippe dann erneut auf „Preise holen“. Die bisherigen Preise bleiben.",
    );
    expect(summarizeRun([entry("A"), entry("B")], "en")).toContain("None of the chains that were asked answered");
  });

  it("does not count a chain with nothing due or a skipped chain against 'every'", () => {
    const text = summarizeRun([entry("A"), entry("B"), nothing("REWE"), entry("C", { skipped: "cancelled" })], "de");
    expect(text).toContain("Keine der angefragten Ketten hat geantwortet");
    expect(text).toContain("REWE: nichts Neues ✓");
    expect(text).toContain("C: abgebrochen");
    expect(text).not.toContain("A:");
  });

  it("a chain that was reached with nothing new is no 'nothing due': it breaks 'none answered'", () => {
    const text = summarizeRun([entry("A"), entry("B"), reached("REWE")], "de");
    expect(text).not.toContain("Keine der angefragten");
    expect(text).toContain("A: keine Antwort");
    expect(text).toContain("REWE: nichts Neues ✓");
  });

  it("says in the one line what happens to the earlier prices: usual prices when a week ended, nothing when there were none", () => {
    const expired = summarizeRun([entry("A", { expired: true }), entry("B")], "de");
    expect(expired).toContain("üblichen Preisen");
    expect(expired).not.toContain("bisherigen Preise bleiben");
    const none = summarizeRun([entry("A", { nothingKept: true }), entry("B", { nothingKept: true })], "de");
    expect(none).toBe(
      "Keine der angefragten Ketten hat geantwortet. Prüfe die Internetverbindung und tippe dann erneut auf „Preise holen“.",
    );
  });

  it("a site that answered with something unexpected was reached: its own line, not counted as unreached", () => {
    const text = summarizeRun([entry("A"), entry("B", { why: "unexpected" })], "de");
    expect(text).not.toContain("Keine der angefragten");
    expect(text).toContain("B: die Seite hat etwas anderes geliefert als erwartet");
    expect(entryText(entry("B", { why: "unexpected" }), "en")).toContain("something other than expected");
  });

  it("keeps one line per chain when one of them got through, or when only one failed", () => {
    const some = summarizeRun([entry("A"), ok("B")], "de");
    expect(some).toContain("A: keine Antwort");
    expect(some).toContain("B: 3 Angebote");
    expect(summarizeRun([entry("A")], "de")).toContain("A: keine Antwort");
    expect(summarizeRun([entry("A"), entry("B", {}, "error")], "de")).toContain("A: keine Antwort");
  });
});

describe("the line a merged run gives", () => {
  const first = write("", run({ offers: outcome({ products: many(8), week: WEEK }) })).text;
  const failed = (today: string) =>
    mergeRun(first, run({ today, stamp: `${today}T10:00`, offers: outcome({ status: "offline", failure: "timeout" }) }))
      .entry;

  it("carries the kind of failure, and that the kept offers are of an ended week", () => {
    const thisWeek = failed("2026-12-03");
    expect(thisWeek).toMatchObject({ why: "timeout" });
    expect(thisWeek.expired).toBeUndefined();
    expect(failed("2026-12-09")).toMatchObject({ why: "timeout", expired: true });
  });
});
