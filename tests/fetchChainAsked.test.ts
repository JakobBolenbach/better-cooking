// #483: a regular part that was cut (request limit, cancel, lost connection) or asked nothing clears the remembered misses only of the
// items it really asked (`askedOf` in src/fetchChainRun.ts), so the next automatic run does not ask every item again.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => ({ requestUrl: vi.fn() }));

import type { ChainOutcome, ChainSource } from "../src/chains/types";
import { mergeRun } from "../src/fetchMerge";
import { formatCatalog } from "../src/priceCatalogWrite";
import { chainGet, runChain } from "../src/fetchChainRun";
import type { Transport } from "../src/priceFetch";

const week = { from: "2026-11-30", until: "2026-12-05" };
const row = {
  id: "o1",
  title: "Milch",
  price: 1,
  sizeText: "1 l",
  kind: "offer" as const,
  from: "2026-11-30",
  until: "2026-12-05",
};
const three = [
  { key: "milch", name: "Milch" },
  { key: "butter", name: "Butter" },
  { key: "mehl", name: "Mehl" },
];
const old = (key: string) => ({ key, day: "2026-12-01" });
const before = formatCatalog(
  {
    header: {
      chain: "aldi-nord",
      fetched: "2026-12-01T10:00",
      week,
      sources: [],
      misses: [old("milch"), old("butter"), old("mehl")],
    },
    offers: [],
    regular: [],
  },
  "Test",
  "en",
);
const noPage: Transport = async () => {
  throw new Error("no request expected");
};

/** A chain whose offers gave rows and whose regular part answers `regular`. */
async function run(regular: ChainOutcome) {
  const c: ChainSource = {
    id: "aldi-nord",
    name: "Test",
    parser: "aldi-nord@1",
    hosts: ["www.aldi-nord.de"],
    needsMarket: false,
    fetchOffers: async () => ({
      status: "ok",
      products: Array.from({ length: 6 }, (_, n) => ({ ...row, id: `o${n}` })),
      urls: [],
      week,
    }),
    fetchRegular: async () => regular,
  };
  const r = await runChain(c, null, { offers: true, wanted: three }, chainGet(c, noPage), {
    today: "2026-12-02",
    stamp: "2026-12-02T10:00",
  });
  return { r, misses: mergeRun(before, r).catalog.header.misses };
}

beforeAll(() =>
  vi.stubGlobal("window", {
    setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms),
    clearTimeout: (id: number) => clearTimeout(id),
  }),
);
afterAll(() => vi.unstubAllGlobals());

describe("remembered misses after a cut regular part (#483)", () => {
  it("clears them only for the items with a row or a new miss", async () => {
    // "milch" was asked and found nothing again; "butter" gave a row (Aldi names the item); the limit came before "mehl".
    const { r, misses } = await run({
      status: "partial",
      products: [{ ...row, id: "r1", kind: "regular", item: "butter" }],
      misses: ["milch"],
      urls: [],
      note: "limit",
    });
    expect(r.wanted.map((w) => w.key).sort()).toEqual(["butter", "milch"]);
    expect(misses).toContainEqual(old("mehl"));
    expect(misses).toContainEqual({ key: "milch", day: "2026-12-02" });
    expect(misses.some((m) => m.key === "butter")).toBe(false);
  });

  it("reads the chain's list of asked items when its rows do not name the item (REWE, Globus)", async () => {
    const { r, misses } = await run({
      status: "partial",
      products: [{ ...row, id: "r1", kind: "regular" }],
      misses: [],
      asked: ["butter"],
      urls: [],
      note: "limit",
    });
    expect(r.wanted.map((w) => w.key)).toEqual(["butter"]);
    expect(misses.map((m) => m.key).sort()).toEqual(["mehl", "milch"]);
  });

  it("keeps every miss when a chain says it asked nothing, also in an ok run (Globus with last week's flyer)", async () => {
    const { r, misses } = await run({ status: "ok", products: [], misses: [], asked: [], urls: [] });
    expect(r.wanted).toEqual([]);
    expect(misses).toEqual([old("milch"), old("butter"), old("mehl")]);
  });

  it("still reports every item of an ok run of a chain that does not list them", async () => {
    const { r } = await run({ status: "ok", products: [], misses: [], urls: [] });
    expect(r.wanted).toHaveLength(3);
  });
});
