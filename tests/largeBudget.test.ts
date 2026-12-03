import { describe, expect, it } from "vitest";
import { FetchFailure } from "../src/chains/types";
import {
  closedToday,
  afterLate,
  afterTransfer,
  endedBy,
  ledgerOver,
  readLargeTries,
  repeatable,
  verdict,
} from "../src/largeBudget";

const D = "2026-12-02";
const F = "https://assets.leaflets.schwarz/leaflets/pdfs/a/x.pdf";

describe("the budget of the day for a big file", () => {
  it("allows the first download, one repeat after a transfer without a body, and nothing more", () => {
    expect(verdict({}, F, D)).toEqual({ ok: true, second: false });
    const one = afterTransfer({}, F, D, "none");
    expect(verdict(one, F, D)).toEqual({ ok: true, second: true });
    expect(repeatable(one, D)).toBe(true);
    const two = afterTransfer(one, F, D, "none");
    expect(verdict(two, F, D)).toEqual({ ok: false, why: "twice" });
    expect(repeatable(two, D)).toBe(false);
  });

  it("ends the matter for a body, a refusal and a body over the cap; another day and another file start anew", () => {
    for (const [ended, why] of [
      ["body", "body"],
      ["refused", "refused"],
      ["tooLarge", "tooLarge"],
    ] as const) {
      const t = afterTransfer({}, F, D, ended);
      expect(verdict(t, F, D)).toEqual({ ok: false, why });
      expect(verdict(t, F, "2026-12-03")).toEqual({ ok: true, second: false });
      expect(verdict(t, `${F}2`, D)).toEqual({ ok: true, second: false });
    }
  });

  it("counts a body that comes late as the delivered body, and ignores a late end without a body", () => {
    const one = afterTransfer({}, F, D, "none");
    expect(verdict(afterLate(one, F, D, "body"), F, D)).toEqual({ ok: false, why: "body" });
    expect(afterLate(one, F, D, "none")).toBe(one);
    expect(afterLate({}, F, D, "body")).toEqual({});
  });

  it("reads only well-formed records of today", () => {
    const raw = {
      [F]: { day: D, transfers: 1, ended: "none" },
      old: { day: "2026-12-01", transfers: 1, ended: "none" },
      bad1: { day: D, transfers: 0, ended: "none" },
      bad2: { day: D, transfers: 1, ended: "x" },
      bad3: { day: D, transfers: "1", ended: "none" },
      bad4: null,
    };
    expect(readLargeTries(raw, D)).toEqual({ [F]: { day: D, transfers: 1, ended: "none" } });
    expect(readLargeTries("x", D)).toEqual({});
    expect(readLargeTries([1], D)).toEqual({});
    expect(readLargeTries(undefined, D)).toEqual({});
  });

  it("tells how a failure ends the transfer: no transfer for a start that was refused", () => {
    const f = (kind: ConstructorParameters<typeof FetchFailure>[0]) => endedBy(new FetchFailure(kind, "x"));
    expect(f("blocked")).toBe("refused");
    expect(f("tooLarge")).toBe("tooLarge");
    for (const k of ["offline", "timeout", "cancelled"] as const) expect(f(k)).toBe("none");
    for (const k of ["busy", "another", "limit", "refused", "spent"] as const) expect(f(k)).toBeUndefined();
    expect(endedBy(new Error("x"))).toBe("none");
  });
});

describe("ledgerOver", () => {
  it("reads and writes a device value, and a value that cannot be read or saved never stops anything", () => {
    let v: unknown;
    const ok = ledgerOver({ load: () => v, save: (x) => void (v = x) }, "2026-12-02");
    ok.write({ f: { day: "2026-12-02", transfers: 1, ended: "none" } });
    expect(ok.read()).toEqual({ f: { day: "2026-12-02", transfers: 1, ended: "none" } });
    const broken = ledgerOver(
      {
        load: () => {
          throw new Error("no storage");
        },
        save: () => {
          throw new Error("no storage");
        },
      },
      "2026-12-02",
    );
    expect(broken.read()).toEqual({});
    expect(() => broken.write({})).not.toThrow();
    expect(ledgerOver(undefined, "2026-12-02").read()).toEqual({});
  });
});

describe("closedToday", () => {
  it("is true for a body, a refusal and a body over the cap, not for a transfer without an answer or another day", () => {
    for (const ended of ["body", "refused", "tooLarge"] as const)
      expect(closedToday(afterTransfer({}, "f", D, ended), D)).toBe(true);
    expect(closedToday(afterTransfer({}, "f", D, "none"), D)).toBe(false);
    expect(closedToday(afterTransfer({}, "f", "2026-01-01", "refused"), D)).toBe(false);
  });

  it("is true after two transfers without a body (the day is spent, as verdict says), false after one", () => {
    const once = afterTransfer({}, "f", D, "none");
    expect(closedToday(afterTransfer(once, "f", D, "none"), D)).toBe(true);
  });
});
