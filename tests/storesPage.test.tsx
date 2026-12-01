// @vitest-environment jsdom
// The page "Stores & prices" (#238): stores with place and distance, the price book grouped by item; add, edit and remove through the
// same function the plugin uses (src/storesEdit.ts). Self-written note.
import { describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { useState } from "preact/hooks";
import { StoresPage } from "../src/ui/storesPage";
import { useStoresUi } from "../src/ui/storesUi";
import { applyStoresEdit, type StoresEdit } from "../src/storesEdit";
import { useGuide } from "./setupHarness";

const g = useGuide();

const NOTE = `# Stores

## Lidl
- Place: Berlin
- Distance: 1.5 km

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Lidl | Milk |  | 1.40 | 1 l |  |  | 2026-11-20 | receipt |
| Aldi | Milk |  | 0.99 | 1 l | 2026-11-26 | 2026-12-06 |  | flyer (app) |
| Aldi | Bread |  | 2 |  |  |  |  | manual |
`;

let text = "";
function Page() {
  const [t, setT] = useState(text);
  const ui = useStoresUi();
  text = t;
  return h(StoresPage, {
    text: t,
    ui,
    onEdit: (e: StoresEdit) => {
      const next = applyStoresEdit(t, e, "en");
      setT(next);
      text = next;
      return Promise.resolve(next === t ? ("same" as const) : ("changed" as const));
    },
    onOpenNote: () => undefined,
    onBack: () => undefined,
  });
}
const mount = (t: string) => {
  text = t;
  return act(() => render(h(Page, {}), g.root));
};
const input = (id: string, v: string) =>
  act(() => {
    const el = g.root.querySelector<HTMLInputElement>(`#${id}`)!;
    el.value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const submit = () =>
  act(async () => {
    g.root.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
  });
const press = (label: string) =>
  act(async () => {
    g.root.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click();
    await new Promise((r) => setTimeout(r, 0));
  });
const rows = () => [...g.root.querySelectorAll(".rz-nav-zeile")].map((b) => b.textContent);

describe("page Stores & prices", () => {
  it("lists the stores with place and distance, a store only in the price book too, and the prices by item", async () => {
    await mount(NOTE);
    const r = rows();
    expect(r[0]).toBe("LidlBerlin · 1.5 km");
    expect(r[1]).toBe("Aldionly in the price book");
    expect(g.root.querySelectorAll(".rz-la-artikel")).toHaveLength(2);
    expect([...g.root.querySelectorAll(".rz-la-artikel")].map((e) => e.textContent)).toEqual(["Bread", "Milk"]);
    expect(
      r.some((x) => x?.includes("Aldi: 0.99 / 1 l") && x.includes("offer until 2026-12-06") && x.includes("app only")),
    ).toBe(true);
  });

  it("adds a store with place and distance", async () => {
    await mount("# Stores\n");
    await g.click("Add store");
    await input("rz-la-name", "Penny");
    await input("rz-la-ort", "Hamburg");
    await input("rz-la-km", "2,5");
    await submit();
    expect(text).toBe("# Stores\n\n## Penny\n- Place: Hamburg\n- Distance: 2.5 km\n");
    expect(rows()[0]).toBe("PennyHamburg · 2.5 km");
  });

  it("says what is wrong and writes nothing until it is fixed", async () => {
    await mount(NOTE);
    await g.click("Add store");
    await input("rz-la-name", "lidl");
    await submit();
    expect(g.root.querySelector("#rz-la-name-e")?.textContent).toBe("A store with this name exists.");
    await input("rz-la-name", "Edeka");
    await input("rz-la-km", "far");
    await submit();
    expect(g.root.querySelector("#rz-la-km-e")?.textContent).toContain("number in km");
    expect(text).toBe(NOTE);
  });

  it("adds a price, checks its fields and writes the row", async () => {
    await mount(NOTE);
    await g.click("Add price");
    await input("rz-pr-store", "Lidl");
    await input("rz-pr-item", "Butter");
    await input("rz-pr-price", "x");
    await submit();
    expect(g.root.querySelector("#rz-pr-price-e")?.textContent).toContain("number");
    expect(text).toBe(NOTE);
    await input("rz-pr-price", "2,19");
    await input("rz-pr-amount", "250 g");
    await submit();
    expect(text).toContain("| Lidl | Butter |  | 2.19 | 250 g |  |  | ");
    expect(g.root.querySelector(".rz-la-form")).toBeNull();
  });

  it("edits and removes a row", async () => {
    await mount(NOTE);
    await press("Edit price: Bread at Aldi");
    await input("rz-pr-brand", "Golden");
    await submit();
    expect(text).toContain("| Aldi | Bread | Golden | 2 |");
    await press("Edit price: Bread at Aldi");
    await g.click("Remove price");
    expect(text).not.toContain("Bread");
  });

  it("removes a store with its prices after asking", async () => {
    await mount(NOTE);
    await press("Edit Lidl");
    await g.click("Remove store");
    expect(g.root.querySelector(".rz-la-frage")?.textContent).toContain("Remove Lidl and its prices (1)?");
    await g.click("Yes, remove");
    expect(text).not.toContain("Lidl");
  });
});
