// A chain whose regular prices come from another host than its offers (Aldi Süd, issue #367, ADR 0012 addendum of 03.12.2026): a refusal there
// voids only the regular part, the part is held back for 7 days, items that showed an offer price rest for 7 days, and a regular row that is
// this week's offer is not kept.
import { describe, expect, it } from "vitest";
import { chainOf } from "../src/chains";
import type { FetchedProduct } from "../src/chains/types";
import { DeviceChoices, NOTICE_VERSION } from "../src/fetchDevice";
import { mergeRun } from "../src/fetchMerge";
import { withoutOffers } from "../src/fetchOfferCheck";
import { dueItems, planStore } from "../src/fetchPlan";
import { formatCatalog } from "../src/priceCatalogWrite";
import { many, outcome, read, run, regular, WEEK } from "./fetchMergeHelpers";

const sued = chainOf("aldi-sued")!;
const D1 = "2026-12-03";
const write = (before: string, over: Parameters<typeof run>[0]) => {
  const m = mergeRun(before, run({ chain: sued, today: D1, stamp: `${D1}T10:00`, ...over }));
  return { m, text: formatCatalog(m.catalog, "Aldi Süd", "en") };
};
const wanted = [{ key: "zwiebeln", name: "Zwiebeln" }];
const first = () =>
  write("", {
    offers: outcome({ products: many(6), week: WEEK }),
    regular: outcome({ products: [regular("z1", 1.29, "/produkt/zwiebeln-000000000000100001")] }),
    wanted,
  }).text;

describe("a refusal on the second host", () => {
  const refused = (before: string, today = D1) =>
    write(before, {
      today,
      offers: outcome({ products: many(8).map((p) => ({ ...p, id: `n${p.id}` })), week: WEEK }),
      regular: outcome({ status: "blocked" }),
      wanted,
    });

  it("keeps the offers of the run and the earlier regular rows, and holds the regular part back", () => {
    const m = refused(first());
    expect(m.m.entry.outcome.status).toBe("ok");
    expect(m.m.entry.outcome.note).toMatch(/regular prices were refused .*not asked for again for 7 days/);
    const c = read(m.text);
    expect(c.offers).toHaveLength(8);
    expect(c.regular.map((r) => r.id)).toHaveLength(1);
    expect(c.header.regularHold).toBe(D1);
    expect(c.header.attempt).toEqual({ day: D1, result: "ok" });
  });

  it("the same refusal on a chain that reads both parts from one host still voids the run", () => {
    const aldi = chainOf("aldi-nord")!;
    const m = mergeRun(
      first(),
      run({ chain: aldi, offers: outcome({ products: many(8), week: WEEK }), regular: outcome({ status: "blocked" }) }),
    );
    expect(m.entry.outcome.status).toBe("blocked");
  });

  it("is not asked for the regular part for 7 days, except by 'Fetch again'; the offers are never held", () => {
    const text = refused(first()).text;
    const header = read(text).header;
    const plan = (today: string, force = false) => planStore(sued, { header, regular: [] }, wanted, today, { force });
    expect(plan("2026-12-04")).toMatchObject({ wanted: [] });
    expect(plan("2026-12-09").wanted).toEqual([]);
    expect(plan("2026-12-10").wanted).toHaveLength(1);
    expect(plan("2026-12-04", true).wanted).toHaveLength(1);
    expect(plan("2026-12-20").offers).toBe(true);
  });

  it("is kept by a run that did not ask the regular part, and cleared by one that read it", () => {
    const text = refused(first()).text;
    const kept = write(text, { today: "2026-12-05", offers: outcome({ products: many(6), week: WEEK }) });
    expect(read(kept.text).header.regularHold).toBe(D1);
    const cleared = write(text, {
      today: "2026-12-05",
      regular: outcome({ products: [regular("z1", 1.29, "/produkt/zwiebeln-000000000000100001")] }),
      wanted,
    });
    expect(read(cleared.text).header.regularHold).toBeUndefined();
    const expired = write(text, { today: "2026-12-11", offers: outcome({ products: many(6), week: WEEK }) });
    expect(read(expired.text).header.regularHold).toBeUndefined();
  });

  it("does not erase the misses that were remembered", () => {
    const before = write("", { regular: outcome({ misses: ["zwiebeln"] }), wanted }).text;
    expect(read(before).header.misses).toHaveLength(1);
    expect(read(refused(before).text).header.misses.map((m) => m.key)).toEqual(["zwiebeln"]);
  });
});

describe("items that showed an offer price or no price", () => {
  it("rest for 7 days as a short miss, and are due again after that", () => {
    const text = write("", { regular: outcome({ later: ["zwiebeln"] }), wanted }).text;
    const c = read(text);
    expect(c.header.misses.map((m) => m.key)).toEqual(["zwiebeln"]);
    const due = (today: string) => dueItems(wanted, c, today).length;
    expect(due("2026-12-04")).toBe(0);
    expect(due("2026-12-09")).toBe(0);
    expect(due("2026-12-11")).toBe(1);
  });

  it("a later item that also gave a row is no miss", () => {
    const text = write("", {
      regular: outcome({ later: ["zwiebeln"], misses: ["zwiebeln"] }),
      wanted,
    }).text;
    expect(read(text).header.misses).toHaveLength(1);
  });
});

describe("a regular row that is this week's offer", () => {
  const row = (title: string, price: number): FetchedProduct => ({
    id: title,
    title,
    price,
    kind: "regular",
    page: "/p",
  });
  const flyer = (title: string, price: number): FetchedProduct => ({ id: `o-${title}`, title, price, kind: "offer" });

  it("is not kept when a flyer offer is the same product at the same price", () => {
    const out = withoutOffers(
      outcome({ products: [row("Probe-Butter 250 g", 1.79), row("Probe-Honig 500 g", 3.49)] }),
      outcome({ products: [flyer("Probe-Butter", 1.79)] }),
    );
    expect(out.products.map((p) => p.title)).toEqual(["Probe-Honig 500 g"]);
    expect(out.note).toMatch(/1 regular price\(s\) equal a current flyer offer/);
  });

  it("is kept at another price, for another product, and without flyer rows", () => {
    const rows = [row("Probe-Butter 250 g", 2.19)];
    expect(
      withoutOffers(outcome({ products: rows }), outcome({ products: [flyer("Probe-Butter", 1.79)] })),
    ).toMatchObject({
      products: rows,
    });
    expect(
      withoutOffers(outcome({ products: rows }), outcome({ products: [flyer("Probe-Quark", 2.19)] })),
    ).toMatchObject({
      products: rows,
    });
    expect(withoutOffers(outcome({ products: rows }), undefined).products).toEqual(rows);
  });
});

describe("the notice and the hosts it names", () => {
  const store = (initial: unknown) => {
    let v = initial;
    return { load: () => v, save: (x: unknown) => void (v = x) };
  };

  it("a confirmation of an older notice is asked again: neither the button nor the automatic fetch counts it", () => {
    const old = new DeviceChoices(store(true), store(true), undefined, store(undefined));
    expect(old.confirmed()).toBe(false);
    expect(old.autoOn()).toBe(false);
  });

  it("confirming writes the version, and the same version stays confirmed", () => {
    const version = store(undefined);
    const device = new DeviceChoices(store(undefined), store(undefined), undefined, version);
    device.confirm(true);
    expect(version.load()).toBe(NOTICE_VERSION);
    expect(device.confirmed()).toBe(true);
    expect(device.autoOn()).toBe(true);
  });

  it("without a store for the version the confirmation alone counts", () => {
    expect(new DeviceChoices(store(true), store(true)).confirmed()).toBe(true);
  });
});
