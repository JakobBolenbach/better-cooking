// The cause of a failed attempt in the note's `error:` field, and the line of the bar saying the same as the note (#688).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async () => (await import("./fetchLidlObsidian")).obsidianFake());

import { FetchFailure } from "../src/chains/types";
import { chainOf } from "../src/chains";
import { causeOf, netCodeOf, readCause } from "../src/fetchCause";
import { recordFailure } from "../src/fetchChainStep";
import { formatCatalog } from "../src/priceCatalogWrite";
import { failedOutcome } from "../src/fetchStatus";
import { mergeRun } from "../src/fetchMerge";
import { createPriceGet } from "../src/priceFetch";
import { createHostPace } from "../src/hostPace";
import { many, outcome, read, run, WEEK, write } from "./fetchMergeHelpers";
import { makeTimers, setup } from "./fetchLidlHarness";

describe("the cause", () => {
  it("is a short word, a transport code or a class name, and nothing else", () => {
    expect(causeOf(new FetchFailure("timeout", "x"))).toBe("timeout");
    expect(causeOf(new FetchFailure("server", "x"))).toBe("server");
    expect(causeOf(new FetchFailure("unexpected", "x"))).toBe("unexpected");
    expect(causeOf(new FetchFailure("offline", "x"))).toBe("offline");
    expect(causeOf(new FetchFailure("offline", "x", undefined, "net::ERR_INTERNET_DISCONNECTED"))).toBe(
      "net::ERR_INTERNET_DISCONNECTED",
    );
    expect(causeOf(new TypeError("secret page text"))).toBe("TypeError");
    expect(causeOf(new FetchFailure("blocked", "x"))).toBeUndefined();
    expect(netCodeOf(new Error("Request failed: net::ERR_NAME_NOT_RESOLVED https://x.example/a"))).toBe(
      "net::ERR_NAME_NOT_RESOLVED",
    );
    expect(netCodeOf(new Error("plain"))).toBeUndefined();
  });

  it("is read back only in an exact form", () => {
    for (const ok of ["timeout", "server", "offline", "unexpected", "net::ERR_FAILED", "TypeError"])
      expect(readCause(ok), ok).toBe(ok);
    for (const bad of ["https://x.example/a", "no way", "net::err_x", "a\nb", "x".repeat(80), ""])
      expect(readCause(bad), bad).toBeUndefined();
  });

  it("is kept by the transport's rejection, and not by our own code", async () => {
    const s = createPriceGet(
      { hosts: ["www.aldi-nord.de"], maxBytes: 1000 },
      {
        transport: () => Promise.reject(new Error("net::ERR_CONNECTION_RESET")),
        clock: { now: () => 1, sleep: async () => undefined, after: () => () => undefined },
        pace: createHostPace(),
      },
    );
    const e = await s.get("https://www.aldi-nord.de/a").catch((x: unknown) => x);
    expect(failedOutcome(e, [])).toMatchObject({
      status: "offline",
      failure: "offline",
      cause: "net::ERR_CONNECTION_RESET",
    });
  });
});

describe("the note and the line of the bar say the same", () => {
  const first = write("", run({ offers: outcome({ products: many(8), week: WEEK }) })).text;
  const failed = (before: string, status: "offline" | "error", cause: string) =>
    write(before, run({ today: "2026-12-03", stamp: "2026-12-03T10:00", offers: outcome({ status, cause }) }));

  it("writes the result and the cause of a failed attempt, and removes the cause with the next good one", () => {
    for (const status of ["offline", "error"] as const) {
      const bad = failed(first, status, status === "offline" ? "timeout" : "TypeError");
      expect(bad.m.entry.outcome.status).toBe(status);
      expect(bad.m.result).toBe(status);
      expect(bad.text).toContain(`result: ${status}`);
      expect(bad.text).toContain(status === "offline" ? 'error: "timeout"' : 'error: "TypeError"');
      const parsed = read(bad.text);
      expect(parsed.header.attempt?.result).toBe(status);
      expect(parsed.header.error).toBe(status === "offline" ? "timeout" : "TypeError");
      const good = write(bad.text, run({ today: "2026-12-04", offers: outcome({ products: many(8), week: WEEK }) }));
      expect(good.text).not.toContain("error:");
      expect(good.m.entry.outcome.status).toBe("ok");
    }
  });

  it("writes no cause for a refusal or a good run", () => {
    expect(first).not.toContain("error:");
    const blocked = write(first, run({ offers: outcome({ status: "blocked" }) }));
    expect(blocked.text).not.toContain("error:");
  });

  it("says nothing about earlier prices when the note had none, and flags the ended week when it had some", () => {
    expect(mergeRun("", run({ offers: outcome({ status: "offline", failure: "offline" }) })).entry.nothingKept).toBe(
      true,
    );
    const later = mergeRun(first, run({ today: "2026-12-09", offers: outcome({ status: "offline" }) })).entry;
    expect(later.expired).toBe(true);
    expect(later.nothingKept).toBeUndefined();
  });
});

describe("a run in the vault", () => {
  const timers = makeTimers();
  beforeAll(() => vi.stubGlobal("window", timers.window));
  beforeEach(timers.reset);
  afterAll(() => vi.unstubAllGlobals());

  it("a lost connection is in the note as offline with the code, and the bar says so", async () => {
    const r = setup({
      host: {
        transport: async () => {
          throw new Error("net::ERR_INTERNET_DISCONNECTED");
        },
      },
    });
    await r.fetcher.run();
    const entry = r.fetcher.state().entries?.[0];
    expect(entry?.outcome.status).toBe("offline");
    const text = r.texts.get("Prices/Lidl.md") ?? "";
    expect(text).toContain("result: offline");
    expect(text).toContain('error: "net::ERR_INTERNET_DISCONNECTED"');
  });

  it("a listener that throws at the end of a finished chain does not change its note or its line", async () => {
    const r = setup();
    let thrown = false;
    r.fetcher.subscribe(() => {
      if (!thrown && r.fetcher.state().stores.some((s) => s.step === "done")) {
        thrown = true;
        throw new TypeError("late listener");
      }
    });
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.[0]?.outcome.status).toBe("ok");
    const text = r.texts.get("Prices/Lidl.md") ?? "";
    expect(text).toContain("result: ok");
    expect(text).not.toContain("error:");
  });

  it("a code error of the chain's own step is recorded in the note too", async () => {
    const r = setup();
    r.fetcher.subscribe(() => {
      if (r.fetcher.state().stores.some((s) => s.step === "offers")) throw new TypeError("listener broke");
    });
    await r.fetcher.run();
    expect(r.fetcher.state().entries?.[0]?.outcome.status).toBe("error");
    const text = r.texts.get("Prices/Lidl.md") ?? "";
    expect(text).toContain("result: error");
    expect(text).toContain('error: "TypeError"');
    expect(text).not.toContain("listener broke");
  });
});

describe("a failure of the chain's own step writes only for a chain that is ready (#688)", () => {
  const chain = chainOf("penny")!;
  const calls: string[] = [];
  const deps = (over: { cancelled?: boolean } = {}) =>
    ({
      host: {
        now: () => new Date(2026, 11, 3, 10, 0),
        catalogs: {
          update: async () => {
            calls.push("update");
            return "written";
          },
        },
      },
      closed: () => false,
      cancelled: () => over.cancelled === true,
    }) as never;
  const ctx = (migrate: string[] = []) => ({ migrate: new Set(migrate) }) as never;
  const target = (over: Record<string, unknown> = {}) =>
    ({ id: "penny", name: "Penny", chain, market: null, status: "ok", ...over }) as never;
  const ours = formatCatalog(
    { header: { chain: "penny", format: "chain", sources: [], misses: [] }, offers: [], regular: [] },
    "Penny",
    "en",
  );

  it("writes the attempt for a ready chain", async () => {
    calls.length = 0;
    const e = await recordFailure(deps(), target(), ours, new TypeError("x"), ctx());
    expect(calls).toEqual(["update"]);
    expect(e.outcome.status).toBe("error");
  });

  it("writes nothing while a migration is open, for a chain without a market, for a market that is gone, for a note that is not ours, or after a cancel", async () => {
    calls.length = 0;
    const err = new TypeError("x");
    await recordFailure(deps(), target(), ours, err, ctx(["penny"]));
    await recordFailure(deps(), target({ status: "noMarket" }), ours, err, ctx());
    await recordFailure(deps(), target({ status: "marketGone" }), ours, err, ctx());
    await recordFailure(deps(), target({ status: "unknown" }), ours, err, ctx());
    await recordFailure(deps(), target(), "# my own note\n", err, ctx());
    await recordFailure(deps({ cancelled: true }), target(), ours, err, ctx());
    expect(calls).toEqual([]);
  });
});
