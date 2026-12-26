import { describe, expect, it } from "vitest";
import { FetchFailure, type ChainOutcome } from "../src/chains/types";
import {
  classifyResponse,
  countCheck,
  entryText,
  failedOutcome,
  implausibleShare,
  summarizeRun,
  usableBaseline,
  type RunEntry,
} from "../src/fetchStatus";

const res = (status: number, text = "<html>fine</html>", headers: Record<string, string> = {}) => ({
  status,
  text,
  headers,
});

describe("classifyResponse", () => {
  it("lets readable answers pass", () => {
    for (const status of [200, 204, 404, 410]) expect(classifyResponse(res(status)), String(status)).toBeNull();
  });

  it("calls refusals blocked", () => {
    for (const status of [401, 403, 429, 503, 400, 405, 451])
      expect(classifyResponse(res(status)), String(status)).toBe("blocked");
    expect(classifyResponse(res(200, "ok", { "cf-mitigated": "challenge" }))).toBe("blocked");
  });

  it("calls challenge and access-denied pages blocked", () => {
    for (const text of [
      "<title>Access Denied</title>",
      "Client Challenge",
      "Please enable JavaScript to continue",
      "<div class='g-recaptcha'>captcha</div>",
      "Pardon Our Interruption",
    ])
      expect(classifyResponse(res(200, text)), text).toBe("blocked");
  });

  it("does not mistake a large real page for a challenge", () => {
    expect(classifyResponse(res(200, `captcha ${"x".repeat(200_000)}`))).toBeNull();
  });

  it("calls a server error a server failure, not a missing connection (issue #612)", () => {
    for (const status of [500, 502, 504, 599]) expect(classifyResponse(res(status)), String(status)).toBe("server");
  });
  it("calls an unexpected status that is no server error offline", () => {
    for (const status of [301, 302, 304]) expect(classifyResponse(res(status)), String(status)).toBe("unexpected");
  });
  it("a server failure ends a run as offline, like before (the price fetch keeps its wording)", () => {
    expect(failedOutcome(new FetchFailure("server", "answer 502"), []).status).toBe("offline");
  });
});

describe("page checks", () => {
  it("says a page changed when more than 10 % of the prices are implausible", () => {
    expect(implausibleShare(1, 10)).toBeUndefined();
    expect(implausibleShare(0, 0)).toBeUndefined();
    expect(implausibleShare(2, 10)).toMatch(/2 of 10/);
  });

  it("accepts at least 30 % of the last count, or five rows without a baseline", () => {
    expect(countCheck(30, 100)).toBeNull();
    expect(countCheck(29, 100)).toBe("changed");
    expect(countCheck(0, 100)).toBe("changed");
    expect(countCheck(5, undefined)).toBeNull();
    expect(countCheck(4, undefined)).toBe("changed");
  });

  it("forgets the baseline after 28 days, with another parser version, or when empty", () => {
    const last = { count: 300, day: "2026-11-04", parser: "aldi-nord@1" };
    expect(usableBaseline(last, "2026-12-02", "aldi-nord@1")).toBe(300);
    expect(usableBaseline(last, "2026-12-03", "aldi-nord@1")).toBeUndefined();
    expect(usableBaseline(last, "2026-12-02", "aldi-nord@2")).toBeUndefined();
    expect(usableBaseline({ ...last, count: 0 }, "2026-12-02", "aldi-nord@1")).toBeUndefined();
    expect(usableBaseline(undefined, "2026-12-02", "aldi-nord@1")).toBeUndefined();
    expect(usableBaseline({ count: 5, day: "garbage" }, "2026-12-02", "x")).toBeUndefined();
    expect(usableBaseline({ count: 5, day: "2026-12-01" }, "2026-12-02", "x")).toBe(5);
  });
});

describe("failedOutcome", () => {
  const status = (kind: ConstructorParameters<typeof FetchFailure>[0]) =>
    failedOutcome(new FetchFailure(kind, "x"), ["u"]).status;

  it("maps every failure to a status", () => {
    expect([
      status("blocked"),
      status("offline"),
      status("timeout"),
      status("tooLarge"),
      status("limit"),
      status("cancelled"),
      status("refused"),
    ]).toEqual(["blocked", "offline", "offline", "changed", "partial", "partial", "error"]);
  });

  it("says error for anything else and carries the urls, no products and no text of the error", () => {
    const out = failedOutcome(new TypeError("secret detail"), ["u1", "u2"]);
    expect(out).toMatchObject({ status: "error", products: [], urls: ["u1", "u2"] });
    expect(out.note).not.toMatch(/secret/);
  });
});

describe("summarizeRun", () => {
  const outcome = (status: ChainOutcome["status"]): ChainOutcome => ({ status, products: [], urls: [] });
  const entry = (status: ChainOutcome["status"], extra: Partial<RunEntry> = {}): RunEntry => ({
    name: "Aldi Nord",
    outcome: outcome(status),
    offers: 306,
    regular: 14,
    ...extra,
  });

  it("sums up a good run in both languages", () => {
    expect(entryText(entry("ok"), "en")).toBe("Aldi Nord: 306 offers, 14 regular prices ✓");
    expect(entryText(entry("ok"), "de")).toBe("Aldi Nord: 306 Angebote, 14 Normalpreise ✓");
    expect(entryText(entry("ok", { offers: 1, regular: 0 }), "en")).toBe("Aldi Nord: 1 offer ✓");
    expect(entryText(entry("ok", { offers: 0, regular: 1 }), "en")).toBe("Aldi Nord: 1 regular price ✓");
    expect(entryText(entry("ok", { offers: 0, regular: 0 }), "en")).toBe("Aldi Nord: nothing new ✓");
  });

  it("says what went wrong for each status", () => {
    expect(entryText(entry("partial"), "en")).toMatch(/not everything was read/);
    expect(entryText(entry("blocked", { keptDay: "2026-11-30" }), "en")).toBe(
      "Aldi Nord refused the request (the site blocks automated requests). Prices of 30 Nov 2026 are kept.",
    );
    expect(entryText(entry("blocked", { keptDay: "2026-11-30" }), "de")).toMatch(/30\.11\.2026/);
    expect(entryText(entry("blocked"), "de")).toMatch(/abgelehnt/);
    expect(entryText(entry("changed"), "en")).toBe(
      "Aldi Nord: the page looked different than expected. The earlier prices are kept.",
    );
    expect(entryText(entry("offline"), "en")).toMatch(/no answer/);
    expect(entryText(entry("error"), "en")).toMatch(/went wrong/);
  });

  it("puts each chain on its own line, problems first", () => {
    const text = summarizeRun([entry("ok"), { ...entry("blocked"), name: "Penny" }], "en");
    expect(text.split("\n")).toHaveLength(2);
    expect(text).toMatch(/^Penny refused.*\nAldi Nord: 306 offers, 14 regular prices ✓$/);
  });
});
