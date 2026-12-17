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

describe("a regular row that is a current offer", () => {
  const row = (title: string, price: number, item?: string): FetchedProduct => ({
    id: title,
    title,
    price,
    kind: "regular",
    page: "/p",
    ...(item ? { item } : {}),
  });
  const flyer = (title: string, price: number) => ({ title, price });

  it("is not kept when an offer is the same product at the same price, and its item rests (later)", () => {
    const out = withoutOffers(
      outcome({ products: [row("Probe-Butter 250 g", 1.79, "butter"), row("Probe-Honig 500 g", 3.49, "honig")] }),
      [flyer("Probe-Butter", 1.79)],
    );
    expect(out.products.map((p) => p.title)).toEqual(["Probe-Honig 500 g"]);
    expect(out.later).toEqual(["butter"]);
    expect(out.note).toMatch(/1 regular price\(s\) equal a current offer/);
  });

  it("is kept at another price, for another product, and without offers", () => {
    const rows = [row("Probe-Butter 250 g", 2.19)];
    expect(withoutOffers(outcome({ products: rows }), [flyer("Probe-Butter", 1.79)])).toMatchObject({ products: rows });
    expect(withoutOffers(outcome({ products: rows }), [flyer("Probe-Quark", 2.19)])).toMatchObject({ products: rows });
    expect(withoutOffers(outcome({ products: rows }), []).products).toEqual(rows);
  });

  const butter = (price: number) => outcome({ products: [{ ...row("Probe-Butter 250 g", price, "butter") }] });
  const note = () =>
    write("", {
      offers: outcome({
        products: [
          ...many(6),
          { id: "ob", title: "Probe-Butter", price: 1.79, kind: "offer", from: "2026-11-30", until: "2026-12-05" },
        ],
        week: WEEK,
      }),
    }).text;
  const wantedButter = [{ key: "butter", name: "Probe-Butter" }];

  it("is checked against the fresh offers of the note when this run read no offers", () => {
    const m = write(note(), { regular: butter(1.79), wanted: wantedButter });
    const c = read(m.text);
    expect(c.regular).toHaveLength(0);
    expect(c.header.misses.map((x) => x.key)).toEqual(["butter"]);
    expect(dueItems(wantedButter, c, "2026-12-04")).toHaveLength(0);
    expect(m.m.entry.regular).toBe(0);
  });

  it("is kept when the note's offers are not fresh any more, or the price differs", () => {
    expect(
      read(write(note(), { today: "2026-12-20", regular: butter(1.79), wanted: wantedButter }).text).regular,
    ).toHaveLength(1);
    expect(read(write(note(), { regular: butter(2.19), wanted: wantedButter }).text).regular).toHaveLength(1);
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

  it("a device that confirmed the notice of 03.12.2026 has not seen EDEKA's host: it is asked again", () => {
    const before = new DeviceChoices(store(true), store(true), undefined, store("2026-12-03"));
    expect(before.confirmed()).toBe(false);
    expect(before.autoOn()).toBe(false);
    expect(NOTICE_VERSION >= "2026-12-06").toBe(true);
  });

  it("a device that confirmed the notice of 05.12.2026 has not seen REWE's host: it is asked again", () => {
    const before = new DeviceChoices(store(true), store(true), undefined, store("2026-12-05"));
    expect(before.confirmed()).toBe(false);
    expect(before.autoOn()).toBe(false);
    expect(NOTICE_VERSION >= "2026-12-07").toBe(true);
  });

  it("a device that confirmed the notice of 06.12.2026 is asked again: on a phone it did not list REWE's host, and REWE's sentence changed", () => {
    const before = new DeviceChoices(store(true), store(true), undefined, store("2026-12-06"));
    expect(before.confirmed()).toBe(false);
    expect(before.autoOn()).toBe(false);
    expect(NOTICE_VERSION >= "2026-12-07").toBe(true);
  });

  it("a device that confirmed the notice of 07.12.2026 has not seen the Lidl flyer's hosts and size: it is asked again, no automatic fetch before (#676)", () => {
    const before = new DeviceChoices(store(true), store(true), undefined, store("2026-12-07"));
    expect(before.confirmed()).toBe(false);
    expect(before.autoOn()).toBe(false);
    expect(NOTICE_VERSION).toBe("2026-12-17");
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
