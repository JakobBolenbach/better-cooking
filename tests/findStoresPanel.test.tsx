// @vitest-environment jsdom
// "Find stores" on the page "Stores & prices" (#238): what is asked and when, the results, adding a market to the note.
import { afterEach, describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { useState } from "preact/hooks";
import { StoresPage } from "../src/ui/storesPage";
import { useStoresUi } from "../src/ui/storesUi";
import { editStoresNote, type StoresEdit } from "../src/storesEdit";
import { failedOf, foundOf, type FindQuery } from "../src/findStores";
import type { FindStoresApi } from "../src/findStoresService";
import { IDLE, type PricesApi } from "../src/fetchProgress";
import type { ChainSource, Market } from "../src/chains/types";
import { FetchFailure } from "../src/chains/types";
import { setLanguage } from "../src/i18n";
import { useGuide } from "./setupHarness";

const g = useGuide();
const asked: { query: FindQuery; chains: string[] }[] = [];
const market = (id: string, region?: string): Market => ({
  chain: "penny",
  id,
  label: `Penny, Weg ${id}, 50667 Köln`,
  zip: "50667",
  town: "Köln",
  ...(region ? { region, nextRegion: "12A-04-45" } : {}),
});
const finder: FindStoresApi = {
  cancel: () => undefined,
  search: (query, chains: readonly ChainSource[]) => {
    asked.push({ query, chains: chains.map((c) => c.id) });
    return Promise.resolve(
      chains.map((c) =>
        c.id === "penny"
          ? foundOf(c, { markets: [market("1001", "12A-03-45")] })
          : failedOf(c, new FetchFailure("blocked", "no")),
      ),
    );
  },
};

let fetching = false;
const prices: PricesApi = {
  state: () => ({ ...IDLE, running: fetching }),
  subscribe: () => () => undefined,
  run: () => Promise.resolve(),
  cancel: () => undefined,
  confirmed: () => true,
  confirm: () => undefined,
  chainsInUse: () => [],
  autoOn: () => false,
  autoStored: () => undefined,
  setAuto: () => undefined,
  auto: () => Promise.resolve(),
};

let text = "";
function Page() {
  const [t, setT] = useState(text);
  const ui = useStoresUi();
  text = t;
  return h(StoresPage, {
    text: t,
    ui,
    finder,
    ...(fetching ? { prices } : {}),
    onEdit: (e: StoresEdit) => {
      const r = editStoresNote(t, e, "en");
      if (r.reason === "written") {
        setT(r.text);
        text = r.text;
      }
      return Promise.resolve(r.reason);
    },
    onOpenNote: () => undefined,
    onBack: () => undefined,
  });
}
const mount = (t: string) => {
  text = t;
  return act(() => render(h(Page, {}), g.root));
};
const input = (v: string) =>
  act(() => {
    const el = g.root.querySelector<HTMLInputElement>("#rz-fi-ort")!;
    el.value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const submit = () =>
  act(async () => {
    g.root.querySelector("form.rz-fi-suche")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
  });
const add = (label: string) =>
  act(async () => {
    g.root.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click();
    await new Promise((r) => setTimeout(r, 0));
  });
const tick = (name: string) =>
  act(() => {
    [...g.root.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
      .find((i) => i.parentElement?.textContent?.trim() === name)!
      .click();
  });

afterEach(() => {
  fetching = false;
  asked.length = 0;
  setLanguage("en");
});

describe("Find stores", () => {
  it("is the main button, the manual store is the secondary one", async () => {
    await mount("# Stores\n");
    expect(g.root.querySelector('[data-add="find"]')?.textContent).toContain("Find stores");
    expect(g.root.querySelector('[data-add="store"]')?.textContent).toContain("Other store (prices by hand)");
  });
  it("asks nothing until Search, then only the ticked chains with the typed line", async () => {
    await mount("# Stores\n");
    await g.click("Find stores");
    expect(asked).toEqual([]);
    await tick("Kaufland");
    await tick("Globus");
    await tick("Fristo");
    await tick("Lidl");
    await input("50667 Köln");
    await submit();
    expect(asked).toEqual([{ query: { zip: "50667", town: "Köln" }, chains: ["penny"] }]);
  });
  it("asks for a postcode or town instead of searching an empty line", async () => {
    await mount("# Stores\n");
    await g.click("Find stores");
    await submit();
    expect(asked).toEqual([]);
    expect(g.root.textContent).toContain("Enter a postcode or a town.");
  });
  it("adds a market with its lines, marks it added and offers the fetch", async () => {
    await mount("# Stores\n");
    await g.click("Find stores");
    await input("50667");
    await submit();
    expect(g.root.textContent).toContain("Not available: the site refuses the request.");
    await add("Add Penny, Weg 1001, 50667 Köln");
    expect(text).toContain(
      "## Penny Köln\n- Chain: penny\n- Market: 1001 · Penny, Weg 1001, 50667 Köln\n- Region: 12A-03-45\n- Next region: 12A-04-45\n- Prices: [[Prices/Penny Köln]]",
    );
    expect(g.root.textContent).toContain("✓ added");
    expect(g.root.textContent).toContain("Penny Köln added.");
  });
  it("Aldi Nord alone is added without any request", async () => {
    await mount("# Stores\n");
    await g.click("Find stores");
    for (const n of ["Penny", "Kaufland", "Globus", "Fristo", "Lidl"]) await tick(n);
    await submit();
    expect(asked).toEqual([]);
    await add("Add Aldi Nord");
    expect(text).toContain("## Aldi Nord\n- Chain: aldi-nord\n- Prices: [[Prices/Aldi Nord]]");
  });
  it("adds Aldi Süd without any request and without a market", async () => {
    await mount("# Stores\n");
    await g.click("Find stores");
    for (const n of ["Penny", "Kaufland", "Globus", "Fristo", "Lidl"]) await tick(n);
    await submit();
    expect(asked).toEqual([]);
    expect(g.root.textContent).toContain("No store needed.");
    await add("Add Aldi Süd");
    expect(text).toContain("## Aldi Süd\n- Chain: aldi-sued\n- Prices: [[Prices/Aldi Süd]]");
  });
  it("offers Aldi Süd and hides Aldi Nord with a reason for a postcode without Aldi Nord stores (München)", async () => {
    await mount("# Stores\n");
    await g.click("Find stores");
    for (const n of ["Penny", "Kaufland", "Globus", "Fristo", "Lidl"]) await tick(n);
    await input("80331 München");
    await submit();
    const section = (name: string) => g.root.querySelector(`section[aria-label="${name}"]`)?.textContent ?? "";
    expect(section("Aldi Süd")).toContain("No store needed.");
    // The hidden chain says why and keeps its own Add button (the way out of a wrong guess).
    expect(section("Aldi Nord")).toContain("Aldi Nord probably has no stores here, Aldi Süd serves this area.");
    expect(section("Aldi Nord")).not.toContain("No store needed.");
    await add("Add Aldi Nord");
    expect(text).toContain("## Aldi Nord\n- Chain: aldi-nord");
  });
  it("offers both Aldi chains inside the region of Aldi Nord: Aldi Süd is never hidden", async () => {
    await mount("# Stores\n");
    await g.click("Find stores");
    for (const n of ["Penny", "Kaufland", "Globus", "Fristo", "Lidl"]) await tick(n);
    await input("34117");
    await submit();
    for (const n of ["Aldi Nord", "Aldi Süd"]) {
      expect(g.root.querySelector(`section[aria-label="${n}"]`)?.textContent, n).toContain("No store needed.");
    }
  });
  it("offers both Aldi chains where the postcode is not sure (Fulda)", async () => {
    await mount("# Stores\n");
    await g.click("Find stores");
    for (const n of ["Penny", "Kaufland", "Globus", "Fristo", "Lidl"]) await tick(n);
    await input("36037 Fulda");
    await submit();
    expect(g.root.querySelector('[aria-label="Add Aldi Süd"]')).not.toBeNull();
    expect(g.root.querySelector('[aria-label="Add Aldi Nord"]')).not.toBeNull();
  });
  it("offers both Aldi chains for a town without a postcode", async () => {
    await mount("# Stores\n");
    await g.click("Find stores");
    for (const n of ["Penny", "Kaufland", "Globus", "Fristo", "Lidl"]) await tick(n);
    await input("München");
    await submit();
    expect(g.root.querySelector('[aria-label="Add Aldi Süd"]')).not.toBeNull();
    expect(g.root.querySelector('[aria-label="Add Aldi Nord"]')).not.toBeNull();
  });
  it("cannot search while prices are being fetched (one request at a time)", async () => {
    fetching = true;
    await mount("# Stores\n");
    await g.click("Find stores");
    expect(g.root.querySelector<HTMLButtonElement>('form.rz-fi-suche button[type="submit"]')?.disabled).toBe(true);
    expect(g.root.textContent).toContain("Prices are being fetched. You can search when that is done.");
  });
});
