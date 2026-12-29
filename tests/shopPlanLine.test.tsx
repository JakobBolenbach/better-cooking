// @vitest-environment jsdom
// The plan line of the list (#732): it says what its sum holds beyond the store sums, and it wraps only between its parts. Self-written data.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { setLanguage } from "../src/i18n";
import { planSummary, type PlanSummary } from "../src/shoppingByStore";
import type { PlanView } from "../src/shopPlanView";
import { PlanLine } from "../src/ui/shoppingByStore";

afterEach(() => setLanguage("en"));

const view = (over: Partial<PlanView>) =>
  ({
    stores: [],
    standIns: {},
    shown: 14.04,
    estimated: 0,
    elsewhere: 0,
    travelCost: 0,
    storeCost: 0,
    travelCounted: true,
    ...over,
  }) as PlanView;

const line = (summary: PlanSummary) => {
  const root = document.createElement("div");
  void act(() => render(h(PlanLine, { summary, onOpen: () => undefined }), root));
  return root;
};
const summary = (over: Partial<PlanView>): PlanSummary => ({
  ...planSummary(view(over), 0),
  stores: ["Penny"],
  priced: 9,
  open: 13,
});
const text = (s: PlanSummary) => line(s).textContent?.replace(/\u00a0/g, " ");

describe("the plan line", () => {
  it("says that the sum holds the travel, the extra stores or both", () => {
    setLanguage("de");
    expect(text(summary({ travelCost: 5.2 }))).toBe("Plan: Penny · 14,04 € · 9 von 13 mit Preis · inkl. 5,20 € Fahrt");
    expect(text(summary({ storeCost: 2 }))).toContain("inkl. 2,00 € für weitere Läden");
    expect(text(summary({ travelCost: 5.2, storeCost: 2 }))).toContain("inkl. 7,20 € Fahrt und weitere Läden");
  });

  it("names nothing where the sum holds items only, or the travel is not counted", () => {
    setLanguage("en");
    expect(text(summary({}))).toBe("Plan: Penny · €14.04 · 9 of 13 with a price");
    expect(text(summary({ travelCost: 5.2, travelCounted: false }))).not.toContain("incl.");
  });

  it("does not split a store name that holds the separator", () => {
    setLanguage("de");
    const s = { ...summary({}), stores: ["Markt · Nord"] };
    const parts = [...line(s).querySelectorAll(".rz-ek-planzeile-teil")];
    expect(parts).toHaveLength(2);
    expect(text(s)).toContain("Plan: Markt · Nord · 14,04 €");
  });

  it("says that a plan has no store instead of naming none", () => {
    setLanguage("de");
    const s = { ...summary({}), stores: [] };
    expect(text(s)).toBe("Plan: ohne Laden · 14,04 € · 9 von 13 mit Preis");
  });

  it("keeps each part on one line, so it wraps between the parts only", () => {
    setLanguage("de");
    const parts = [...line(summary({ travelCost: 5.2 })).querySelectorAll(".rz-ek-planzeile-teil")];
    expect(parts.map((p) => p.textContent?.replace(/\u00a0/g, " "))).toEqual([
      "14,04 € ·",
      "9 von 13 mit Preis ·",
      "inkl. 5,20 € Fahrt",
    ]);
  });
});

it("has the style that moves a part to the next line as a whole and wraps it only when it is wider than the line", () => {
  expect(readFileSync("src/plugin.css", "utf8")).toMatch(
    /\.rz-root \.rz-ek-planzeile-teil \{\s*display: inline-block;\s*max-width: 100%;\s*\}/,
  );
});
