// @vitest-environment jsdom
// The pages follow the shared request gate (#300): a store search that is on (also one started on a panel that is gone) disables "Fetch prices"
// on both bars and the search buttons with a hint, and a panel mounted again while it runs does not start a search that would only say "cancelled".
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { IDLE, type PricesApi } from "../src/fetchProgress";
import { setLanguage } from "../src/i18n";
import type { NearApi } from "../src/nearApi";
import { RequestGate } from "../src/requestGate";
import { FetchPricesBar } from "../src/ui/fetchPricesBar";
import type { StoresResult } from "../src/ui/storesUi";
import { NearSection } from "../src/ui/nearSection";
import { useGuide } from "./setupHarness";

const g = useGuide();
afterEach(() => setLanguage("en"));

const STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n";

const prices = (gate: RequestGate): { api: PricesApi; run: ReturnType<typeof vi.fn> } => {
  const run = vi.fn(async (_request?: unknown): Promise<void> => undefined);
  const api: PricesApi = {
    requests: gate,
    state: () => IDLE,
    subscribe: () => () => undefined,
    run,
    cancel: () => undefined,
    confirmed: () => true,
    confirm: () => undefined,
    autoOn: () => false,
    autoStored: () => undefined,
    setAuto: () => undefined,
    auto: async () => undefined,
    chainsInUse: () => [{ name: "Aldi Nord", hosts: ["www.aldi-nord.de"] }],
  };
  return { api, run };
};
const near = (gate: RequestGate): { api: NearApi; findEdeka: ReturnType<typeof vi.fn> } => {
  const findEdeka = vi.fn(async () => ({ chain: { id: "edeka" }, status: "cancelled", markets: [] }));
  const api = {
    requests: gate,
    findEdeka,
    findRewe: findEdeka,
    reweOffered: () => true,
    confirmed: () => true,
    cancel: () => undefined,
    tiles: { version: "1", fetch: () => Promise.reject(new Error("no tiles")) },
  } as unknown as NearApi;
  return { api, findEdeka };
};
const click = (el: Element | null | undefined): void =>
  void act(() => {
    (el as HTMLElement).click();
  });
const bar = (a: PricesApi) => h(FetchPricesBar, { api: a, stores: STORES, catalogs: {}, hint: true });
const button = (label: string) => [...g.root.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);

describe("the pages follow the request gate", () => {
  it("'Fetch prices' waits while a store search holds the gate, says why, and works again after it", () => {
    setLanguage("de");
    const gate = new RequestGate();
    const p = prices(gate);
    void act(() => render(bar(p.api), g.root));
    expect((button("Preise holen") as HTMLButtonElement).disabled).toBe(false);
    expect(g.root.querySelector("[data-fetch-search-on]")).toBeNull();

    let release: (() => void) | undefined;
    void act(() => void (release = gate.acquire("search")));
    expect((button("Preise holen") as HTMLButtonElement).disabled).toBe(true);
    expect(g.root.querySelector("[data-fetch-search-on]")?.textContent).toContain("Läden werden gesucht");
    click(button("Preise holen"));
    expect(p.run).not.toHaveBeenCalled();

    void act(() => release?.());
    expect(g.root.querySelector("[data-fetch-search-on]")).toBeNull();
    click(button("Preise holen"));
    expect(p.run).toHaveBeenCalledTimes(1);
  });

  it("a search of a panel that is gone still holds the gate: the panel mounted again does not search and says why", () => {
    setLanguage("de");
    const gate = new RequestGate();
    const n = near(gate);
    const mount = () =>
      void act(() =>
        render(
          h(NearSection, {
            api: n.api,
            text: "",
            onEdit: async (): Promise<StoresResult> => "written",
            focus: false,
            onFocused: () => undefined,
            announce: () => undefined,
          }),
          g.root,
        ),
      );
    mount();
    void act(() => render(null, g.root));
    let release: (() => void) | undefined;
    void act(() => void (release = gate.acquire("search")));
    mount();
    expect(g.root.querySelector("[data-near-search-on]")?.textContent).toContain("Läden werden gesucht");
    for (const sel of ["[data-near-search]", "[data-edeka-search]", "[data-rewe-search]"])
      expect(g.root.querySelector(sel)?.getAttribute("aria-disabled")).toBe("true");
    const field = g.root.querySelector<HTMLInputElement>("#rz-edeka-suche");
    void act(() => {
      if (field) field.value = "50667";
      field?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    click(g.root.querySelector("[data-edeka-search]"));
    expect(n.findEdeka).not.toHaveBeenCalled();

    void act(() => release?.());
    expect(g.root.querySelector("[data-near-search-on]")).toBeNull();
    expect(g.root.querySelector("[data-edeka-search]")?.getAttribute("aria-disabled")).not.toBe("true");
  });

  it("with only Lidl due the off button says why while a search holds the gate", () => {
    setLanguage("de");
    const gate = new RequestGate();
    const p = prices(gate);
    p.api.chainsInUse = () => [{ name: "Lidl", hosts: ["www.lidl.de"] }];
    const lidl =
      "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Lidl | Lidl | x | 53.55000, 10.00000 | DE12345 | yes |\n";
    void act(() => render(h(FetchPricesBar, { api: p.api, stores: lidl, catalogs: {}, hint: true }), g.root));
    expect(g.root.querySelector("[data-fetch-search-on]")).toBeNull();
    void act(() => void gate.acquire("search"));
    expect(g.root.querySelector("button[disabled]")).not.toBeNull();
    expect(g.root.querySelector("[data-fetch-search-on]")?.textContent).toContain("Läden werden gesucht");
  });

  it("a fetch that holds the gate without a running state (the pre-phase) switches the market buttons off and says why", () => {
    setLanguage("de");
    const gate = new RequestGate();
    const n = near(gate);
    void act(() =>
      render(
        h(NearSection, {
          api: n.api,
          text: "",
          onEdit: async (): Promise<StoresResult> => "written",
          focus: false,
          onFocused: () => undefined,
          announce: () => undefined,
        }),
        g.root,
      ),
    );
    let release: (() => void) | undefined;
    void act(() => void (release = gate.acquire("fetch")));
    expect(g.root.textContent).toContain("Preise werden gerade geholt");
    for (const sel of ["[data-near-search]", "[data-edeka-search]", "[data-rewe-search]"])
      expect(g.root.querySelector(sel)?.getAttribute("aria-disabled")).toBe("true");
    void act(() => release?.());
    expect(g.root.textContent).not.toContain("Preise werden gerade geholt");
  });
});
