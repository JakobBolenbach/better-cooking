import { describe, expect, it } from "vitest";
import { retarget, startValues, storeEditOf } from "../src/ui/storesDraft";
import { parseStoresNote } from "../src/storesNote";
import type { Draft } from "../src/ui/storesUi";
import type { StoreInfo } from "../src/storesNote";

const lidl: StoreInfo = { id: "lidl", name: "Lidl", place: "Berlin", km: 1.5, tips: [], inNote: true, other: false };

describe("storeEditOf", () => {
  it("sends only the changed fields, each with the value the form was opened on", () => {
    const v = { ...startValues(lidl), km: "2,5" };
    expect(storeEditOf(lidl, v)).toEqual({
      kind: "saveStore",
      name: "Lidl",
      was: "Lidl",
      km: { from: 1.5, to: 2.5 },
    });
  });
  it("is nothing when nothing changed", () => {
    expect(storeEditOf(lidl, startValues(lidl))).toBeNull();
  });
  it("a store whose distance could not be read starts empty and keeps its line unless the distance is typed", () => {
    const odd = { ...lidl, km: undefined };
    expect(startValues(odd).km).toBe("");
    expect(storeEditOf(odd, { ...startValues(odd), place: "Köln" })).toMatchObject({
      place: { from: "Berlin", to: "Köln" },
    });
    expect(storeEditOf(odd, { ...startValues(odd), place: "Köln" })).not.toHaveProperty("km");
    expect(storeEditOf(odd, { ...startValues(odd), km: "3" })).toMatchObject({ km: { from: undefined, to: 3 } });
  });
  it("a new store is always written, with the name only when nothing else is typed", () => {
    expect(storeEditOf(null, { name: " Aldi ", place: "", km: "", chain: "" })).toEqual({
      kind: "saveStore",
      name: "Aldi",
      was: undefined,
    });
  });
  it("a chain chosen or taken away is a change with the value the form started on", () => {
    expect(storeEditOf(lidl, { ...startValues(lidl), chain: "aldi-nord" })).toMatchObject({
      chain: { from: "", to: "aldi-nord" },
    });
    const aldi = { ...lidl, chain: "aldi-nord" };
    expect(storeEditOf(aldi, { ...startValues(aldi), chain: "" })).toMatchObject({
      chain: { from: "aldi-nord", to: "" },
    });
    expect(storeEditOf(aldi, startValues(aldi))).toBeNull();
  });
  it("emptying the place removes it", () => {
    expect(storeEditOf(lidl, { ...startValues(lidl), place: "" })).toMatchObject({ place: { from: "Berlin", to: "" } });
  });
});

describe("retarget", () => {
  const opened = (km: number) => {
    const t = parseStoresNote(`## Lidl\n- Place: Berlin\n- Distance: ${km} km\n`).stores[0];
    return { target: t, initial: startValues(t) };
  };
  it("takes over what the user did not touch and keeps what was typed (km 2 to 5 elsewhere, place typed here)", () => {
    const o = opened(2);
    const draft: Draft = { kind: "store", ...o, values: { ...o.initial, place: "Köln" } };
    const now = parseStoresNote("## Lidl\n- Place: Berlin\n- Distance: 5 km\n");
    const r = retarget(draft, now);
    expect(r).toMatchObject({
      values: { name: "Lidl", place: "Köln", km: "5" },
      initial: { place: "Berlin", km: "5" },
      lost: false,
    });
    expect(
      storeEditOf((r as Extract<Draft, { kind: "store" }>).target, (r as Extract<Draft, { kind: "store" }>).values),
    ).toEqual({
      kind: "saveStore",
      name: "Lidl",
      was: "Lidl",
      place: { from: "Berlin", to: "Köln" },
    });
  });
  it("marks a new store whose name now exists as the edit of that store", () => {
    const draft: Draft = {
      kind: "store",
      target: null,
      initial: startValues(null),
      values: { name: "lidl", place: "X", km: "", chain: "" },
    };
    const r = retarget(draft, parseStoresNote("## Lidl\n- Place: Berlin\n"));
    expect(r).toMatchObject({ existing: true, values: { name: "lidl", place: "X" } });
  });
  it("marks a store that is gone as lost and returns an unchanged draft as it is", () => {
    const o = opened(2);
    const draft: Draft = { kind: "store", ...o, values: o.initial };
    expect(retarget(draft, parseStoresNote("# Stores\n"))).toMatchObject({ target: null, lost: true });
    expect(retarget(draft, parseStoresNote("## Lidl\n- Place: Berlin\n- Distance: 2 km\n"))).toBe(draft);
  });
});
