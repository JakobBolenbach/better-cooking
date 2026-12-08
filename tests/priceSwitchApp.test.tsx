// @vitest-environment jsdom
// The experimental price comparison in the whole view (ADR 0020): switching it off while a page or a form of it is open, the way into the purchase
// history, and that the view does not jump back to a price page when it is switched on again.
import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));

import { act } from "preact/test-utils";
import { host, useGuide } from "./setupHarness";
import { fakeStore } from "./settingsStoreFake";

const g = useGuide();
const title = () => g.root.querySelector("h1")?.textContent;
const labels = () => [...g.root.querySelectorAll("button")].map((b) => b.textContent?.trim());
const storesPage = (on: boolean, extra: object = {}) =>
  g.mount({
    priceComparison: on,
    start: { page: "stores" },
    stores: "",
    onStoresEdit: () => Promise.resolve("written"),
    onOpenStoresNote: () => undefined,
    ...extra,
  } as never);

describe("switching the price comparison off", () => {
  it("shows the shopping list instead of the open price page, and does not jump back when it is switched on again", async () => {
    await storesPage(true);
    expect(title()).toBe("Stores & prices");
    await storesPage(false);
    expect(title()).toBe("Shopping list");
    await storesPage(true);
    expect(title()).toBe("Shopping list");
  });

  it("closes an open, changed form of Stores & prices, so that no page change stays blocked", async () => {
    await storesPage(true);
    await g.click("Price by hand");
    const input = g.root.querySelector<HTMLInputElement>(".rz-la input[type=text]")!;
    await act(() => {
      input.value = "Corner shop";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await storesPage(false);
    expect(title()).toBe("Shopping list");
    await act(
      () =>
        void [...g.root.querySelectorAll<HTMLElement>("a, button")]
          .find((b) => b.textContent?.includes("Meal plan"))!
          .click(),
    );
    expect(title()).not.toBe("Shopping list");
  });
});

describe("the way into the purchase history from the settings", () => {
  const settings = (on: boolean) =>
    g.mount({
      setup: host({ due: false, way: "ai" }),
      settings: fakeStore({ shopExperimental: on }),
      priceComparison: on,
      start: { page: "settings" },
      settingsStart: "shopping",
      receipts: {},
      receiptHistory: {},
    } as never);
  it("is there with the price comparison off", async () => {
    await settings(false);
    expect(labels()).toContain("Purchase history");
  });
  it("is not there with it on: the button on Stores & prices stays the way in", async () => {
    await settings(true);
    expect(labels()).not.toContain("Purchase history");
    expect(labels()).toContain("Import a receipt");
  });
});
