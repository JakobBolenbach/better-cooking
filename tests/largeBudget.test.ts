import { describe, expect, it } from "vitest";
import { FetchFailure } from "../src/chains/types";
import {
  afterLate,
  afterTransfer,
  budgeted,
  endedBy,
  holdOver,
  ledgerOver,
  readLargeTries,
  verdict,
} from "../src/largeBudget";

const D = "2026-12-02";
const F = "https://assets.leaflets.schwarz/leaflets/pdfs/a/x.pdf";

describe("the budget of the day for a big file", () => {
  it("allows the first download, one repeat after a transfer without a body, and nothing more", () => {
    expect(verdict({}, F, D)).toEqual({ ok: true });
    const one = afterTransfer({}, F, D, "none");
    expect(verdict(one, F, D)).toEqual({ ok: true });
    const two = afterTransfer(one, F, D, "none");
    expect(verdict(two, F, D)).toEqual({ ok: false, why: "twice" });
  });

  it("ends the matter for a body, a refusal and a body over the cap; another day and another file start anew", () => {
    for (const [ended, why] of [
      ["body", "body"],
      ["refused", "refused"],
      ["tooLarge", "tooLarge"],
    ] as const) {
      const t = afterTransfer({}, F, D, ended);
      expect(verdict(t, F, D)).toEqual({ ok: false, why });
      expect(verdict(t, F, "2026-12-03")).toEqual({ ok: true });
      expect(verdict(t, `${F}2`, D)).toEqual({ ok: true });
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

describe("the marker before the transfer and the hold of the automatic fetch (#676)", () => {
  const body = { status: 200, headers: {}, data: new ArrayBuffer(8), bytes: 8 };
  const rig = (make: () => Promise<typeof body>, sends = true) => {
    let tries: unknown;
    let held: unknown;
    const ledger = ledgerOver({ load: () => tries, save: (x) => void (tries = x) }, D);
    const hold = holdOver({ load: () => held, save: (x) => void (held = x) });
    const get = (auto: boolean) =>
      budgeted(
        (hooks) => () => {
          if (sends) hooks.onSent?.();
          return make();
        },
        ledger,
        undefined,
        hold,
        auto,
      );
    return { ledger, hold, get };
  };
  it("writes 'a transfer without a body' before the request: a transfer that never ends counts as one, and a second try is the last", async () => {
    const r = rig(() => new Promise(() => undefined));
    void r.get(false)(F);
    await Promise.resolve();
    expect(r.ledger.read()[F]).toEqual({ day: D, transfers: 1, ended: "none" });
    expect(r.hold.has(F)).toBe(true);
    expect(verdict(r.ledger.read(), F, D)).toEqual({ ok: true });
    void r.get(false)(F);
    await Promise.resolve();
    expect(verdict(r.ledger.read(), F, D)).toEqual({ ok: false, why: "twice" });
  });
  it("a body that arrives in time settles the record as a body; the hold ends when the reader has the text (`release`), not before", async () => {
    const r = rig(() => Promise.resolve(body));
    const get = r.get(true);
    await get(F);
    expect(r.ledger.read()[F]).toEqual({ day: D, transfers: 1, ended: "body" });
    expect(r.hold.has(F)).toBe(true);
    get.release();
    expect(r.hold.has(F)).toBe(false);
  });
  it("an answer without a body (404, refused) ends the hold at once", async () => {
    const r = rig(() => Promise.resolve({ ...body, status: 404, bytes: 0 }));
    await r.get(true)(F);
    expect(r.ledger.read()[F]).toEqual({ day: D, transfers: 1, ended: "refused" });
    expect(r.hold.has(F)).toBe(false);
  });
  it("a failure before the request was handed to the transport (a cancel, a timeout while the host is busy) leaves the record and the hold as they were", async () => {
    for (const kind of ["cancelled", "timeout", "refused"] as const) {
      const r = rig(() => Promise.reject(new FetchFailure(kind, "x")), false);
      await expect(r.get(false)(F)).rejects.toThrow();
      expect(r.ledger.read(), kind).toEqual({});
      expect(r.hold.has(F), kind).toBe(false);
    }
  });
  it("only a 200 with bytes is a body: another status counts as an answer without one and ends the hold (the chain calls it gone)", async () => {
    const r = rig(() => Promise.resolve({ ...body, status: 206 }));
    await r.get(true)(F);
    expect(r.ledger.read()[F]).toEqual({ day: D, transfers: 1, ended: "refused" });
    expect(r.hold.has(F)).toBe(false);
  });
  it("holds a flyer's week at most a week ahead and only for its region (another region's flyer has another address)", async () => {
    let v: unknown;
    const hold = holdOver({ load: () => v, save: (x) => void (v = x) });
    const ledger = ledgerOver(undefined, D);
    const get = budgeted(
      (hooks) => () => (hooks.onSent?.(), new Promise<typeof body>(() => undefined)),
      ledger,
      undefined,
      hold,
      false,
      "901",
    );
    get.until("2099-01-01");
    void get(F);
    await Promise.resolve();
    expect(hold.active("2026-12-09", "901")).toBe(true);
    expect(hold.active("2026-12-10", "901")).toBe(false);
    expect(hold.active("2026-12-03", "902")).toBe(false);
    expect(hold.active("2026-12-03")).toBe(true);
  });
  it("remembers the last day of the flyer's week: the hold is active until then, for the automatic fetch's skip", () => {
    let v: unknown;
    const h = holdOver({ load: () => v, save: (x) => void (v = x) });
    h.add(F, "2026-12-05");
    expect(h.active("2026-12-05")).toBe(true);
    expect(h.active("2026-12-06")).toBe(false);
    h.add("g");
    expect(h.active("2026-12-05")).toBe(true);
    h.clear(F);
    expect(h.active("2026-12-05")).toBe(false);
    expect(h.has("g")).toBe(true);
  });
  it("a lost connection is an answer (no hold); a timeout, a cancel and a late body leave the file held", async () => {
    for (const [kind, held] of [
      ["offline", false],
      ["server", false],
      ["blocked", false],
      ["timeout", true],
      ["cancelled", true],
    ] as const) {
      const r = rig(() => Promise.reject(new FetchFailure(kind, "x")));
      await expect(r.get(false)(F)).rejects.toThrow();
      expect(r.hold.has(F), kind).toBe(held);
    }
  });
  it("the automatic fetch does not download a held file (it asks nothing), a tap does and is limited by the budget", async () => {
    let calls = 0;
    const r = rig(() => (calls++, Promise.reject(new FetchFailure("timeout", "x"))));
    await expect(r.get(false)(F)).rejects.toThrow();
    await expect(r.get(true)(F)).rejects.toMatchObject({ kind: "spent", message: "held" });
    expect(calls).toBe(1);
    await expect(r.get(false)(F)).rejects.toThrow();
    expect(calls).toBe(2);
    await expect(r.get(false)(F)).rejects.toMatchObject({ message: "twice" });
  });
  it("the hold keeps at most 20 files and reads nothing odd", () => {
    let v: unknown = "x";
    const h = holdOver({ load: () => v, save: (x) => void (v = x) });
    expect(h.has("a")).toBe(false);
    for (let i = 0; i < 25; i++) h.add(`f${i}`);
    expect((v as string[]).length).toBe(20);
    expect(h.has("f24")).toBe(true);
    expect(h.has("f0")).toBe(false);
    expect(holdOver(undefined).has("a")).toBe(false);
  });
});
