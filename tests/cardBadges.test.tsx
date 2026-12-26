// @vitest-environment jsdom
// The badges of a recipe card (#702): one shared row, and "Tried and tested" is a green check without visible text.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { Card } from "../src/ui/overview";
import { setLanguage } from "../src/i18n";
import type { RecipeView } from "../src/types";

const recipe = (o: object): RecipeView =>
  ({ path: "R/Brot.md", title: "Brot", status: "bewaehrt", importState: "teilweise", imageSrcs: [], ...o }) as never;

let root: HTMLElement;
beforeEach(() => {
  root = document.createElement("div");
  document.body.append(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  setLanguage("en");
});
const show = (r: RecipeView) => act(() => void render(<Card r={r} onClick={() => undefined} />, root));
/** The text a sighted user reads: without the parts for screen readers only. */
const visible = (el: Element): string => {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll(".rz-sr").forEach((n) => n.remove());
  return copy.textContent ?? "";
};

describe.each([
  ["de", "Bewährt", "Import teilweise"],
  ["en", "Tried and tested", "Import partial"],
] as const)("card badges in %s", (lang, tried, partial) => {
  beforeEach(() => setLanguage(lang));

  it("puts both badges into one row", async () => {
    await show(recipe({}));
    const row = root.querySelector(".rz-karte-marken")!;
    expect([...row.children].map((c) => c.classList.contains("rz-marke"))).toEqual([true, true]);
    expect(row.querySelector(".rz-marke-import")?.textContent).toBe(partial);
  });

  it("shows tried and tested as a check, the word only for screen readers and as tooltip", async () => {
    await show(recipe({}));
    const badge = root.querySelector<HTMLElement>(".rz-marke-bewaehrt")!;
    expect(badge.querySelector("svg")).not.toBeNull();
    expect(visible(badge)).toBe("");
    expect(badge.querySelector(".rz-sr")?.textContent).toBe(tried);
    expect(badge.title).toBe(tried);
  });
});

describe("the other status badge", () => {
  it("keeps the text of a discarded recipe", async () => {
    setLanguage("de");
    await show(recipe({ status: "verworfen", importState: "fertig" }));
    expect(visible(root.querySelector(".rz-marke-verworfen")!)).toBe("Verworfen");
  });
});
