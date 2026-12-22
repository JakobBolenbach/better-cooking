// @vitest-environment jsdom
// The quiet line "Not every combination of stores was checked" (ADR 0012 D7, amended 21.12.2026): among the folded notes of the plan, only when the search was cut short.
import { describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { Notes } from "../src/ui/shopPlanParts";
import type { PlanView } from "../src/shopPlanView";
import { setLanguage } from "../src/i18n";
import { useGuide } from "./setupHarness";

const g = useGuide();
const view = (cut: boolean) =>
  ({
    hints: [],
    offRoute: [],
    offRouteHand: [],
    search: { cut, counts: 3, maxStores: 9, minSaving: 0, candidates: 9 },
  }) as unknown as PlanView;
const draw = (cut: boolean) => void act(() => render(h(Notes, { view: view(cut), mode: "atMost" }), g.root));

describe("the note that the search was cut short", () => {
  it("is there when the budget cut the search, in both languages", () => {
    setLanguage("en");
    draw(true);
    expect(g.root.textContent).toContain("Not every combination of stores was checked.");
    setLanguage("de");
    draw(true);
    expect(g.root.textContent).toContain("Nicht alle Kombinationen von Läden geprüft.");
  });
  it("is not there otherwise", () => {
    setLanguage("en");
    draw(false);
    expect(g.root.textContent).not.toContain("combination");
  });
});
