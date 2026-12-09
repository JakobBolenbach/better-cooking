// @vitest-environment jsdom
// The title row of a sub-page (#508): Back with the name of its target, one place for the title.
import { describe, expect, it, vi } from "vitest";
import { h, render, type ComponentChild } from "preact";
import { act } from "preact/test-utils";
import { PageTitle } from "../src/ui/pageTitle";
import { backTarget, enterPage, pageLabelKey, type Origins } from "../src/ui/pages";
import { setLanguage, tr } from "../src/i18n";

const mount = (el: ComponentChild) => {
  const root = document.createElement("div");
  void act(() => render(el, root));
  return root;
};

describe("PageTitle", () => {
  it("shows the name of the target next to the arrow and keeps it in the accessible name", () => {
    setLanguage("en");
    const onBack = vi.fn();
    const root = mount(h(PageTitle, { title: "Stores & prices", onBack, backLabel: "Shopping list" }));
    const back = root.querySelector<HTMLButtonElement>("button.rz-zurueck-seite")!;
    expect(back.textContent).toBe("Shopping list");
    expect(back.getAttribute("aria-label")).toBe("Back to Shopping list");
    expect(back.classList.contains("rz-nur-schmal")).toBe(false);
    void act(() => back.click());
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("without a label has the icon button, narrow only unless backAlways", () => {
    setLanguage("en");
    const a = mount(h(PageTitle, { title: "T", onBack: () => {} }));
    expect(a.querySelector("button")!.className).toContain("rz-nur-schmal");
    expect(a.querySelector("button")!.getAttribute("aria-label")).toBe("Back");
    const b = mount(h(PageTitle, { title: "T", onBack: () => {}, backAlways: true }));
    expect(b.querySelector("button")!.className).not.toContain("rz-nur-schmal");
  });

  it("always builds the shared title row", () => {
    const root = mount(h(PageTitle, { title: "T", onBack: () => {} }));
    expect(root.querySelector(".rz-ue-titelzeile.rz-seite-titelzeile h1")?.textContent).toBe("T");
  });
});

describe("pageLabelKey", () => {
  it("names every page Back can lead to and none for the first-start guide", () => {
    setLanguage("en");
    expect(tr(pageLabelKey("shopping")!)).toBe("Shopping list");
    expect(tr(pageLabelKey("overview")!)).toBe("Recipes");
    expect(tr(pageLabelKey("stores")!)).toBe("Stores & prices");
    expect(pageLabelKey("change")).toBe(pageLabelKey("settings"));
    expect(pageLabelKey("setup")).toBeUndefined();
  });
});

describe("where Back leads", () => {
  it("is the page the tracked page was opened from, whichever way it was opened", () => {
    // The sidebar (not a button on a page) opens Cards from the meal plan.
    let o: Origins = enterPage({}, "plan", "cards");
    expect(backTarget(o, "cards", true)).toBe("plan");
    // A command opens Receipts from the overview, after Receipts had been opened from the settings earlier: not stale.
    o = enterPage(o, "settings", "receipts");
    o = enterPage(o, "overview", "receipts");
    expect(backTarget(o, "receipts", true)).toBe("overview");
    // The settings tab button opens Purchase history from Stores & prices.
    o = enterPage(o, "stores", "receiptHistory");
    expect(backTarget(o, "receiptHistory", true)).toBe("stores");
  });

  it("does not loop between two pages: Add a receipt from the history, then Purchase history, then Back", () => {
    let o: Origins = enterPage({}, "shopping", "receiptHistory");
    o = enterPage(o, "receiptHistory", "receipts");
    expect(backTarget(o, "receipts", true)).toBe("receiptHistory");
    // The saved step leads to the history again; its origin stays the shopping list, so Back does not return to Receipts.
    o = enterPage(o, "receipts", "receiptHistory");
    expect(backTarget(o, "receiptHistory", true)).toBe("shopping");
  });

  it("falls back to the shopping list when unknown, or when the target is off with the price comparison", () => {
    expect(backTarget({}, "stores", true)).toBe("shopping");
    const o = enterPage({}, "shopPlan", "receipts");
    expect(backTarget(o, "receipts", true)).toBe("shopPlan");
    expect(backTarget(o, "receipts", false)).toBe("shopping");
  });

  it("keeps the origin when the page is shown again and records the settings page by its canonical name", () => {
    const o = enterPage({}, "settings", "cards");
    expect(enterPage(o, "cards", "cards")).toBe(o);
    expect(backTarget(enterPage({}, "change", "stores"), "stores", true)).toBe("settings");
    expect(enterPage({}, "overview", "shopping")).toEqual({});
  });
});
