// @vitest-environment jsdom
// The page "Shopping plan" says once, above "Not in this plan", what was searched per chain and why there is no reference price (#342, ADR 0012 D9);
// a line without a price stays neutral. The hint's buttons open the setting or the way back and never fetch. Self-written notes.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ShopPlanPage } from "../src/ui/shopPlanPage";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import { DEFAULTS } from "../src/settings";
import { IDLE, type PricesApi } from "../src/fetchProgress";
import { formatCatalog } from "../src/priceCatalogWrite";
import { todayIso } from "../src/parse";
import { chainWhat } from "../src/ui/shopPlanSources";
import { useGuide } from "./setupHarness";

const g = useGuide();

const LIST = "# List\n\n- [ ] 1 l Milch\n- [ ] 1 Zweig Thymian\n- [ ] 2 TL Zimt\n";
const STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny | | | | yes |\n";
const PENNY = formatCatalog(
  {
    header: { chain: "penny", format: "chain", fetched: "2026-12-01T10:00", sources: [], misses: [] },
    offers: [],
    regular: [
      {
        product: "Vollmilch",
        brand: "",
        price: 1,
        amount: "1 l",
        unitPrice: "",
        seen: "2026-12-01",
        kind: "regular",
        id: "a",
        page: "",
      },
    ],
  },
  "Penny",
  "en",
);

const api = (declined: boolean, run = vi.fn(() => Promise.resolve())): PricesApi => ({
  state: () => IDLE,
  subscribe: () => () => undefined,
  run,
  cancel: () => undefined,
  confirmed: () => true,
  confirm: () => undefined,
  chainsInUse: () => [{ name: "Aldi Nord", hosts: ["example.invalid"], reference: true }],
  autoOn: () => false,
  autoStored: () => undefined,
  setAuto: () => undefined,
  auto: () => Promise.resolve(),
  referenceAsk: () => false,
  referenceDeclined: () => declined,
  confirmReference: () => undefined,
});

const mount = (over: {
  reference: boolean;
  declined: boolean;
  run?: ReturnType<typeof vi.fn>;
  onSettings?: () => void;
  list?: string;
  stores?: string;
  catalogs?: Record<string, string>;
  ask?: boolean;
}) => {
  const Page = () =>
    h(ShopPlanPage, {
      shopping: over.list ?? LIST,
      stores: over.stores ?? STORES,
      catalogs: over.catalogs ?? { penny: PENNY },
      prices: { ...api(over.declined, over.run as never), ...(over.ask ? { referenceAsk: () => true } : {}) },
      settings: { ...DEFAULTS, shopStoreCost: 0, shopKmCost: 0, shopReference: over.reference },
      ui: useShopPlanUi(),
      onStores: () => undefined,
      onSettings: over.onSettings,
      onBack: () => undefined,
    });
  void act(() => render(h(Page, {}), g.root));
};
const sources = () => g.root.querySelector("[data-sources]");
const missing = () => g.root.querySelector(".rz-sp-fehlt")?.textContent ?? "";

describe("the summary of what was searched", () => {
  it("names each chain of the plan above the list, which stays neutral for a line without a price", () => {
    mount({ reference: true, declined: false });
    expect(sources()?.textContent).toContain("Penny: offers only");
    // above the list, not inside it
    expect(sources()?.compareDocumentPosition(g.root.querySelector(".rz-sp-fehlt") as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(missing()).toContain("Thymian: no price yet");
    expect(missing()).toContain("Zimt: no price yet");
    expect(missing()).not.toContain("similar");
    expect(missing()).not.toContain("no source");
  });

  it("a chain with one big download names its own button, never “Fetch prices”", () => {
    const lidl = { id: "lidl", name: "Lidl", earlier: false, fetch: "large", regular: "none" } as const;
    expect(chainWhat({ ...lidl, noNote: true }, true, true)).toBe(
      "no prices note yet, “Fetch the Lidl flyer” fetches the prices",
    );
    expect(chainWhat({ ...lidl, damaged: true }, true, true)).toBe(
      "prices note damaged, “Fetch the Lidl flyer” fetches the prices",
    );
    // the button is not on the page: no promise
    expect(chainWhat({ ...lidl, noNote: true }, true, false)).toBe("no prices note yet");
    expect(chainWhat({ ...lidl, damaged: true }, false, false)).toBe("prices note damaged");
  });

  it("a chain without an offers page never says offers, and a blocked fetch promises nothing", () => {
    const rewe = {
      id: "rewe",
      name: "REWE",
      earlier: false,
      dayOffers: false,
      fetch: "ready",
      noOffers: true,
    } as const;
    expect(chainWhat({ ...rewe, regular: "byName" })).toBe("regular prices by name");
    expect(chainWhat({ ...rewe, regular: "byName", dayOffers: true })).toBe(
      "regular prices by name, offers of the fetch day",
    );
    expect(chainWhat({ ...rewe, regular: "notYet" })).toBe("regular prices not fetched yet");
    expect(chainWhat({ ...rewe, regular: "notYet", noNote: true })).toBe(
      "no prices note yet, “Fetch prices” creates it",
    );
    // a blocked fetch (a note in the way, a chain not ready): the line does not promise "Fetch prices" creates the note
    expect(chainWhat({ ...rewe, regular: "notYet", noNote: true, fetch: "blocked" })).toBe("no prices note yet");
  });

  it("the words for one chain", () => {
    const base = { id: "x", name: "X", earlier: false, fetch: "ready" } as const;
    expect(chainWhat({ ...base, regular: "none" })).toBe("offers only");
    expect(chainWhat({ ...base, regular: "none", earlier: true })).toBe("offers, earlier prices");
    expect(chainWhat({ ...base, regular: "byName", earlier: true })).toBe(
      "offers, earlier prices, regular prices by name",
    );
    expect(chainWhat({ ...base, regular: "notYet" })).toBe("offers, regular prices not fetched yet");
    expect(chainWhat({ ...base, regular: "held", paused: "2026-12-08" })).toBe(
      "offers, regular prices paused, automatic fetch only from 8 Dec 2026",
    );
    expect(chainWhat({ ...base, regular: "wide" })).toBe("only offers asked");
    expect(chainWhat({ ...base, regular: "notYet", damaged: true, paused: "2026-12-08" })).toBe(
      "prices note damaged, “Fetch prices” rewrites it",
    );
    expect(chainWhat({ ...base, regular: "notYet", noNote: true })).toBe(
      "no prices note yet, “Fetch prices” creates it",
    );
  });

  it("a Lidl line with an unknown region names the national flyer and the way to the store search", () => {
    const base = {
      id: "lidl",
      name: "Lidl",
      earlier: false,
      fetch: "large",
      regular: "none",
      regionUnknown: true,
    } as const;
    expect(chainWhat({ ...base, noNote: true }, true, true)).toBe(
      "no prices note yet, “Fetch the Lidl flyer” fetches the prices, region unknown, so the national flyer is used (see the hint under “Where do you shop?”)",
    );
    expect(chainWhat({ ...base, regionUnknown: undefined, noNote: true }, true, true)).not.toContain("region unknown");
  });

  it("promises what “Fetch prices” does only for a chain it can ask", () => {
    const cannot = { id: "x", name: "X", earlier: false, fetch: "blocked", regular: "notYet" } as const;
    expect(chainWhat({ ...cannot, noNote: true })).toBe("no prices note yet");
    expect(chainWhat({ ...cannot, damaged: true })).toBe("prices note damaged");
    expect(chainWhat({ ...cannot, foreign: true })).toBe(
      "the path of the prices note holds another text, nothing is written there",
    );
    // no button on the page (no fetch API): no promise either
    const ready = { ...cannot, fetch: "ready" } as const;
    expect(chainWhat({ ...ready, noNote: true }, false)).toBe("no prices note yet");
    expect(chainWhat({ ...ready, damaged: true }, false)).toBe("prices note damaged");
    const not = { ...cannot, fetch: "notTarget" } as const;
    expect(chainWhat({ ...not, regular: "byName" })).toBe(
      "offers, regular prices by name, not asked, state of the note",
    );
    expect(chainWhat({ ...not, regular: "unknown", noNote: true })).toBe("no prices note yet");
    // the pause of the automatic fetch is no word about a chain nothing asks
    expect(chainWhat({ ...not, regular: "unknown", paused: "2026-12-08" })).toBe(
      "offers, not asked, state of the note",
    );
  });
});

describe("the reference hint", () => {
  it("setting off: once, with a button to the setting that fetches nothing", () => {
    const run = vi.fn(() => Promise.resolve());
    const onSettings = vi.fn();
    mount({ reference: false, declined: false, run, onSettings });
    const hints = g.root.querySelectorAll("[data-reference-hint]");
    expect(hints).toHaveLength(1);
    expect(hints[0].textContent).toContain(
      "Fetch reference prices is off: without a reference price 2 items stay without a price",
    );
    void act(() => (hints[0].querySelector("button") as HTMLElement).click());
    expect(onSettings).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
  });

  it("declined on this device: the button opens the way back notice (no box) and fetches nothing", () => {
    const run = vi.fn(() => Promise.resolve());
    mount({ reference: true, declined: true, run });
    const hint = g.root.querySelector("[data-reference-hint]");
    expect(hint?.getAttribute("data-reference-hint")).toBe("declined");
    expect(g.root.querySelector("[data-reference-notice]")).toBeNull();
    void act(() => (hint?.querySelector("button") as HTMLElement).click());
    expect(g.root.querySelector("[data-reference-notice]")).not.toBeNull();
    expect(g.root.querySelector("input[type=checkbox]")).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });

  it("not fetched yet: says so, no button", () => {
    mount({ reference: true, declined: false });
    const hint = g.root.querySelector("[data-reference-hint]");
    expect(hint?.getAttribute("data-reference-hint")).toBe("notFetched");
    expect(hint?.querySelector("button")).toBeNull();
  });
});

describe("the hint's words and where the block stands", () => {
  const ONE = "# List\n\n- [ ] 1 l Milch\n- [ ] 1 Zweig Thymian\n";
  const hint = () => g.root.querySelector("[data-reference-hint]")?.textContent ?? "";

  it("one item has its own words, in all three hints", () => {
    mount({ reference: false, declined: false, list: ONE });
    expect(hint()).toContain("1 item stays without a price");
    expect(hint()).toContain("estimate it");
    mount({ reference: true, declined: true, list: ONE });
    expect(hint()).toContain("1 item stays without a price");
    mount({ reference: true, declined: false, list: ONE });
    expect(hint()).toContain("1 item stays without a price");
  });

  it("not fetched: says what “Fetch prices” does next, asks first on a device not yet asked", () => {
    // a chain without a market is fetchable, so the button is there
    const sued = STORES.replace("Penny | Penny", "Aldi Süd | Aldi Süd");
    const note = PENNY.replace("chain: penny", "chain: aldi-sued");
    mount({ reference: true, declined: false, list: ONE, stores: sued, catalogs: { "aldi-sued": note } });
    expect(hint()).toContain("“Fetch prices” gets them.");
    mount({ reference: true, declined: false, list: ONE, stores: sued, catalogs: { "aldi-sued": note }, ask: true });
    expect(hint()).toContain("asks you first");
  });

  it("paused: the automatic fetch rests, but the button asks now (or asks first), and the hint says so", () => {
    const sued = STORES.replace("Penny | Penny", "Aldi Süd | Aldi Süd");
    const south = PENNY.replace("chain: penny", "chain: aldi-sued");
    const stopped = formatCatalog(
      {
        header: {
          chain: "aldi-nord",
          format: "chain",
          fetched: "2026-12-01T10:00",
          sources: [],
          misses: [{ key: "kardamom", day: "2026-12-01" }],
          attempt: { day: todayIso(), result: "blocked" },
        },
        offers: [],
        regular: [],
      },
      "Aldi Nord",
      "en",
    );
    const catalogs = { "aldi-sued": south, "aldi-nord": stopped };
    mount({ reference: true, declined: false, list: ONE, stores: sued, catalogs });
    expect(g.root.querySelector("[data-reference-hint]")?.getAttribute("data-reference-hint")).toBe("paused");
    expect(hint()).toContain("the automatic fetch rests until");
    expect(hint()).toContain("“Fetch prices” gets them right now.");
    expect(hint()).not.toContain("until then");
    mount({ reference: true, declined: false, list: ONE, stores: sued, catalogs, ask: true });
    expect(hint()).toContain("asks you first");
  });

  it("a damaged note is said once, in the chain's line of the summary", () => {
    const bad = PENNY.replace("regular: 1", "regular: 5");
    mount({ reference: true, declined: false, list: ONE, catalogs: { penny: bad } });
    expect(sources()?.textContent).toContain("Penny: prices note damaged");
    expect(g.root.textContent?.match(/damaged/g)).toHaveLength(1);
    expect(g.root.textContent).not.toContain("are damaged");
  });

  it("not fetched, no chain that can be fetched: promises nothing", () => {
    const none =
      "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Corner shop | Corner shop | | | | yes |\n";
    mount({ reference: true, declined: false, list: ONE, stores: none, catalogs: { penny: PENNY } });
    expect(hint()).toContain("not fetched yet");
    expect(hint()).not.toContain("Fetch prices");
  });

  it("declined with nothing to fetch for: the button still opens the notice", () => {
    const none =
      "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Corner shop | Corner shop | | | | yes |\n";
    mount({ reference: true, declined: true, list: ONE, stores: none, catalogs: { penny: PENNY } });
    const button = g.root.querySelector("[data-reference-hint] button") as HTMLElement;
    void act(() => button.click());
    expect(g.root.querySelector("[data-reference-notice]")).not.toBeNull();
  });

  it("stands under “no match” (no price for anything) and under “no prices” (no note yet)", () => {
    mount({ reference: false, declined: false, list: "# List\n\n- [ ] 1 Zweig Thymian\n" });
    expect(sources()).not.toBeNull();
    expect(hint()).toContain("off");
    mount({ reference: false, declined: false, list: ONE, catalogs: {} });
    expect(sources()?.textContent).toContain("no prices note yet");
    expect(hint()).toContain("Fetch reference prices is off");
  });
});

const LIDL_ONLY =
  "# Stores\n\n## Lidl Muster\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n";
const chainLines = () => g.root.querySelector(".rz-sp-liste")?.textContent ?? "";

describe("a chain with one big download on the page", () => {
  it("with a market and no note: names the flyer button and never promises “Fetch prices”", () => {
    mount({ reference: false, declined: false, stores: LIDL_ONLY, catalogs: {} });
    expect(chainLines()).toContain("Lidl: no prices note yet, “Fetch the Lidl flyer” fetches the prices");
    expect(chainLines()).not.toContain("“Fetch prices”");
  });

  it("beside a chain the button fetches, each line names its own button", () => {
    const aldi =
      "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n";
    mount({
      reference: false,
      declined: false,
      stores: `# Stores\n\n## Branches\n\n${aldi}\n${LIDL_ONLY.split("\n\n").pop()}`,
      catalogs: {},
    });
    expect(chainLines()).toContain("Aldi Nord: no prices note yet, “Fetch prices” creates it");
    expect(chainLines()).toContain("Lidl: no prices note yet, “Fetch the Lidl flyer” fetches the prices");
  });
});
