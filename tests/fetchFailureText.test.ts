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
  it("says only the short reason per chain: no answer, no answer in time, a problem of the site, the wrong thing", () => {
    const de = (why: RunEntry["why"]) => entryText(entry("Penny", { why }), "de");
    expect(de("offline")).toBe("Penny: keine Antwort");
    expect(de("timeout")).toBe("Penny: nicht rechtzeitig geantwortet");
    expect(de("server")).toBe("Penny: die Seite hat gerade ein Problem");
    expect(de("unexpected")).toBe("Penny: die Seite hat etwas anderes geliefert als erwartet");
    expect(entryText(entry("Penny", { why: "timeout" }), "en")).toBe("Penny: did not answer in time");
    expect(entryText(entry("Penny", { why: "server" }), "en")).toBe("Penny: the site has a problem right now");
    expect(entryText(entry("Penny", {}, "error"), "de")).toBe("Penny: etwas ist schiefgegangen");
  });

  it("keeps the refusal and the changed page as they were, with the earlier prices only while valid", () => {
    const blocked = entry("Penny", { keptDay: "2026-12-01", expired: true }, "blocked");
    expect(entryText(blocked, "de")).not.toContain("bleiben");
    expect(entryText(blocked, "de")).toContain("üblichen Preise");
    expect(entryText(entry("Penny", { keptDay: "2026-12-01" }, "blocked"), "de")).toContain("Preise vom");
    expect(entryText(entry("Penny", { nothingKept: true }, "blocked"), "de")).toBe(
      "Penny hat die Anfrage abgelehnt (die Seite sperrt automatische Abfragen).",
    );
  });
});

describe("the summary of a run", () => {
  const de = (e: RunEntry[]) => summarizeRun(e, "de");
  const check = "Prüfe die Internetverbindung und tippe dann erneut auf „Preise holen“.";

  it("tells the failures by their short reasons, then once what to do and what happens to the earlier prices", () => {
    const text = de([ok("Aldi Nord"), entry("Kaufland"), entry("Penny", { why: "timeout" })]);
    expect(text).toBe(
      `Aldi Nord: 3 Angebote ✓ · Kaufland: keine Antwort · Penny: nicht rechtzeitig geantwortet. ${check} Die bisherigen Preise bleiben.`,
    );
    expect(text.match(/Preise holen/g)).toHaveLength(1);
  });

  it("names the internet only when a failure was no answer or no answer in time", () => {
    expect(de([entry("A", { why: "server" })])).toBe(
      "A: die Seite hat gerade ein Problem. Tippe später erneut auf „Preise holen“. Die bisherigen Preise bleiben.",
    );
    expect(de([entry("A", { why: "server" }), entry("B", { why: "offline" })])).toContain("Internetverbindung");
    expect(de([entry("A", { why: "unexpected" })])).toBe(
      "A: die Seite hat etwas anderes geliefert als erwartet. Die bisherigen Preise bleiben.",
    );
    expect(de([entry("A", {}, "error")])).toBe("A: etwas ist schiefgegangen. Die bisherigen Preise bleiben.");
  });

  it("says the plan works with the usual prices once when a week ended for one of them, and nothing when there were none", () => {
    const expired = de([entry("A", { expired: true }), entry("B")]);
    expect(expired).toContain("üblichen Preisen");
    expect(expired).not.toContain("bisherigen Preise bleiben");
    expect(expired.match(/üblichen/g)).toHaveLength(1);
    expect(de([entry("A", { nothingKept: true }), entry("B", { nothingKept: true })])).toBe(
      `Keine der angefragten Ketten hat geantwortet. ${check}`,
    );
  });

  it("is one sentence when none of the chains that were asked answered", () => {
    const text = de([entry("A"), entry("B", { why: "timeout" }), entry("C", { why: "server" })]);
    expect(text).toBe(`Keine der angefragten Ketten hat geantwortet. ${check} Die bisherigen Preise bleiben.`);
    expect(summarizeRun([entry("A"), entry("B")], "en")).toBe(
      "None of the chains that were asked answered. Check the internet connection, then tap “Fetch prices” again. The earlier prices are kept.",
    );
  });

  it("shows a chain with nothing due as 'nichts fällig' beside it, and does not count it or a skipped chain against 'none'", () => {
    const text = de([entry("A"), entry("B"), nothing("REWE"), entry("C", { skipped: "cancelled" })]);
    expect(text).toContain("Keine der angefragten Ketten hat geantwortet.");
    expect(text).toContain("REWE: nichts fällig");
    expect(text).not.toContain("nichts Neues");
    expect(text).toContain("C: abgebrochen");
    expect(text).not.toContain("A:");
    expect(summarizeRun([entry("A"), entry("B"), nothing("REWE")], "en")).toContain("REWE: nothing due");
  });

  it("a chain that was reached with nothing new is no 'nothing due': it breaks 'none answered'", () => {
    const text = de([entry("A"), entry("B"), reached("REWE")]);
    expect(text).not.toContain("Keine der angefragten");
    expect(text).toContain("A: keine Antwort");
    expect(text).toContain("REWE: nichts Neues ✓");
  });

  it("a site that answered with the wrong thing was reached: it breaks 'none answered', and promises nothing", () => {
    const text = de([entry("A"), entry("B", { why: "unexpected" })]);
    expect(text).not.toContain("Keine der angefragten");
    expect(text).toContain("B: die Seite hat etwas anderes geliefert als erwartet");
    expect(text).toContain("A: keine Antwort");
  });

  it("is short: the mixed case says each sentence once", () => {
    const text = de([
      ok("Aldi Nord"),
      entry("Kaufland"),
      entry("Penny", { why: "timeout", expired: true }),
      entry("Lidl", { why: "server" }),
    ]);
    expect(text).toBe(
      "Aldi Nord: 3 Angebote ✓ · Kaufland: keine Antwort · Penny: nicht rechtzeitig geantwortet · Lidl: die Seite hat gerade ein Problem. Prüfe die Internetverbindung und tippe dann erneut auf „Preise holen“. Die Angebote sind von einer vergangenen Woche; der Plan rechnet mit den üblichen Preisen, bis neue da sind.",
    );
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
