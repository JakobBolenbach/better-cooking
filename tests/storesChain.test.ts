// The chain of a store from the store form (#238, ADR 0012): the `- Chain:` line and the `- Prices:` link, in the note language, in order.
import { describe, expect, it } from "vitest";
import { applyStoresEdit, editStoresNote } from "../src/storesEdit";
import { parseStoresNote } from "../src/storesNote";

const NOTE = "# Stores\n\n## Lidl\n- Place: Berlin\n- Tip: card\n\n## Aldi\n- Distance: 3 km\n";
const chain = (name: string, from: string, to: string) =>
  ({ kind: "saveStore", name, was: name, chain: { from, to } }) as const;

describe("chain of a store", () => {
  it("writes the chain and the link after the lines that come before, the tip stays", () => {
    const text = applyStoresEdit(NOTE, chain("Lidl", "", "aldi-nord"), "en");
    expect(text).toContain("## Lidl\n- Place: Berlin\n- Chain: aldi-nord\n- Prices: [[Prices/Lidl]]\n- Tip: card\n");
    expect(parseStoresNote(text).stores[0]).toMatchObject({ chain: "aldi-nord", prices: "[[Prices/Lidl]]" });
  });
  it("uses the German labels and folder in a German note", () => {
    const text = applyStoresEdit("# Läden\n\n## Aldi\n- Entfernung: 3 km\n", chain("Aldi", "", "aldi-nord"), "de");
    expect(text).toContain("- Entfernung: 3 km\n- Kette: aldi-nord\n- Preise: [[Preise/Aldi]]");
  });
  it("taking the chain away removes chain, market and region and leaves the link", () => {
    const set = "## Aldi\n- Chain: penny\n- Market: 1 · x\n- Region: 3321\n- Prices: [[Prices/Aldi]]\n- Tip: t\n";
    const text = applyStoresEdit(`# Stores\n\n${set}`, chain("Aldi", "penny", ""), "en");
    expect(text).toBe("# Stores\n\n## Aldi\n- Prices: [[Prices/Aldi]]\n- Tip: t\n");
  });
  it("changes a chain, and the link already there stays", () => {
    const text = applyStoresEdit(
      "# Stores\n\n## Aldi\n- Chain: penny\n- Prices: [[Prices/Mine]]\n",
      chain("Aldi", "penny", "aldi-nord"),
      "en",
    );
    expect(text).toContain("- Chain: aldi-nord\n- Prices: [[Prices/Mine]]");
  });
  it("writes nothing when the note no longer says what the form saw", () => {
    const r = editStoresNote(NOTE, chain("Lidl", "penny", "aldi-nord"), "en");
    expect(r.reason).toBe("clash");
    expect(r.text).toBe(NOTE);
  });
  it("refuses a value that is no chain slug", () => {
    const r = editStoresNote(NOTE, chain("Lidl", "", "Aldi Nord\n- Tip: x"), "en");
    expect(r.text).toBe(NOTE);
  });
  it("a new store with a chain is added with it", () => {
    const text = applyStoresEdit(NOTE, { kind: "saveStore", name: "Penny", chain: { from: "", to: "penny" } }, "en");
    expect(parseStoresNote(text).stores.find((s) => s.name === "Penny")?.chain).toBe("penny");
  });
});
