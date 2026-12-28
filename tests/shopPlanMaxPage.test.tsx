// @vitest-environment jsdom
// The maximum of stores on the page "Shopping plan" (#675): the stepper writes the setting and the plan is worked out again at once, and the sentence above the plan when more stores are
// chosen by hand than the maximum, with its way out. Self-written notes.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { ShopPlanPage } from "../src/ui/shopPlanPage";
import { useShopPlanUi } from "../src/ui/shopPlanUi";
import { applyStoresEdit } from "../src/storesEdit";
import { DEFAULTS } from "../src/settings";
import { clampMax } from "../src/shopMaxNotice";
import { MaxStepper } from "../src/ui/shopPlanMax";
import type { LocalStore } from "../src/localStore";
import { useState } from "preact/hooks";
import { setLanguage } from "../src/i18n";
import { useGuide } from "./setupHarness";

const g = useGuide();

const ITEMS = ["Milch", "Brot", "Mehl", "Eier", "Käse"];
const LIST = `# Shopping list\n\n${ITEMS.map((i) => `- [ ] ${i}`).join("\n")}\n`;
const STORES = ["Penny", "Kaufland", "Rewe", "Edeka", "Globus"];
// Every store is cheapest for exactly one item, so a plan with more stores is cheaper.
const rows = STORES.flatMap((s, si) =>
  ITEMS.map((it, ii) => `| ${s} | ${it} |  | ${ii === si ? 1 : 3} |  |  |  | 2026-11-20 | manual |`),
);
const NOTE = [
  "# Stores",
  "",
  ...STORES.flatMap((s, i) => [`## ${s}`, `- Distance: ${i + 1} km`, ""]),
  "## Prices",
  "",
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ...rows,
  "",
].join("\n");
const pinned = (n: number) =>
  STORES.slice(0, n).reduce(
    (t, s, i) => applyStoresEdit(t, { kind: "pin", edit: { kind: "set", item: ITEMS[i], store: s } }, "en"),
    NOTE,
  );

/** The page as the app holds it: the maximum lives in the settings, a write draws the page again with a new settings object (like `settingsViews.refresh`). */
function mount(
  stores: string,
  max: number,
  mode?: "chosen",
  store?: LocalStore,
  sheet?: { store: string; item: number },
) {
  let settings = { ...DEFAULTS, shopMaxStores: max, shopMinSaving: 0, shopKmCost: 0, shopStoreCost: 0 };
  const written: number[] = [];
  const onSheet = vi.fn();
  let draw: (s: typeof settings) => void = () => undefined;
  let setStores: (t: string) => void = () => undefined;
  const Host = () => {
    const [now, set] = useState(settings);
    const [text, setText] = useState(stores);
    setStores = setText;
    draw = set;
    const ui = useShopPlanUi(store);
    if (mode && ui.mode !== mode) ui.setMode(mode);
    return h(ShopPlanPage, {
      shopping: LIST,
      stores: text,
      settings: now,
      ui,
      onMaxStores: (next: (current: number) => number) => {
        const n = clampMax(next(now.shopMaxStores));
        written.push(n);
        settings = { ...now, shopMaxStores: n };
        draw(settings);
        return Promise.resolve();
      },
      onSheet,
      onEdit: () => Promise.resolve(),
      ...(sheet ? { sheet } : {}),
      onStores: vi.fn(),
      onBack: () => undefined,
    });
  };
  void act(() => render(h(Host, {}), g.root));
  return { written, onSheet, setStores: (t: string) => setStores(t) };
}
const sentence = () => g.root.querySelector(".rz-sp-satz")?.textContent ?? "";
const over = () => sentence().includes("more than your maximum") || sentence().includes("mehr als dein Maximum");
const stops = () => g.root.querySelectorAll(".rz-sp-laden").length;
const value = () => g.root.querySelector(".rz-sp-max-wahl .rz-vorzurueck-wert")?.textContent;
const click = async (el: Element | null | undefined) => {
  await act(async () => {
    (el as HTMLElement).click();
    await Promise.resolve();
  });
};
const buttonOf = (root: Element | null, word: RegExp) =>
  [...(root?.querySelectorAll("button") ?? [])].find((b) => word.test(b.textContent ?? ""));
const open = () => click(g.root.querySelector(".rz-sp-optionen > summary"));

describe("the maximum on the plan page", () => {
  it("shows the setting beside the kinds of plan, and a tap writes it and works the plan out again", async () => {
    setLanguage("en");
    const { written } = mount(NOTE, 2);
    await open();
    expect(value()).toBe("2 stores");
    expect(stops()).toBeLessThanOrEqual(2);
    await click(g.root.querySelector('.rz-sp-max-wahl [aria-label="More stores"]'));
    expect(written).toEqual([3]);
    expect(value()).toBe("3 stores");
    expect(stops()).toBeGreaterThan(2);
  });

  it("goes up to the number of stores the plan could visit (5 here), not to a fixed number: the arrow at that end is off", async () => {
    setLanguage("en");
    const { written } = mount(NOTE, 4);
    await open();
    await click(g.root.querySelector('.rz-sp-max-wahl [aria-label="More stores"]'));
    expect(written).toEqual([5]);
    expect(value()).toBe("5 stores");
    // at the end the arrow is off, keeps its label and points to a quiet line that names the number
    const end = g.root.querySelector('.rz-sp-max-wahl [aria-label="More stores"]');
    expect(end?.getAttribute("aria-disabled")).toBe("true");
    const line = g.root.querySelector("[data-max-cover]");
    expect(line?.textContent).toBe("All 5 stores have prices for your list right now.");
    expect(end?.getAttribute("aria-describedby")).toBe(line?.id);
    await click(end);
    expect(written).toEqual([5]);
  });

  it("says how many stores have prices below the upper end too, the arrow not pointing to it", async () => {
    setLanguage("en");
    mount(NOTE, 2);
    await open();
    expect(g.root.querySelector("[data-max-cover]")?.textContent).toBe(
      "All 5 stores have prices for your list right now.",
    );
    expect(g.root.querySelector('[aria-label="More stores"]')?.getAttribute("aria-describedby")).toBeNull();
  });

  it("keeps a stored 7 and shows it, though only 5 stores are used: the arrow up is off, down goes to 5", async () => {
    setLanguage("en");
    const { written } = mount(NOTE, 7);
    await open();
    expect(value()).toBe("7 stores");
    expect(written).toEqual([]);
    expect(g.root.querySelector('[aria-label="More stores"]')?.getAttribute("aria-disabled")).toBe("true");
    await click(g.root.querySelector('.rz-sp-max-wahl [aria-label="Fewer stores"]'));
    expect(written).toEqual([5]);
  });

  it("does not go below 1", async () => {
    setLanguage("en");
    const { written } = mount(NOTE, 1);
    await open();
    await click(g.root.querySelector('.rz-sp-max-wahl [aria-label="Fewer stores"]'));
    expect(written).toEqual([]);
  });
});

describe("the stepper in 'Only these stores' (#705: the maximum has no effect there)", () => {
  it("is not there, beside the store ticks, and nothing is written", async () => {
    setLanguage("en");
    const { written } = mount(NOTE, 2, "chosen");
    await open();
    expect(g.root.querySelectorAll(".rz-sp-laeden input").length).toBe(STORES.length);
    expect(g.root.querySelector(".rz-sp-max-wahl")).toBeNull();
    expect(g.root.querySelector(".rz-sp-steuer p")).toBeNull();
    expect(written).toEqual([]);
  });
});

describe("more stores chosen by hand than the maximum", () => {
  it("says so in the sentence and offers to raise the maximum; the plan still visits the chosen stores", async () => {
    setLanguage("en");
    const { written } = mount(pinned(4), 3);
    expect(sentence()).toContain("more than your maximum of 3");
    expect(sentence()).toContain("The plan adds no other store");
    expect(g.root.querySelectorAll(".rz-sp-max-knopf").length).toBe(1);
    expect(stops()).toBe(4);
    await click(buttonOf(g.root, /Raise the maximum to 4/));
    expect(written).toEqual([4]);
    expect(over()).toBe(false);
    expect(stops()).toBe(4);
  });

  it("moves the focus to the sentence after the raise (the button is gone) and says the new maximum", async () => {
    setLanguage("en");
    mount(pinned(4), 3);
    await click(buttonOf(g.root, /Raise the maximum to 4/));
    expect(document.activeElement).toBe(g.root.querySelector(".rz-sp-satz"));
    expect(g.root.querySelector('[role="status"]')?.textContent).toContain("The maximum is now 4.");
  });

  it("says nothing extra when the chosen stores fit the maximum", () => {
    setLanguage("en");
    mount(pinned(3), 3);
    expect(over()).toBe(false);
    expect(stops()).toBeLessThanOrEqual(3);
  });

  it("with every store chosen: the raise goes to the number of chosen stores, there is no upper bound to run into", async () => {
    setLanguage("en");
    const { written } = mount(pinned(5), 4);
    expect(over()).toBe(true);
    expect(stops()).toBe(5);
    await click(buttonOf(g.root, /Raise the maximum to 5/));
    expect(written).toEqual([5]);
    expect(over()).toBe(false);
    expect(g.root.querySelector(".rz-sp-max-knopf")).toBeNull();
  });

  it("is quiet in 'Only these stores', where the user picks the stores", () => {
    setLanguage("en");
    mount(pinned(4), 2, "chosen");
    expect(over()).toBe(false);
  });

  it("speaks German", () => {
    setLanguage("de");
    mount(pinned(4), 3);
    expect(sentence()).toContain("mehr als dein Maximum von 3");
    expect(buttonOf(g.root, /Maximum auf 4 erhöhen/)).toBeDefined();
  });
});

describe("the number of stores remembered on the device", () => {
  it("is forgotten when the maximum is written, so the plan visibly follows", async () => {
    setLanguage("en");
    const saved: unknown[] = [];
    const store: LocalStore = { load: () => "1", save: (v) => saved.push(v) };
    mount(NOTE, 2, undefined, store);
    await open();
    await click(g.root.querySelector('.rz-sp-max-wahl [aria-label="More stores"]'));
    expect(saved).toEqual([""]);
  });

  it("stays when the maximum is lowered: only a higher maximum makes it out of date", async () => {
    setLanguage("en");
    const saved: unknown[] = [];
    const store: LocalStore = { load: () => "1", save: (v) => saved.push(v) };
    mount(NOTE, 3, undefined, store);
    await open();
    await click(g.root.querySelector('.rz-sp-max-wahl [aria-label="Fewer stores"]'));
    expect(saved).toEqual([]);
  });
});

describe("the stepper keeps the focus", () => {
  it("on the arrow that was tapped, and says nothing of its own (the recommendation is the live region)", async () => {
    setLanguage("en");
    mount(NOTE, 2);
    await open();
    const more = () => g.root.querySelector<HTMLElement>('.rz-sp-max-wahl [aria-label="More stores"]');
    more()?.focus();
    await click(more());
    expect(document.activeElement).toBe(more());
    expect(g.root.querySelector(".rz-sp-max-wahl [aria-live]")).toBeNull();
  });

  it("the note 'The maximum is now 4.' goes when the plan is drawn anew", async () => {
    setLanguage("en");
    mount(pinned(4), 3);
    await click(buttonOf(g.root, /Raise the maximum to 4/));
    expect(g.root.querySelector('[role="status"]')?.textContent).toContain("The maximum is now 4.");
    await click(
      g.root.querySelector('.rz-sp-max-wahl [aria-label="Fewer stores"]') ??
        g.root.querySelector(".rz-sp-optionen > summary"),
    );
    expect(g.root.querySelector('[role="status"]')?.textContent).not.toContain("The maximum is now 4.");
  });
});

describe("the segment and the stepper say the number once", () => {
  it("the kind of plan has no number beside the stepper, the stepper says one store in the singular", async () => {
    setLanguage("en");
    mount(NOTE, 1);
    await open();
    expect(g.root.querySelector(".rz-segment")?.textContent).toContain("Best plan");
    expect(g.root.querySelector(".rz-segment")?.textContent).not.toContain("at most");
    expect(value()).toBe("1 store");
    expect(g.root.querySelector('.rz-sp-max-wahl [aria-label="Fewer stores"]')?.getAttribute("aria-disabled")).toBe(
      "true",
    );
    expect(g.root.querySelector(".rz-sp-max-wahl")?.getAttribute("role")).toBe("group");
  });
});

describe("the sheet Buy at", () => {
  it("says quietly beside a store that choosing it would go over the maximum, and nothing beside the others", () => {
    setLanguage("en");
    mount(pinned(4), 3, undefined, undefined, { store: "Penny", item: 0 });
    const rows = [...document.querySelectorAll(".rz-kaufen-zeile")].map((r) => r.textContent ?? "");
    const globus = rows.find((r) => r.includes("Globus")) ?? "";
    expect(globus).toContain("your 4th chosen store, maximum 3");
    expect(rows.find((r) => r.includes("Kaufland")) ?? "").not.toContain("maximum");
    // Penny is where item 0 is chosen now
    expect(rows.find((r) => r.includes("Penny")) ?? "").not.toContain("maximum");
  });

  it("is silent in 'Only these stores'", () => {
    setLanguage("en");
    mount(pinned(4), 3, "chosen", undefined, { store: "Penny", item: 0 });
    expect(document.querySelectorAll(".rz-kaufen-zeile").length).toBeGreaterThan(0);
    expect(document.querySelector(".rz-kaufen-zusatz")).toBeNull();
  });
});

describe("the note 'The maximum is now 4.' goes with the next plan, not with a write", () => {
  it("when the Stores note changes and the plan is drawn anew (no setMax)", async () => {
    setLanguage("en");
    const m = mount(pinned(4), 3);
    await click(buttonOf(g.root, /Raise the maximum to 4/));
    expect(g.root.querySelector('[role="status"]')?.textContent).toContain("The maximum is now 4.");
    await act(async () => m.setStores(pinned(4) + "\n"));
    await act(async () => m.setStores(pinned(3)));
    expect(g.root.querySelector('[role="status"]')?.textContent).not.toContain("The maximum is now 4.");
  });
});

describe("stores used but without prices for the list (#719)", () => {
  // Globus and Edeka only had offers of 2020, "Markt" has no price at all.
  const ENDED = NOTE.split("\n")
    .map((l) =>
      /^\| (Globus|Edeka) \|/.test(l) ? l.replace("|  |  | 2026-11-20", "| 2020-01-01 | 2020-01-07 | 2020-01-01") : l,
    )
    .join("\n")
    .replace("## Prices", "## Markt\n\n## Prices");

  it("goes up to the number of stores used and shows the stored value", async () => {
    setLanguage("en");
    const { written } = mount(ENDED, 4);
    await open();
    expect(value()).toBe("4 stores");
    await click(g.root.querySelector('.rz-sp-max-wahl [aria-label="More stores"]'));
    await click(g.root.querySelector('.rz-sp-max-wahl [aria-label="More stores"]'));
    expect(written).toEqual([5, 6]);
    expect(value()).toBe("6 stores");
    expect(g.root.querySelector('[aria-label="More stores"]')?.getAttribute("aria-disabled")).toBe("true");
  });

  it("says how many have prices and why the others do not, in English and German", async () => {
    setLanguage("en");
    mount(ENDED, 4);
    await open();
    expect(g.root.querySelector("[data-max-cover]")?.textContent).toBe(
      "3 of 6 stores have prices for your list right now. Without: EDEKA, Globus (offers ended); Markt (no prices entered yet).",
    );
    void act(() => render(null, g.root));
    setLanguage("de");
    mount(ENDED, 4);
    await click(g.root.querySelector(".rz-sp-optionen > summary"));
    expect(g.root.querySelector("[data-max-cover]")?.textContent).toBe(
      "3 von 6 Läden haben gerade Preise für deine Liste. Ohne Preise: EDEKA, Globus (Angebote abgelaufen); Markt (noch keine Preise eingetragen).",
    );
  });
});

describe("the stepper with few stores used", () => {
  const draw = (max: number, top: number) => {
    const set = vi.fn();
    void act(() => render(h(MaxStepper, { max, top, onSet: set }), g.root));
    return set;
  };
  const off = (label: string) => g.root.querySelector(`[aria-label="${label}"]`)?.getAttribute("aria-disabled");
  it("with no store used shows the stored value, both arrows off", () => {
    setLanguage("en");
    draw(3, 0);
    expect(value()).toBe("3 stores");
    expect([off("More stores"), off("Fewer stores")]).toEqual(["true", "true"]);
  });
  it("with one store used shows the stored value; down leads to 1", () => {
    setLanguage("en");
    const set = draw(3, 1);
    expect(value()).toBe("3 stores");
    expect(off("More stores")).toBe("true");
    void act(() => (g.root.querySelector('[aria-label="Fewer stores"]') as HTMLElement).click());
    expect((set.mock.calls[0][0] as (n: number) => number)(3)).toBe(1);
  });
});
