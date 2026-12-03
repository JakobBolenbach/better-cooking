// What the plan says it searched, per chain, above "Not in this plan" (#342, ADR 0012): offers only, earlier prices, the regular catalog by name, paused,
// not fetched yet, no note, and the hint for reference prices with the device states of the fetch bar. Self-written notes.
import { describe, expect, it } from "vitest";
import type { PriceCatalog, RegularRow } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import type { FetchResult } from "../src/priceCatalogCells";
import { planInput, runPlan, type PlanInput } from "../src/shopPlanItems";
import { planView, type PlanView } from "../src/shopPlanView";
import type { ReferenceFlags } from "../src/shopPlanMissing";

const TODAY = "2026-12-02";
const stores = (...chains: string[]): string =>
  `# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n${chains
    .map((c) => `| ${c} | ${c} | | | | yes |`)
    .join("\n")}\n`;
const row = (product: string, kind: RegularRow["kind"] = "regular"): RegularRow => ({
  product,
  brand: "",
  price: 1,
  amount: "1 l",
  unitPrice: "",
  seen: "2026-12-01",
  kind,
  id: `${kind}-${product}`,
  page: kind === "regular" ? `/p/${product}` : "",
});
interface Over {
  regular?: RegularRow[];
  misses?: string[];
  attempt?: { day: string; result: FetchResult };
  regularHold?: string;
}
const note = (chain: string, name: string, over: Over = {}): string => {
  const catalog: PriceCatalog = {
    header: {
      chain,
      format: "chain",
      fetched: "2026-12-01T10:00",
      week: { from: "2026-11-30", until: "2026-12-06" },
      sources: [],
      misses: (over.misses ?? []).map((key) => ({ key, day: "2026-12-01" })),
      ...(over.attempt ? { attempt: over.attempt } : {}),
      ...(over.regularHold ? { regularHold: over.regularHold } : {}),
    },
    offers: [],
    regular: over.regular ?? [],
  };
  return formatCatalog(catalog, name, "en");
};
const LIST = "# List\n\n- [ ] 1 l Milch\n- [ ] 1 Zweig Thymian\n";
const input = (chains: string[], catalogs: Record<string, string>): PlanInput =>
  planInput(LIST, stores(...chains), { catalogs, today: TODAY });
const of = (i: PlanInput, id: string) => i.sources?.chains.find((c) => c.id === id);

describe("planSources: what is read per chain", () => {
  it("a chain that publishes offers only says so, with earlier prices when its note holds them", () => {
    const plain = input(["Penny"], { penny: note("penny", "Penny") });
    expect(of(plain, "penny")).toMatchObject({ regular: "none", earlier: false });
    expect(of(plain, "penny")?.noNote).toBeUndefined();
    const statt = input(["Penny"], { penny: note("penny", "Penny", { regular: [row("Vollmilch", "earlier")] }) });
    expect(of(statt, "penny")).toMatchObject({ regular: "none", earlier: true });
  });

  it("a chain with a regular catalog: by name once its note holds regular rows or misses, not yet otherwise", () => {
    expect(of(input(["Aldi Nord"], { "aldi-nord": note("aldi-nord", "Aldi Nord") }), "aldi-nord")?.regular).toBe(
      "notYet",
    );
    const rows = note("aldi-nord", "Aldi Nord", { regular: [row("Vollmilch")] });
    expect(of(input(["Aldi Nord"], { "aldi-nord": rows }), "aldi-nord")?.regular).toBe("byName");
    const misses = note("aldi-nord", "Aldi Nord", { misses: ["thymian"] });
    expect(of(input(["Aldi Nord"], { "aldi-nord": misses }), "aldi-nord")?.regular).toBe("byName");
  });

  it("a chain without a note, or with a damaged one, has no note", () => {
    expect(of(input(["Lidl"], {}), "lidl")?.noNote).toBe(true);
    expect(of(input(["Lidl"], { lidl: "---\nbetter-cooking: x\n---\nnot a note" }), "lidl")?.noNote).toBe(true);
  });

  it("a refusal pauses the chain for a week from the day of the attempt", () => {
    const blocked = note("kaufland", "Kaufland", { attempt: { day: "2026-12-01", result: "blocked" } });
    expect(of(input(["Kaufland"], { kaufland: blocked }), "kaufland")?.paused).toBe("2026-12-08");
    const old = note("kaufland", "Kaufland", { attempt: { day: "2026-11-01", result: "blocked" } });
    expect(of(input(["Kaufland"], { kaufland: old }), "kaufland")?.paused).toBeUndefined();
  });

  it("the regular part of Aldi Süd is held back after its own host refused", () => {
    const held = note("aldi-sued", "Aldi Süd", { regularHold: "2026-12-01" });
    expect(of(input(["Aldi Süd"], { "aldi-sued": held }), "aldi-sued")?.regular).toBe("held");
    const over = note("aldi-sued", "Aldi Süd", { regularHold: "2026-11-01" });
    expect(of(input(["Aldi Süd"], { "aldi-sued": over }), "aldi-sued")?.regular).toBe("notYet");
  });

  it("a chain stands once, however many stops it has", () => {
    const two = planInput(LIST, stores("Penny", "Penny"), {
      catalogs: { penny: note("penny", "Penny") },
      today: TODAY,
    });
    expect(two.sources?.chains.map((c) => c.id)).toEqual(["penny"]);
  });

  it("reference chains whose note was read are named when they are no chain of the plan", () => {
    const globus = note("globus", "Globus", { regular: [row("Vollmilch")] });
    const i = input(["Penny"], { penny: note("penny", "Penny"), globus });
    expect(i.sources?.reference).toEqual(["Globus"]);
    expect(i.sources?.referenceCovered).toBe(false);
    const nord = input(["Penny"], { "aldi-nord": note("aldi-nord", "Aldi Nord", { regular: [row("Vollmilch")] }) });
    expect(nord.sources).toMatchObject({ reference: ["Aldi Nord"], referenceCovered: true });
  });

  it("Aldi Nord as a chain of the plan covers the reference fetch, with or without a note", () => {
    expect(input(["Aldi Nord"], {}).sources?.referenceCovered).toBe(true);
  });

  it("a caller that only asks which items no candidate prices gets no summary", () => {
    const i = planInput(LIST, stores("Penny"), { catalogs: {}, today: TODAY, withoutReference: true });
    expect(i.sources).toBeUndefined();
  });
});

const viewOf = (i: PlanInput, reference?: ReferenceFlags): PlanView => {
  const req = { today: TODAY, mode: "atMost" as const, ...(reference ? { reference } : {}) };
  return planView(runPlan(i, req), i, req)!;
};

describe("the summary and the hint in the view", () => {
  const penny = { penny: note("penny", "Penny", { regular: [row("Vollmilch", "earlier")] }) };

  it("is there when an item has no price anywhere, with the count", () => {
    const v = viewOf(input(["Penny"], penny));
    expect(v.sources?.chains.map((c) => c.name)).toEqual(["Penny"]);
    expect(v.sources?.unpriced).toBe(1);
    expect(v.missing.map((m) => m.why?.kind)).toEqual(["none"]);
  });

  it("is not there when every item has a price", () => {
    const i = planInput("# List\n\n- [ ] 1 l Vollmilch\n", stores("Penny"), {
      catalogs: { penny: note("penny", "Penny", { regular: [row("Vollmilch")] }) },
      today: TODAY,
    });
    expect(viewOf(i).sources).toBeUndefined();
  });

  it("gives no reference hint without the page's flags", () => {
    expect(viewOf(input(["Penny"], penny)).sources?.hint).toBeUndefined();
  });

  it("hint: setting off, this device declined, not fetched yet", () => {
    const i = input(["Penny"], penny);
    expect(viewOf(i, { on: false, declined: false }).sources?.hint).toBe("off");
    // the setting is the first reason, whatever the device said
    expect(viewOf(i, { on: false, declined: true }).sources?.hint).toBe("off");
    expect(viewOf(i, { on: true, declined: true }).sources?.hint).toBe("declined");
    expect(viewOf(i, { on: true, declined: false }).sources?.hint).toBe("notFetched");
  });

  it("no hint once the reference note was read, or when Aldi Nord is a chain of the plan", () => {
    const nord = { ...penny, "aldi-nord": note("aldi-nord", "Aldi Nord", { regular: [row("Vollmilch")] }) };
    expect(viewOf(input(["Penny"], nord), { on: true, declined: false }).sources?.hint).toBeUndefined();
    expect(viewOf(input(["Penny", "Aldi Nord"], penny), { on: false, declined: false }).sources?.hint).toBe(undefined);
  });

  it("a plan without a chain still says the hint", () => {
    const v = viewOf(input([], {}), { on: false, declined: false });
    expect(v.sources).toMatchObject({ chains: [], hint: "off" });
  });
});
