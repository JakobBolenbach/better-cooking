// @vitest-environment jsdom
// REWE and EDEKA as ticks under "Chains to search" (owner decision 15.12.2026, #645): the notes on own responsibility with the confirmation, what starts ticked, the postcode of the
// place and what the search is given. The blocks of the two chains are gone.
import { describe, expect, it } from "vitest";
import { PLACE, calls, click, g, lookup, mount, st } from "./nearHarness";

const ZIP_PLACE =
  '---\nplace: "Köln"\nplace-coordinates: [50.94, 6.96]\nplace-postcode: "50667"\nradius: 15\n---\n# Stores\n';
const ROWS = (...rows: string[]) =>
  `# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n${rows.join("\n")}\n`;

const tick = (id: string) => g.root.querySelector<HTMLInputElement>(`[data-tick="${id}"]`)!;
const note = (id: string) => g.root.querySelector(`[data-own-info="${id}"]`);
const searchedChains = () => (calls.search[0] as { chains: string[] }).chains;

describe("ticks of REWE and EDEKA", () => {
  it("are there beside the others, unticked, without a note and without the blocks of the two chains", async () => {
    await mount(PLACE);
    expect(tick("rewe").checked).toBe(false);
    expect(tick("edeka").checked).toBe(false);
    expect(tick("penny").checked).toBe(true);
    expect(g.root.querySelector("[data-own-note]")).toBeNull();
    for (const old of ["#rz-rewe", "#rz-edeka", "[data-rewe-search]", "[data-edeka-search]"])
      expect(g.root.querySelector(old), old).toBeNull();
    expect(g.root.textContent).not.toContain("PLZ für REWE");
  });
  it("a tick waits for the confirmation: the note and its two buttons show, the box stays empty until it is given", async () => {
    await mount(PLACE);
    await click('[data-tick="rewe"]');
    expect(tick("rewe").checked).toBe(false);
    expect(note("rewe")?.textContent).toContain("REWE");
    expect(note("rewe")?.textContent).toContain("own responsibility");
    expect(g.root.querySelector("[data-own-yes]")).not.toBeNull();
    await click("[data-own-no]");
    expect(g.root.querySelector("[data-own-note]")).toBeNull();
    expect(tick("rewe").checked).toBe(false);
    expect(st.own).toEqual({});
    await click('[data-tick="rewe"]');
    await click('[data-own-yes="rewe"]');
    expect(tick("rewe").checked).toBe(true);
    expect(st.own).toEqual({ rewe: true });
    // Once ticked the note is one quiet line under the tick: no buttons, no hint box on the page.
    expect(note("rewe")?.className).toContain("rz-leise");
    expect(g.root.querySelector("[data-own-yes]")).toBeNull();
    expect(g.root.querySelectorAll(".rz-near-ketten ~ .rz-hinweis, .rz-near-ketten .rz-hinweis")).toHaveLength(0);
  });
  it("says at the tick what the search sends and to which host, also when the notice of the first search was confirmed long ago", async () => {
    st.confirmed = true;
    await mount(ZIP_PLACE);
    await click('[data-tick="rewe"]');
    expect(tick("rewe").checked).toBe(false);
    const all = [...g.root.querySelectorAll('[data-own-sent="rewe"]')].map((x) => x.textContent ?? "");
    expect(all).toHaveLength(2);
    // The price fetch uses the markets found, also the automatic one: said before the tick holds.
    expect(all[1]).toContain("price fetch");
    expect(all[1]).toContain("name of every ingredient");
    const sent = all[0];
    expect(sent).toContain("www.rewe.de");
    expect(sent).toContain("postcode");
    expect(sent).toContain("IP address");
    await click('[data-tick="edeka"]');
    expect(g.root.querySelector('[data-own-sent="rewe"]')).toBeNull();
    const edeka = [...g.root.querySelectorAll('[data-own-sent="edeka"]')].map((x) => x.textContent ?? "");
    expect(edeka).toHaveLength(2);
    expect(edeka.join(" ")).toContain("offer page of the market by its number");
    expect(edeka.join(" ")).toContain("www.edeka.de");
  });
  it("the search button waits while a confirmation is open, and sends nothing", async () => {
    st.confirmed = true;
    await mount(ZIP_PLACE);
    await click('[data-tick="rewe"]');
    expect(g.root.querySelector("[data-near-search]")!.getAttribute("aria-disabled")).toBe("true");
    await click("[data-near-search]");
    expect(calls.search).toEqual([]);
    await click("[data-own-no]");
    expect(g.root.querySelector("[data-near-search]")!.getAttribute("aria-disabled")).toBe("false");
  });
  it("EDEKA asks the same way with its own note on its terms of use", async () => {
    await mount(PLACE);
    await click('[data-tick="edeka"]');
    expect(note("edeka")?.textContent).toContain("terms of use");
    expect(note("rewe")).toBeNull();
    await click('[data-own-yes="edeka"]');
    expect(tick("edeka").checked).toBe(true);
    expect(st.own).toEqual({ edeka: true });
  });
  it("a chain this device left ticked starts ticked and holds at once; an untick is remembered and survives reopening the page", async () => {
    st.own = { rewe: true };
    await mount(PLACE);
    expect(tick("rewe").checked).toBe(true);
    expect(note("rewe")).not.toBeNull();
    await click('[data-tick="rewe"]');
    expect(tick("rewe").checked).toBe(false);
    expect(st.own).toEqual({ rewe: false });
    expect(g.root.querySelector("[data-own-note]")).toBeNull();
    await mount(PLACE);
    expect(tick("rewe").checked).toBe(false);
    await click('[data-tick="rewe"]');
    expect(tick("rewe").checked).toBe(true);
    expect(g.root.querySelector("[data-own-yes]")).toBeNull();
    expect(st.own).toEqual({ rewe: true });
  });
  it("a row of the note is no consent: a yes row, a no row and a hand row of REWE or EDEKA do not tick them, and nothing is written at load", async () => {
    await mount(
      ROWS(
        "| REWE | REWE Test | | | 4300101 | yes |",
        "| REWE | REWE Aus | | | 4300102 | no |",
        "| EDEKA | EDEKA Hand | | | hand:0123abcd | yes |",
      ),
    );
    expect(tick("rewe").checked).toBe(false);
    expect(tick("edeka").checked).toBe(false);
    expect(g.root.querySelector("[data-own-note]")).toBeNull();
    expect(st.own).toEqual({});
    await click('[data-tick="rewe"]');
    expect(g.root.querySelector("[data-own-yes]")).not.toBeNull();
  });
  it("the search is asked for the ticked chains only, with the postcode and the text of the place", async () => {
    st.confirmed = true;
    await mount(ZIP_PLACE);
    await click('[data-tick="edeka"]');
    await click('[data-own-yes="edeka"]');
    await click("[data-near-search]");
    expect(searchedChains()).toContain("edeka");
    expect(searchedChains()).not.toContain("rewe");
    expect(calls.search[0]).toMatchObject({ place: { postcode: "50667", text: "Köln" } });
  });
  it("names the chain's host in the note of the first search, with what is sent", async () => {
    await mount(ZIP_PLACE);
    await click('[data-tick="rewe"]');
    await click('[data-own-yes="rewe"]');
    await click("[data-near-search]");
    const n = g.root.querySelector("[data-near-notice]")!.textContent;
    expect(n).toContain("www.rewe.de");
    expect(n).toContain("postcode");
    expect(n).not.toContain("www.edeka.de");
  });
});

describe("the postcode of the place", () => {
  it("asks for it in the place line while REWE is ticked and the place has none", async () => {
    st.own = { rewe: true };
    await mount(PLACE.replace('"50667 Köln"', '"Köln"'));
    expect(g.root.querySelector("[data-zip-missing]")?.textContent).toContain("place line");
    await click('[data-tick="rewe"]');
    expect(g.root.querySelector("[data-zip-missing]")).toBeNull();
  });
  it("does not ask when the note has it, or the place text has it, or REWE is not ticked", async () => {
    st.own = { rewe: true };
    await mount(ZIP_PLACE);
    expect(g.root.querySelector("[data-zip-missing]")).toBeNull();
    await mount(PLACE);
    expect(g.root.querySelector("[data-zip-missing]")).toBeNull();
    st.own = {};
    await mount(PLACE.replace('"50667 Köln"', '"Köln"'));
    expect(g.root.querySelector("[data-zip-missing]")).toBeNull();
  });
  it("is saved with the place from the lookup, or from a typed postcode, and removed for a place without one", async () => {
    await mount("# Stores\n");
    await lookup("50667 Köln");
    await click("[data-candidate]");
    expect(calls.setPlace.at(-1)).toMatchObject({ postcode: "50667" });
    st.geocodeAnswer = {
      status: "found",
      candidates: [{ label: "Hamm, Nordrhein-Westfalen", lat: 51.68, lng: 7.82, kind: "place" }],
    };
    await lookup("Hamm");
    await click("[data-candidate]");
    expect(calls.setPlace.at(-1)).toEqual({
      text: "Hamm, Nordrhein-Westfalen",
      coords: { lat: 51.68, lng: 7.82 },
      postcode: null,
      town: "Hamm",
    });
    await lookup("59063 Hamm");
    await click("[data-candidate]");
    expect(calls.setPlace.at(-1)).toMatchObject({ postcode: "59063" });
    expect(st.text).toContain("place-postcode");
  });
});
