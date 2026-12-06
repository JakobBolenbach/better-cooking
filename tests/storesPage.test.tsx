// @vitest-environment jsdom
// The page "Stores & prices" (#238): stores with place and distance, the price book grouped by item; add, edit and remove through the
// same function the plugin uses (src/storesEdit.ts). Self-written note.
import { afterEach, describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { useState } from "preact/hooks";
import { StoresPage } from "../src/ui/storesPage";
import { useStoresUi } from "../src/ui/storesUi";
import { editStoresNote, type StoresEdit } from "../src/storesEdit";
import { setLanguage } from "../src/i18n";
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
| Rewe | Milk |  | 0.50 | 1 l | 2019-12-01 | 2020-01-01 |  | flyer |
`;

let text = "";
let external: (t: string) => void = () => undefined;
let dirty = false;
function Page() {
  const [t, setT] = useState(text);
  const ui = useStoresUi();
  text = t;
  external = (n) => {
    text = n;
    return setT(n);
  };
  dirty = ui.dirty;
  return h(StoresPage, {
    text: t,
    ui,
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
  it("keeps the form with its text and says so when the row changed in the meantime", async () => {
    await mount(NOTE);
    await press("Edit price: Bread at Aldi");
    await input("rz-pr-brand", "Golden");
    expect(dirty).toBe(true);
    await act(() => external(NOTE.replace("| Aldi | Bread |  | 2 |", "| Aldi | Bread |  | 3 |")));
    await submit();
    expect(g.root.querySelector(".rz-hinweis-warn")?.textContent).toContain("changed in the meantime");
    expect(g.root.querySelector<HTMLInputElement>("#rz-pr-brand")?.value).toBe("Golden");
    expect(text).not.toContain("Golden");
    expect(g.root.querySelector("[role=status]")?.textContent).toBe("");
    // The row is gone from the note: the form offers to save it as a new row, and that is a second, deliberate save.
    const save = g.root.querySelector<HTMLButtonElement>("button[type=submit]");
    expect(save?.textContent).toBe("Save as new row");
    await submit();
    expect(text).toContain("| Aldi | Bread | Golden | 2.00 |");
    expect(g.root.querySelector(".rz-la-form")).toBeNull();
  });

  it("points a store form at the note as it is now after a clash, and the second save writes", async () => {
    await mount(NOTE);
    await press("Edit Lidl");
    await input("rz-la-ort", "Köln");
    await act(() => external(NOTE.replace("- Place: Berlin", "- Place: Bonn")));
    await submit();
    expect(g.root.querySelector(".rz-hinweis-warn")).not.toBeNull();
    expect(text).toContain("- Place: Bonn");
    expect(g.root.querySelector<HTMLInputElement>("#rz-la-ort")?.value).toBe("Köln");
    expect(g.root.querySelector("button[type=submit]")?.textContent).toBe("Save");
    await submit();
    expect(text).toContain("- Place: Köln");
    expect(text).toContain("- Distance: 1.5 km");
    expect(g.root.querySelector(".rz-la-form")).toBeNull();
  });

  it("keeps a store form open when the store was removed from the note meanwhile", async () => {
    await mount(NOTE);
    await press("Edit Lidl");
    await input("rz-la-ort", "Köln");
    await act(() => external("# Stores\n"));
    expect(g.root.querySelector<HTMLInputElement>("#rz-la-ort")?.value).toBe("Köln");
    await submit();
    expect(g.root.querySelector(".rz-hinweis-warn")).not.toBeNull();
    expect(text).toBe("# Stores\n");
    expect(g.root.querySelector("button[type=submit]")?.textContent).toBe("Save as new store");
  });

  it("announces only a write, and a save without changes just closes", async () => {
    await mount(NOTE);
    await press("Edit Lidl");
    await submit();
    expect(g.root.querySelector(".rz-la-form")).toBeNull();
    expect(g.root.querySelector("[role=status]")?.textContent).toBe("");
    await press("Edit Lidl");
    await input("rz-la-ort", "Köln");
    await submit();
    expect(g.root.querySelector("[role=status]")?.textContent).toBe("Lidl saved");
  });

  it("writes once for a double submit", async () => {
    await mount(NOTE);
    await g.click("Price by hand");
    await input("rz-pr-store", "Lidl");
    await input("rz-pr-item", "Butter");
    await input("rz-pr-price", "2");
    await act(async () => {
      const f = g.root.querySelector("form")!;
      f.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      f.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(text.match(/\| Butter /g)).toHaveLength(1);
  });

  it("shows money and dates for the interface language, the offer that ended apart", async () => {
    await mount(NOTE);
    const r = rows().join("|");
    expect(r).toContain("Lidl: €1.40 / 1 l");
    expect(r).toContain("seen 20 Nov 2026");
    expect(r).toContain("not valid today");
  });

  it("lists the stores with place and distance, a store only in the price book too, and the prices by item", async () => {
    await mount(NOTE);
    const r = rows();
    expect(r[0]).toBe("LidlBerlin · 1.5 km");
    expect(r[1]).toBe("Aldionly in the price book");
    expect(g.root.querySelectorAll(".rz-la-artikel")).toHaveLength(2);
    expect([...g.root.querySelectorAll(".rz-la-artikel")].map((e) => e.textContent)).toEqual(["Bread", "Milk"]);
    expect(
      r.some((x) => x?.includes("Aldi: €0.99 / 1 l") && x.includes("offer until 6 Dec 2026") && x.includes("app only")),
    ).toBe(true);
  });

  it("adds a store with a place and no distance field", async () => {
    await mount("# Stores\n");
    await g.click("Other store (prices by hand)");
    expect(g.root.querySelector("#rz-la-km")).toBeNull();
    await input("rz-la-name", "Penny");
    await input("rz-la-ort", "Hamburg");
    await submit();
    expect(text).toBe("# Stores\n\n## Penny\n- Place: Hamburg\n");
    expect(rows()[0]).toBe("PennyHamburg");
  });

  it("keeps a hand-written distance when the store is edited", async () => {
    await mount(NOTE);
    await press("Edit Lidl");
    await input("rz-la-ort", "Köln");
    await submit();
    expect(text).toContain("- Place: Köln\n- Distance: 1.5 km");
  });

  it("offers the price form only behind the secondary button Price by hand", async () => {
    await mount(NOTE);
    expect(g.root.querySelector("#rz-pr-store")).toBeNull();
    expect(g.root.querySelector('[data-add="price"]')?.textContent).toContain("Price by hand");
    await g.click("Price by hand");
    expect(g.root.querySelector("#rz-pr-store")).not.toBeNull();
  });

  it("says what is wrong and writes nothing until it is fixed", async () => {
    await mount(NOTE);
    await g.click("Other store (prices by hand)");
    await input("rz-la-name", "lidl");
    await submit();
    expect(g.root.querySelector("#rz-la-name-e")?.textContent).toBe("A store with this name exists.");
    await input("rz-la-name", "");
    await submit();
    expect(g.root.querySelector("#rz-la-name-e")?.textContent).toBeTruthy();
    expect(text).toBe(NOTE);
  });

  it("adds a price, checks its fields and writes the row", async () => {
    await mount(NOTE);
    await g.click("Price by hand");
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

  it("keeps the link of a receipt row when the row is edited, and drops it when the source is changed", async () => {
    const linked = NOTE.replace("| 2026-11-20 | receipt |", "| 2026-11-20 | receipt [[2026-11-20 REWE a1b2c3]] |");
    await mount(linked);
    await press("Edit price: Milk at Lidl");
    expect(g.root.querySelector("#rz-pr-source-h")?.textContent).toContain("2026-11-20 REWE a1b2c3");
    await input("rz-pr-amount", "500 ml");
    await submit();
    expect(text).toContain("| 500 ml |  |  | 2026-11-20 | receipt [[2026-11-20 REWE a1b2c3]] |");
    expect(text).not.toContain("\u200b");
    await press("Edit price: Milk at Lidl");
    await act(() => {
      const el = g.root.querySelector<HTMLSelectElement>("#rz-pr-source")!;
      el.value = "manual";
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(g.root.querySelector("#rz-pr-source-h")).toBeNull();
    await submit();
    expect(text).toContain("| 2026-11-20 | manual |");
    expect(text).not.toContain("[[");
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

describe("empty states", () => {
  afterEach(() => setLanguage("en"));
  it("says Better Cooking will fetch prices, in English and German, without telling to type them", async () => {
    await mount("## Lidl\n- Place: Berlin\n");
    expect(g.root.textContent).toContain("No prices yet. ");
    await act(() => render(null, g.root));
    setLanguage("de");
    await mount("## Lidl\n- Place: Berlin\n");
    expect(g.root.textContent).toContain("Noch keine Preise. ");
    await act(() => render(null, g.root));
    await mount("");
    expect(g.root.textContent).toContain("Noch keine Läden mit eigenen Preisen. Oben suchst du Läden in deiner Nähe");
    expect(g.root.textContent).toContain("Preis von Hand");
  });
});
