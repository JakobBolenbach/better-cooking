// @vitest-environment jsdom
// The route, the Google Maps button, the map and the reference prices on the page "Shopping plan" (#337, ADR 0012 D6, D7, D9). Self-written notes with invented stops.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ShopPlanPage } from "../src/ui/shopPlanPage";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import type { RouteKit } from "../src/ui/shopPlanRoute";
import { DEFAULTS } from "../src/settings";
import { setLanguage } from "../src/i18n";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { useGuide } from "./setupHarness";

const g = useGuide();

const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const PRICE =
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n";
const STORES = `---
place: 50667 Musterstadt
place-coordinates: [50.94, 6.96]
radius: 15
---
# Stores

## Branches

${HEAD}| Penny | Penny Nord | Weg 1, 50667 Musterstadt | 51.00000, 6.96000 | 100001 | auto |
| Kaufland | Kaufland Ost | Allee 2, 50668 Musterstadt | 50.94000, 7.06000 | DE1234 | auto |

## Prices

${PRICE}| Penny | Milch | | 1,00 | 1 l | | | 2026-12-01 | manual |
| Penny | Mehl | | 5,00 | 1 kg | | | 2026-12-01 | manual |
| Kaufland | Milch | | 5,00 | 1 l | | | 2026-12-01 | manual |
| Kaufland | Mehl | | 0,80 | 1 kg | | | 2026-12-01 | manual |
`;
// Each chain is much dearer for the other item, so the plan goes to both (P4 of 07.12.2026: a full-range chain without a price would count the usual price).
const LIST = "# List\n\n- [ ] 1 l Milch\n- [ ] 1 kg Mehl\n- [ ] 1 kg Zucker\n- [ ] Kaviar\n";
const reg = (product: string, p: number, amount: string): PriceCatalog["regular"][number] => ({
  product,
  brand: "",
  price: p,
  amount,
  unitPrice: "",
  seen: "2026-12-01",
  kind: "regular",
  id: product,
  page: "",
});
const ALDI_NORD = formatCatalog(
  {
    header: { chain: "aldi-nord", format: "chain", fetched: "2026-12-01T10:00", sources: [], misses: [] },
    offers: [],
    regular: [reg("Haushaltszucker", 0.99, "1 kg")],
  },
  "Aldi Nord",
  "en",
);

const png = {
  status: 200,
  headers: { "content-type": "image/png", "cache-control": "max-age=3600" },
  body: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]).buffer,
};
let tileCalls: { url: string; headers: Record<string, string> }[];
const kit = (mobile: boolean): RouteKit => ({
  version: "9.9.9",
  mobile,
  fetchTile: (url, headers) => {
    tileCalls.push({ url, headers });
    return Promise.resolve(png);
  },
});

const mount = (
  over: {
    shopping?: string;
    stores?: string;
    catalogs?: Record<string, string>;
    mobile?: boolean;
    noKit?: boolean;
    onFixStore?: (chain: string) => void;
  } = {},
) => {
  const settings = { ...DEFAULTS, shopMinSaving: 0, shopStoreCost: 0, shopKmCost: 0.3 };
  const Page = () =>
    h(ShopPlanPage, {
      shopping: over.shopping ?? LIST,
      stores: over.stores ?? STORES,
      ...(over.catalogs ? { catalogs: over.catalogs } : {}),
      settings,
      // the device remembers the tap on the 2 stores variant (the first selection is the cheapest one, which is the plan with one store here)
      ui: useShopPlanUi({ load: () => 2, save: () => undefined }),
      ...(over.noKit ? {} : { routeKit: kit(over.mobile ?? false) }),
      onStores: () => undefined,
      ...(over.onFixStore ? { onFixStore: over.onFixStore } : {}),
      onBack: () => undefined,
    });
  void act(() => render(h(Page, {}), g.root));
};
const text = () => g.root.textContent ?? "";
const q = (s: string) => g.root.querySelector<HTMLElement>(s);

beforeEach(() => {
  setLanguage("en");
  tileCalls = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const box = this.classList.contains("rz-map");
    return {
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      width: box ? 390 : 0,
      height: box ? 300 : 0,
      x: 0,
      y: 0,
      toJSON() {},
    };
  };
});

describe("the route on the page", () => {
  it("numbers the stores in route order with the stop, its address and the leg, and gives the round trip as an estimate", () => {
    mount();
    const heads = [...g.root.querySelectorAll(".rz-sp-laden .rz-sp-kopf")].map((e) => e.textContent);
    expect(heads).toEqual(["1. Buy at Penny", "2. Buy at Kaufland"]);
    expect(q(".rz-sp-halt")?.textContent).toMatch(
      /^Penny Nord · Weg 1, 50667 Musterstadt · about [\d.,]+ km, about \d+–\d+ min$/,
    );
    expect(q(".rz-sp-route-summe")?.textContent).toMatch(
      /^Round trip about [\d.,]+ km, about \d+–\d+ min \(straight line × 1\.3\)$/,
    );
  });
  it("counts the tour in the total", () => {
    mount();
    expect(q(".rz-sp-gesamt")?.textContent).toMatch(/Items in the plan €1\.80Travel €[\d.]+Plan total/);
  });
  it("has a link button for Google Maps: the destination is the last stop; on a computer the origin is the place, on a phone there is none", () => {
    mount({ mobile: false });
    const a = q("a[data-maps-link]") as HTMLAnchorElement;
    expect(a.href).toContain("https://www.google.com/maps/dir/?api=1");
    expect(decodeURIComponent(a.href)).toContain("origin=50667 Musterstadt");
    expect(decodeURIComponent(a.href)).toContain("destination=Allee 2, 50668 Musterstadt");
    expect(a.target).toBe("_blank");
    expect(a.rel).toContain("noopener");
    expect(text()).toContain("your place (as the start)");
    mount({ mobile: true });
    const phone = q("a[data-maps-link]") as HTMLAnchorElement;
    expect(phone.href).not.toContain("origin=");
    expect(text()).toContain("your place is not sent");
  });
  it("without the kit nothing is known about the device: the link leaves the place out, as on a phone", () => {
    mount({ noKit: true });
    const a = q("a[data-maps-link]") as HTMLAnchorElement;
    expect(a.href).not.toContain("origin=");
    expect(text()).toContain("your place is not sent");
  });
  it("sends nothing to OpenStreetMap before the tap on Show map, and then the tiles with the plugin's User-Agent", async () => {
    mount();
    expect(tileCalls).toHaveLength(0);
    expect(q(".rz-map")).toBeNull();
    await act(() => {
      q("[data-map-show]")!.click();
    });
    await act(() => new Promise<void>((r) => setTimeout(r, 0)));
    expect(q(".rz-map")).not.toBeNull();
    expect(tileCalls.length).toBeGreaterThan(0);
    expect(tileCalls[0].url).toMatch(/^https:\/\/tile\.openstreetmap\.org\//);
    expect(tileCalls[0].headers["User-Agent"]).toContain("9.9.9");
    expect(q(".rz-map-route")).not.toBeNull();
    expect(q(".rz-map-quelle")?.textContent).toBe("© OpenStreetMap");
  });
  it("a pin of the plan's map jumps to its store inside this page, says so, and is no switch", async () => {
    const decoy = document.createElement("div");
    decoy.setAttribute("data-sp-laden", "1");
    document.body.append(decoy);
    const jumped: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      jumped.push(this);
    };
    mount();
    await act(() => {
      q("[data-map-show]")!.click();
    });
    await act(() => new Promise<void>((r) => setTimeout(r, 0)));
    const pin = q("[data-stop]")!;
    expect(pin.getAttribute("aria-label")).toContain("Tap to jump to the store in the list");
    expect(pin.hasAttribute("aria-pressed")).toBe(false);
    await act(() => {
      pin.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(jumped).toHaveLength(1);
    expect(jumped[0]).not.toBe(decoy);
    expect(g.root.contains(jumped[0])).toBe(true);
    decoy.remove();
  });
  it("shows no route block when there is no place", () => {
    mount({ stores: STORES.replace(/---\n[\s\S]*?---\n/, "").replace(/\| auto \|/g, "| yes |") });
    expect(q(".rz-sp-route")).toBeNull();
    expect([...g.root.querySelectorAll(".rz-sp-laden .rz-sp-kopf")].map((e) => e.textContent)).toEqual([
      "Buy at Penny",
      "Buy at Kaufland",
    ]);
  });
});

describe("a store that is not on the route", () => {
  it("is named in the notes and on its section", () => {
    const stores = STORES.replace("## Prices", "| Lidl | Lidl Alt | | | 777 | ja |\n\n## Prices").replace(
      "| Penny | Milch",
      [
        "| Lidl | Kaviar | | 9,99 | 1 | | | 2026-12-01 | manual |",
        "| Lidl | Milch | | 9,00 | 1 l | | | 2026-12-01 | manual |",
        "| Lidl | Mehl | | 9,00 | 1 kg | | | 2026-12-01 | manual |",
        "| Penny | Kaviar | | 30,00 | 1 | | | 2026-12-01 | manual |",
        "| Kaufland | Kaviar | | 30,00 | 1 | | | 2026-12-01 | manual |",
        "| Penny | Milch",
      ].join("\n"),
    );
    // Lidl is the cheap store for the caviar only, Penny and Kaufland for milk and flour: the plan goes to all three (P4 of 07.12.2026).
    mount({ stores });
    expect(text()).toContain("Lidl: no position known, not on the route");
    expect(text()).toContain("Not on the route");
  });

  it("has one action right there that leads to the chain's row on the Stores page, and only for that store (#660)", async () => {
    const stores = STORES.replace("## Prices", "| Lidl | Lidl Alt | | | 777 | ja |\n\n## Prices").replace(
      "| Penny | Milch",
      [
        "| Lidl | Kaviar | | 9,99 | 1 | | | 2026-12-01 | manual |",
        "| Lidl | Milch | | 9,00 | 1 l | | | 2026-12-01 | manual |",
        "| Lidl | Mehl | | 9,00 | 1 kg | | | 2026-12-01 | manual |",
        "| Penny | Kaviar | | 30,00 | 1 | | | 2026-12-01 | manual |",
        "| Kaufland | Kaviar | | 30,00 | 1 | | | 2026-12-01 | manual |",
        "| Penny | Milch",
      ].join("\n"),
    );
    const asked: string[] = [];
    mount({ stores, onFixStore: (c) => asked.push(c) });
    const fixes = g.root.querySelectorAll<HTMLButtonElement>("[data-sp-fix]");
    expect(fixes).toHaveLength(1);
    const fix = fixes[0];
    expect(fix?.textContent).toBe("Fix it in Stores & prices");
    expect(fix?.closest("section")?.querySelector(".rz-sp-kopf")?.textContent).toContain("Lidl");
    await act(() => fix?.click());
    expect(asked).toEqual(["lidl"]);
  });
  it("shows no action for a store that has no chain (a store of the note's own sections)", () => {
    const stores = STORES.replace("## Prices", "## Dorfladen\n- Distance: 3 km\n\n## Prices").replace(
      "| Penny | Milch",
      [
        "| Dorfladen | Kaviar | | 1,00 | 1 | | | 2026-12-01 | manual |",
        "| Penny | Kaviar | | 30,00 | 1 | | | 2026-12-01 | manual |",
        "| Kaufland | Kaviar | | 30,00 | 1 | | | 2026-12-01 | manual |",
        "| Penny | Milch",
      ].join("\n"),
    );
    mount({ stores, onFixStore: () => undefined });
    // The store is there and marked, so the missing button is the rule and not an empty plan.
    const section = [...g.root.querySelectorAll("section.rz-sp-laden")].find((e) =>
      e.textContent?.includes("Dorfladen"),
    );
    expect(g.root.textContent).toContain("Dorfladen");
    expect(section?.textContent ?? "").toContain("Not on the route");
    expect(g.root.querySelector("[data-sp-fix]")).toBeNull();
  });
  it("shows no action while the page has no way to go there, and none for a store on the route", () => {
    mount({});
    expect(g.root.querySelector("[data-sp-fix]")).toBeNull();
    mount({ onFixStore: () => undefined });
    expect(g.root.querySelector("[data-sp-fix]")).toBeNull();
  });
});

describe("reference prices on the page", () => {
  it("lists an item that no chain of the plan prices with its estimate, the chain and its own sum; the total is shown with and without it", () => {
    mount({ catalogs: { "aldi-nord": ALDI_NORD } });
    const ref = q("[data-reference]")!;
    expect(ref.textContent).toContain("1 kg sugar".replace("sugar", "Zucker"));
    expect(ref.textContent).toContain("reference price (Aldi Nord)");
    expect(ref.querySelector(".rz-sp-preis")?.textContent).toBe("≈ €0.99");
    // one total: the estimate is in it and named under it ("of which estimated"), the button of the variant names its own; the section does not sum it a second time
    expect(ref.textContent).not.toContain("Reference prices about");
    // the whole of the rest is the estimate: the breakdown has no "of which" line that only repeats its parent, the button names it
    expect(q(".rz-sp-gesamt .rz-sp-davon")).toBeNull();
    expect(q(".rz-sp-gesamt")?.textContent).toContain("Price unknown €0.99");
    // the variant's sum reads "approx." and no longer says how much of it is estimated (#658)
    expect(q(".rz-sp-variante[aria-pressed=true]")?.textContent).toContain("approx. €");
    expect(q(".rz-sp-variante[aria-pressed=true]")?.textContent).not.toContain("of which estimated");
    expect(ref.textContent).not.toContain("of which estimated");
    // the intro under the section agrees with the big total: the estimate is in it
    expect(ref.textContent).toContain("part of the big total");
    expect(ref.textContent).not.toContain("not in the plan's total");
    // only the item without any price stays under "not in this plan"
    expect(q(".rz-sp-fehlt")?.textContent).toContain("Kaviar");
    expect(q(".rz-sp-fehlt")?.textContent).not.toContain("Zucker");
  });
  it("keeps the line with the estimate under the total where there is no variant to compare (Only these stores)", () => {
    mount({ catalogs: { "aldi-nord": ALDI_NORD } });
    const only = [...g.root.querySelectorAll<HTMLElement>("button")].find((b) =>
      /Only these stores/.test(b.textContent ?? ""),
    );
    expect(only).toBeDefined();
    void act(() => only!.click());
    expect(q(".rz-sp-varianten")).toBeNull();
    expect(q(".rz-sp-gesamt")?.textContent).toContain("Price unknown €0.99");
  });
  it("marks a reference price made of a substitute product as an estimate", () => {
    const aldi = formatCatalog(
      {
        header: { chain: "aldi-nord", format: "chain", fetched: "2026-12-01T10:00", sources: [], misses: [] },
        offers: [],
        regular: [reg("Haushaltszucker", 0.99, "1 kg"), { ...reg("Zwiebeln Rot", 1.49, "500 g"), id: "zr" }],
      },
      "Aldi Nord",
      "en",
    );
    mount({ catalogs: { "aldi-nord": aldi }, shopping: `${LIST}- [ ] 2 Zwiebel\n` });
    expect(q("[data-reference]")?.textContent).toContain("Substitute: Zwiebeln Rot, estimated");
  });
  it("shows no reference section without a chain note", () => {
    mount();
    expect(q("[data-reference]")).toBeNull();
    expect(q(".rz-sp-fehlt")?.textContent).toContain("Zucker");
  });
});

describe("reference prices alone", () => {
  it("shows the reference prices and says what is needed when there are no stores", () => {
    mount({ stores: "# Stores\n", catalogs: { "aldi-nord": ALDI_NORD } });
    expect(text()).toContain("The shopping plan still needs your place or a store.");
    expect(text()).toContain("reference");
    expect(text()).toContain("Haushaltszucker");
  });
});

describe("the minimum input", () => {
  it("says what is needed without stores and without a place: a few stores, or the place and a search", () => {
    mount({ stores: "# Stores\n" });
    expect(text()).toContain("The shopping plan still needs your place or a store.");
    expect(text()).toContain("Enter a postcode or town");
  });
  it("says so when the place is set and there are no stores", () => {
    mount({ stores: "---\nplace: 50667 Musterstadt\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n# Stores\n" });
    expect(text()).toContain("Your place is set, but there are no stores yet");
  });
});

describe("German", () => {
  it("has the texts of the route and the reference prices", () => {
    setLanguage("de");
    mount({ catalogs: { "aldi-nord": ALDI_NORD } });
    expect(text()).toContain("Route in Google Maps");
    expect(text()).toContain("(Luftlinie × 1,3)");
    expect(text()).toContain("1. Kaufen bei Penny");
    expect(text()).toContain("Richtpreis (Aldi Nord)");
    expect(text()).toContain("Läden: ca. ");
    expect(text()).not.toContain("davon geschätzt");
    expect(text()).toContain("Karte zeigen");
  });
});
