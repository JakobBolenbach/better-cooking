// @vitest-environment jsdom
// The head of the plan page with a store chosen by hand (#690), rendered the way the page composes it: the sentence and the reason line through `Recommendation` and `ChoiceNote`, the owner's case
// (an item chosen at a store without prices, other stores with prices), several choices, the fold of the choices that do not take effect, and the focus after a write.
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { setLanguage } from "../src/i18n";
import type { PlanView } from "../src/shopPlanView";
import { ChoiceNote, choiceUndo } from "../src/ui/shopPlanChoice";
import { useMovedFocus } from "../src/ui/buyAt";
import { Recommendation } from "../src/ui/shopPlanTotal";
import { OWNER, PRICES, page, row, type Page } from "./choiceFixture";
import type { StoresEdit } from "../src/storesEdit";

afterEach(() => setLanguage("en"));

Object.assign(globalThis, { activeDocument: document });
const box = document.createElement("div");
document.body.append(box);
afterEach(() => void act(() => render(null, box)));

/** The head as the page builds it: the recommendation with the choice note in `extra`. */
function Head(p: { page: Page; onEdit?: (e: StoresEdit) => Promise<unknown>; view?: PlanView }) {
  const view = p.view ?? p.page.view;
  const remember = useMovedFocus(view, false);
  return (
    <div class="rz-app">
      <Recommendation
        view={view}
        mode="atMost"
        totals={p.page.totals}
        loud={false}
        extra={<ChoiceNote choice={view.choice} undo={choiceUndo(p.onEdit, remember)} />}
      />
    </div>
  );
}
const mount = (node: preact.VNode): void => void act(() => render(node, box));
const text = (sel: string): string => box.querySelector(sel)?.textContent ?? "";

describe("the owner's case: an item chosen at a store without prices, other stores with prices", () => {
  it("says in the head that the plan's store has no prices and why the store is in it, and does not claim that one store suffices", () => {
    const o = OWNER();
    expect(o.totals.priced).toBe(0);
    mount(<Head page={o} onEdit={async () => true} />);
    expect(text(".rz-sp-satz")).toBe("No prices at Far, the plan estimates there.");
    expect(text(".rz-sp-satz")).not.toMatch(/enough|save/);
    const why = text(".rz-sp-grund");
    expect(why).toContain("Far is in the plan because you want to buy Knoblauch there.");
    expect(why).toMatch(/km and \d+–\d+ min longer/);
    expect(box.querySelector(".rz-sp-grund button")?.textContent).toBe("Knoblauch back to Automatic");
    expect(box.querySelectorAll(".rz-sp-grund button")).toHaveLength(1);
  });
  it("is the same in German", () => {
    setLanguage("de");
    mount(<Head page={OWNER()} onEdit={async () => true} />);
    expect(text(".rz-sp-satz")).toBe("Bei Far keine Preise, der Plan schätzt dort.");
    expect(text(".rz-sp-grund")).toContain("Far ist dabei, weil du Knoblauch dort kaufen willst.");
    expect(box.querySelector(".rz-sp-grund button")?.textContent).toBe("Knoblauch zurück auf Automatisch");
  });
  it("takes the choice back in one write and moves the focus to the sentence once the plan is drawn again", async () => {
    const o = OWNER();
    const onEdit = vi.fn(async () => true);
    mount(<Head page={o} onEdit={onEdit} />);
    await act(() => box.querySelector<HTMLButtonElement>(".rz-sp-grund button")?.click());
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith({
      kind: "pin",
      edit: { kind: "removeMany", pins: [{ item: "Knoblauch", store: "Far" }] },
    });
    mount(<Head page={o} onEdit={onEdit} view={{ ...o.view }} />);
    expect(document.activeElement).toBe(box.querySelector(".rz-sp-satz"));
  });
  it("shows no buttons where the page cannot write", () => {
    mount(<Head page={OWNER()} />);
    expect(box.querySelector(".rz-sp-grund button")).toBeNull();
  });
});

describe("several store choices", () => {
  it("gives each store its line and button, names the items, and says the extra once for all", () => {
    const p = page(
      [row("Near", "Milch", 1), row("Near", "Brot", 1), row("Near", "Knoblauch", 1), row("Far", "Zimt", 1)],
      [
        ["Knoblauch", "Far"],
        ["Zimt", "Far"],
      ],
      {
        list: "# L\n\n- [ ] Milch\n- [ ] Brot\n- [ ] Knoblauch\n- [ ] Zimt\n",
        settings: { perKm: 0.3, perStoreCost: 100 },
      },
    );
    mount(<Head page={p} onEdit={async () => true} />);
    expect(text(".rz-sp-grund")).toContain("Far is in the plan because you want to buy Knoblauch and Zimt there.");
    expect(box.querySelector(".rz-sp-grund button")?.textContent).toBe("Knoblauch and Zimt back to Automatic");
  });
});

describe("the store choices that do not take effect", () => {
  const p = page(PRICES, [
    ["Knoblauch", "Nowhere"],
    ["Brot", "Nowhere"],
  ]);
  it("are one quiet fold with their number, by store with the cause, not a permanent block", () => {
    mount(<Head page={p} onEdit={async () => true} />);
    const fold = box.querySelector("details.rz-sp-grund-tot") as HTMLDetailsElement;
    expect(fold.open).toBe(false);
    expect(fold.querySelector("summary")?.textContent).toBe("2 store choices have no effect");
    expect(fold.querySelectorAll("li")).toHaveLength(1);
    expect(fold.textContent).toContain("Nowhere: Brot and Knoblauch, no store and no chain of that name");
    expect(box.querySelector(".rz-sp-grund:not(.rz-sp-grund-tot)")).toBeNull();
  });
  it("have one button per store with the way back, which takes all its choices back in one write", async () => {
    const onEdit = vi.fn(async () => true);
    mount(<Head page={p} onEdit={onEdit} />);
    const buttons = box.querySelectorAll<HTMLButtonElement>(".rz-sp-grund-tot button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toBe("Brot and Knoblauch back to Automatic");
    await act(() => buttons[0].click());
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith({
      kind: "pin",
      edit: {
        kind: "removeMany",
        pins: [
          { item: "Brot", store: "Nowhere" },
          { item: "Knoblauch", store: "Nowhere" },
        ],
      },
    });
  });
  it("say 'set to no' for a chain whose stores are all off, and offer no switch-on: only the way back", () => {
    const off = {
      ...p.view,
      choice: {
        reasons: [],
        ineffective: [
          { store: "Penny", cause: "off" as const, chain: "penny", items: [{ item: 2, name: "Knoblauch" }] },
        ],
      },
    };
    mount(<Head page={{ ...p, view: off }} onEdit={async () => true} />);
    expect(text(".rz-sp-grund-tot")).toContain("Penny: Knoblauch, all stores are set to no");
    expect([...box.querySelectorAll(".rz-sp-grund-tot button")].map((b) => b.textContent)).toEqual([
      "Knoblauch back to Automatic",
    ]);
  });
});
