// @vitest-environment jsdom
// REWE and EDEKA as ticks under "Chains to search" (owner decisions 15.12.2026 and 16.12.2026, #645, #661): the note above the search instead of a confirmation (#661), what starts ticked, the postcode of the
// place and what the search is given. The blocks of the two chains are gone.
import { describe, expect, it } from "vitest";
import { PLACE, calls, click, g, lookup, mount, st } from "./nearHarness";

const ZIP_PLACE =
  '---\nplace: "Köln"\nplace-coordinates: [50.94, 6.96]\nplace-postcode: "50667"\nradius: 15\n---\n# Stores\n';
const ROWS = (...rows: string[]) =>
  `# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n${rows.join("\n")}\n`;

const tick = (id: string) => g.root.querySelector<HTMLInputElement>(`[data-tick="${id}"]`)!;
const note = () => g.root.querySelector("[data-search-note]");
const searchedChains = () => (calls.search[0] as { chains: string[] }).chains;

describe("ticks of REWE and EDEKA", () => {
  it("are there beside the others, unticked, without a note and without the blocks of the two chains", async () => {
    await mount(PLACE);
    expect(tick("rewe").checked).toBe(false);
    expect(tick("edeka").checked).toBe(false);
    expect(tick("penny").checked).toBe(true);
    expect(note()).toBeNull();
    for (const old of ["#rz-rewe", "#rz-edeka", "[data-rewe-search]", "[data-edeka-search]"])
      expect(g.root.querySelector(old), old).toBeNull();
    expect(g.root.textContent).not.toContain("PLZ für REWE");
  });
  it("the tick of Lidl has a sentence about the flyer the price fetch downloads afterwards (#676), while it is ticked", async () => {
    await mount(PLACE);
    const lidl = () => g.root.querySelector("[data-lidl-flyer-note]");
    expect(tick("lidl").checked).toBe(true);
    expect(lidl()?.textContent).toContain("70 to 85 MB");
    expect(lidl()?.textContent).toContain("assets.leaflets.schwarz");
    expect(lidl()?.textContent).toContain("phone or tablet only when you tap");
    await click('[data-tick="lidl"]');
    expect(lidl()).toBeNull();
  });
  it("hold at once and both at the same time, with no confirmation panel (#661)", async () => {
    await mount(PLACE);
    await click('[data-tick="rewe"]');
    expect(tick("rewe").checked).toBe(true);
    await click('[data-tick="edeka"]');
    expect(tick("edeka").checked).toBe(true);
    expect(tick("rewe").checked).toBe(true);
    expect(st.own).toEqual({ edeka: true, rewe: true });
    expect(g.root.querySelector("[data-own-yes], [data-own-no], [data-own-note]")).toBeNull();
  });
  it("show one note right above the search button while one of them is ticked, and send nothing", async () => {
    st.confirmed = true;
    await mount(ZIP_PLACE);
    expect(note()).toBeNull();
    await click('[data-tick="rewe"]');
    expect(note()?.textContent).toContain("www.rewe.de");
    expect(note()?.textContent).toContain("IP address");
    expect(note()?.textContent).toContain("name of every item");
    expect(note()?.textContent).toContain("REWE has not agreed");
    expect(note()?.textContent).not.toContain("edeka.de");
    expect(note()!.nextElementSibling?.querySelector("[data-near-search]")).not.toBeNull();
    await click('[data-tick="edeka"]');
    expect(note()?.textContent).toContain("www.rewe.de and www.edeka.de");
    expect(note()?.textContent).toContain("offer page of the market from www.edeka.de");
    expect(note()?.textContent).toContain("terms of use forbid automated reading and storing");
    expect(note()?.querySelectorAll("p")).toHaveLength(3);
    await click('[data-tick="rewe"]');
    expect(note()?.textContent).toContain("www.edeka.de");
    expect(note()?.textContent).not.toContain("rewe.de");
    await click('[data-tick="edeka"]');
    expect(note()).toBeNull();
    expect(calls.search).toEqual([]);
  });
  it("is what the search button is described by while the note exists, and by nothing after", async () => {
    st.confirmed = true;
    await mount(ZIP_PLACE);
    const button = () => g.root.querySelector("[data-near-search]")!;
    expect(button().getAttribute("aria-describedby")).toBeNull();
    await click('[data-tick="edeka"]');
    expect(note()!.id).toBeTruthy();
    expect(g.root.querySelectorAll(`#${CSS.escape(note()!.id)}`)).toHaveLength(1);
    expect(button().getAttribute("aria-describedby")).toBe(note()!.id);
    await click('[data-tick="edeka"]');
    expect(button().getAttribute("aria-describedby")).toBeNull();
  });
  it("is inside the first-run notice, before its buttons, while that is open, and not twice on the page", async () => {
    await mount(ZIP_PLACE);
    await click('[data-tick="edeka"]');
    await click("[data-near-search]");
    const notice = g.root.querySelector("[data-near-notice]")!;
    const n = notice.querySelector("[data-search-note]")!;
    expect(n.textContent).toContain("terms of use forbid automated reading and storing");
    const yes = notice.querySelector("[data-near-yes]")!;
    expect(n.compareDocumentPosition(yes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(g.root.querySelectorAll("[data-search-note]")).toHaveLength(1);
    expect(g.root.querySelector("[data-near-search]")!.getAttribute("aria-describedby")).toBeNull();
  });
  it("the tap on the search is the consent: the button works with both ticked and searches both", async () => {
    st.confirmed = true;
    await mount(ZIP_PLACE);
    await click('[data-tick="rewe"]');
    await click('[data-tick="edeka"]');
    expect(g.root.querySelector("[data-near-search]")!.getAttribute("aria-disabled")).toBe("false");
    expect(calls.search).toEqual([]);
    await click("[data-near-search]");
    expect(searchedChains()).toEqual(expect.arrayContaining(["rewe", "edeka"]));
  });
  it("a chain this device left ticked starts ticked and holds at once; an untick is remembered and survives reopening the page", async () => {
    st.own = { rewe: true };
    await mount(PLACE);
    expect(tick("rewe").checked).toBe(true);
    expect(note()).not.toBeNull();
    await click('[data-tick="rewe"]');
    expect(tick("rewe").checked).toBe(false);
    expect(st.own).toEqual({ rewe: false });
    expect(note()).toBeNull();
    await mount(PLACE);
    expect(tick("rewe").checked).toBe(false);
    await click('[data-tick="rewe"]');
    expect(tick("rewe").checked).toBe(true);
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
    expect(note()).toBeNull();
    expect(st.own).toEqual({});
  });
  it("the search is asked for the ticked chains only, with the postcode and the text of the place", async () => {
    st.confirmed = true;
    await mount(ZIP_PLACE);
    await click('[data-tick="edeka"]');
    await click("[data-near-search]");
    expect(searchedChains()).toContain("edeka");
    expect(searchedChains()).not.toContain("rewe");
    expect(calls.search[0]).toMatchObject({ place: { postcode: "50667", text: "Köln" } });
  });
  it("names the chain's host in the note of the first search, with what is sent", async () => {
    await mount(ZIP_PLACE);
    await click('[data-tick="rewe"]');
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
