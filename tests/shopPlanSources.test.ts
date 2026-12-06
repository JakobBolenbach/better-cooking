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

  it("a chain without a note has no note; a foreign text in its place is its own state", () => {
    expect(of(input(["Lidl"], {}), "lidl")?.noNote).toBe(true);
    const foreign = of(input(["Lidl"], { lidl: "---\nbetter-cooking: x\n---\nnot a note" }), "lidl");
    expect(foreign?.foreign).toBe(true);
    expect(foreign?.noNote).toBeUndefined();
  });

  it("a damaged note is damaged, not missing, and is not paused or promised to be created", () => {
    const bad = note("lidl", "Lidl", {
      regular: [row("Vollmilch")],
      attempt: { day: "2026-12-01", result: "blocked" },
    }).replace("regular: 1", "regular: 5");
    const c = of(input(["Lidl"], { lidl: bad }), "lidl");
    expect(c?.damaged).toBe(true);
    expect(c?.noNote).toBeUndefined();
    expect(c?.paused).toBeUndefined();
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

  it("REWE has no offers page, and a phone is not promised a fetch of a desktop only chain", () => {
    const rewe = "| REWE | REWE Markt | | | 4300101 | yes |";
    const text = `# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n${rewe}\n`;
    const plan = (mobile?: boolean) =>
      planInput(LIST, text, { catalogs: {}, today: TODAY, ...(mobile ? { mobile } : {}) });
    expect(of(plan(), "rewe")).toMatchObject({ noOffers: true, fetch: "ready", noNote: true });
    expect(of(plan(true), "rewe")).toMatchObject({ noOffers: true, fetch: "blocked", noNote: true });
    expect(of(input(["Penny"], {}), "penny")?.noOffers).toBeUndefined();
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
    expect(i.sources?.referenceInUse).toBe(false);
    const nord = input(["Penny"], { "aldi-nord": note("aldi-nord", "Aldi Nord", { regular: [row("Vollmilch")] }) });
    expect(nord.sources).toMatchObject({ reference: ["Aldi Nord"], referenceInUse: false, referenceAsked: true });
  });

  it("Aldi Nord as a chain of the plan is in use for the reference fetch, with or without a note", () => {
    expect(input(["Aldi Nord"], {}).sources?.referenceInUse).toBe(true);
  });

  it("a chain by rule 3 only (no stop in use) is wide: its run asks for offers, never regular prices", () => {
    const wide = (id: string, name: string, over: Over = {}) =>
      planInput(LIST, stores("Penny"), {
        catalogs: { [id]: note(id, name, over) },
        today: TODAY,
        searches: { [id]: "failed" },
      });
    for (const [id, name] of [
      ["aldi-nord", "Aldi Nord"],
      ["aldi-sued", "Aldi Süd"],
    ] as const) {
      const i = wide(id, name);
      expect(of(i, id)?.regular).toBe("wide");
      // the same chain with a stop in use is asked for regular prices
      expect(of(input(["Penny", name], { [id]: note(id, name) }), id)?.regular).toBe("notYet");
    }
  });

  it("a wide Aldi Nord is no chain in use: the reference fetch is not covered until its note was asked, and its rows are named", () => {
    const wide = (over: Over) =>
      planInput(LIST, stores("Penny"), {
        catalogs: { "aldi-nord": note("aldi-nord", "Aldi Nord", over) },
        today: TODAY,
        searches: { "aldi-nord": "failed" },
      }).sources;
    expect(wide({})).toMatchObject({ referenceInUse: false, referenceAsked: false, reference: [] });
    expect(wide({ regular: [row("Vollmilch")] })).toMatchObject({ referenceAsked: true, reference: ["Aldi Nord"] });
    expect(wide({ misses: ["thymian"] })).toMatchObject({ referenceAsked: true });
  });

  it("a reference note that was not asked (offers only, a refusal) neither covers nor is named; a pause is carried", () => {
    const only = input(["Penny"], { "aldi-nord": note("aldi-nord", "Aldi Nord") }).sources;
    expect(only).toMatchObject({ referenceAsked: false, reference: [] });
    expect(only?.referencePaused).toBeUndefined();
    const blocked = note("aldi-nord", "Aldi Nord", { attempt: { day: "2026-12-01", result: "blocked" } });
    const s = input(["Penny"], { "aldi-nord": blocked }).sources;
    expect(s).toMatchObject({ referenceAsked: false, reference: [], referencePaused: "2026-12-08" });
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

describe('planSources: whether "Fetch prices" can ask the chain', () => {
  it("a chain without a market that is in use is ready; one that needs a market and has none is blocked", () => {
    const i = input(["Aldi Nord", "Penny"], {});
    expect(of(i, "aldi-nord")?.fetch).toBe("ready");
    expect(of(i, "penny")?.fetch).toBe("blocked");
  });

  it('a chain with one big download is its own state: "Fetch prices" never asks it, with a market or without', () => {
    const withMarket = planInput(
      LIST,
      `${stores("Penny")}\n## Lidl Muster\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n`,
      {
        catalogs: {},
        today: TODAY,
      },
    );
    expect(of(withMarket, "lidl")).toMatchObject({ fetch: "large", noNote: true });
    // no market: the run skips it for that reason, whatever button there is
    expect(of(input(["Lidl"], {}), "lidl")?.fetch).toBe("blocked");
  });

  it("a candidate by rule 3 that needs a market is no fetch target: its note is read as it stands", () => {
    const globus = note("globus", "Globus", { regular: [row("Vollmilch")] });
    const i = planInput(LIST, stores("Penny"), {
      catalogs: { penny: note("penny", "Penny"), globus },
      today: TODAY,
      searches: { globus: "failed" },
    });
    expect(of(i, "globus")).toMatchObject({ fetch: "notTarget", regular: "byName" });
    // without regular rows it is not said to be "not fetched yet" either: nothing asks it
    const bare = planInput(LIST, stores("Penny"), {
      catalogs: { penny: note("penny", "Penny"), globus: note("globus", "Globus") },
      today: TODAY,
      searches: { globus: "failed" },
    });
    expect(of(bare, "globus")).toMatchObject({ fetch: "notTarget", regular: "unknown" });
  });

  it("a wide chain whose note holds regular rows (earlier use, the reference run) is read by name, not 'only offers asked'", () => {
    const i = planInput(LIST, stores("Penny"), {
      catalogs: {
        penny: note("penny", "Penny"),
        "aldi-nord": note("aldi-nord", "Aldi Nord", { regular: [row("Vollmilch")] }),
      },
      today: TODAY,
      searches: { "aldi-nord": "failed" },
    });
    expect(of(i, "aldi-nord")).toMatchObject({ fetch: "ready", regular: "byName" });
  });

  it("a text at the note's path that is no prices note blocks the chain", () => {
    expect(
      of(input(["Aldi Nord"], { "aldi-nord": "---\nbetter-cooking: x\n---\nnot a note" }), "aldi-nord"),
    ).toMatchObject({
      fetch: "blocked",
      foreign: true,
    });
  });

  it("the pause is a fact of the automatic fetch; the chain stays ready", () => {
    const blocked = note("aldi-nord", "Aldi Nord", { attempt: { day: "2026-12-01", result: "blocked" } });
    expect(of(input(["Aldi Nord"], { "aldi-nord": blocked }), "aldi-nord")).toMatchObject({
      fetch: "ready",
      paused: "2026-12-08",
    });
  });
});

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

  it("no hint once every item without a price was asked of the reference note, or when Aldi Nord is a chain of the plan", () => {
    const asked = { ...penny, "aldi-nord": note("aldi-nord", "Aldi Nord", { misses: ["milch", "thymia"] }) };
    expect(viewOf(input(["Penny"], asked), { on: true, declined: false }).sources?.hint).toBeUndefined();
    expect(viewOf(input(["Penny", "Aldi Nord"], penny), { on: false, declined: false }).sources?.hint).toBe(undefined);
  });

  it("an item that came onto the list after the reference run is not covered by the note: not fetched yet, or paused", () => {
    // the note was asked for the milk and missed another item, the thyme was never asked
    const later = { ...penny, "aldi-nord": note("aldi-nord", "Aldi Nord", { misses: ["kardamom"] }) };
    const flags = { on: true, declined: false };
    expect(viewOf(input(["Penny"], later), flags).sources).toMatchObject({ hint: "notFetched", referenceAsked: true });
    const stopped = note("aldi-nord", "Aldi Nord", {
      misses: ["kardamom"],
      attempt: { day: "2026-12-01", result: "blocked" },
    });
    expect(viewOf(input(["Penny"], { ...penny, "aldi-nord": stopped }), flags).sources?.hint).toBe("paused");
  });

  it("a reference note that nothing is written to promises no fetch", () => {
    const foreign = { ...penny, "aldi-nord": "---\nbetter-cooking: x\n---\nnot a note" };
    expect(viewOf(input(["Penny"], foreign), { on: true, declined: false }).sources?.hint).toBeUndefined();
  });

  it("a wide Aldi Nord with offers only still gets the hint, a paused one gets the paused hint", () => {
    const wide = (catalog: string, flags: ReferenceFlags) =>
      viewOf(
        planInput(LIST, stores("Penny"), {
          catalogs: { penny: penny.penny, "aldi-nord": catalog },
          today: TODAY,
          searches: { "aldi-nord": "failed" },
        }),
        flags,
      ).sources;
    const offers = note("aldi-nord", "Aldi Nord");
    expect(wide(offers, { on: false, declined: false })?.hint).toBe("off");
    expect(wide(offers, { on: true, declined: true })?.hint).toBe("declined");
    expect(wide(offers, { on: true, declined: false })?.hint).toBe("notFetched");
    const blocked = note("aldi-nord", "Aldi Nord", { attempt: { day: "2026-12-01", result: "blocked" } });
    expect(wide(blocked, { on: true, declined: false })).toMatchObject({
      hint: "paused",
      referencePaused: "2026-12-08",
    });
  });

  it("a plan without a chain still says the hint", () => {
    const v = viewOf(input([], {}), { on: false, declined: false });
    expect(v.sources).toMatchObject({ chains: [], hint: "off" });
  });
});

describe("planSources: a Lidl stop without a known region (#402)", () => {
  const LIDL = (id: string) =>
    `# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Lidl | Lidl | | | ${id} | yes |\n`;
  const lidlNote = (regions: { id: string; region: string }[]): string =>
    formatCatalog(
      {
        header: { chain: "lidl", format: "chain", fetched: "2026-12-01T10:00", sources: [], misses: [], regions },
        offers: [],
        regular: [],
      },
      "Lidl",
      "en",
    );
  const lidl = (stores: string, catalogs: Record<string, string>) =>
    of(planInput(LIST, stores, { catalogs, today: TODAY }), "lidl");

  it("is marked when the representative market has no region, with or without a note", () => {
    expect(lidl(LIDL("DE90001"), {})?.regionUnknown).toBe(true);
    expect(lidl(LIDL("DE90001"), { lidl: lidlNote([]) })?.regionUnknown).toBe(true);
  });
  it("is not marked when the note knows the region, or the stop has no Lidl market id (no run asks it)", () => {
    expect(
      lidl(LIDL("DE90001"), { lidl: lidlNote([{ id: "DE90001", region: "901" }]) })?.regionUnknown,
    ).toBeUndefined();
    expect(lidl(LIDL(""), {})?.regionUnknown).toBeUndefined();
  });
  it("is never marked for another chain", () => {
    expect(of(input(["Penny"], { penny: note("penny", "Penny") }), "penny")?.regionUnknown).toBeUndefined();
  });
});
