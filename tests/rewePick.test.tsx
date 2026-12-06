// @vitest-environment jsdom
// The REWE block of "Where do you shop?": the sentence about REWE's terms (no claim about a clause that was not read), the one search on the tap, the pick that adds a stop.
import { describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import { rewe } from "../src/chains/rewe";
import { setLanguage } from "../src/i18n";
import { stopsOf } from "../src/pickView";
import { PLACE, REWE_MARKET, calls, click, edits, g, mount, st } from "./nearHarness";

const field = () => g.root.querySelector<HTMLInputElement>("#rz-rewe-suche")!;
const type = (v: string) =>
  act(() => {
    field().value = v;
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
const search = () =>
  act(async () => {
    g.root.querySelector("#rz-rewe form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
  });

describe("REWE block", () => {
  it("says honestly that the terms could not be checked and REWE has not agreed, before anything is sent, and starts with the postcode of the place", async () => {
    await mount(PLACE);
    const block = g.root.querySelector("[data-rewe]")!;
    expect(block.querySelector("[data-rewe-info]")!.textContent).toBe(
      "REWE's terms of use could not be checked and REWE has not agreed. If you switch REWE on here, you query the product search of your market on your own responsibility.",
    );
    expect(field().value).toBe("50667");
    expect(block.textContent).toContain("Your postcode and your IP address are sent to www.rewe.de");
    expect(block.textContent).toContain(
      "the number of the market and the name of every ingredient of your list go to REWE",
    );
    expect(calls.rewe).toEqual([]);
  });
  it("has the sentence in German, without dashes", async () => {
    setLanguage("de");
    await mount(PLACE);
    expect(g.root.querySelector("[data-rewe-info]")!.textContent).toBe(
      "REWEs Nutzungsbedingungen konnten nicht geprüft werden, REWE hat nicht zugestimmt. Wenn du REWE hier einschaltest, fragst du die Produktsuche deines Marktes auf eigene Verantwortung ab.",
    );
    expect(g.root.querySelector("[data-rewe]")!.textContent).not.toMatch(/[—–]/);
  });
  it("is no checkbox of the radius search and not listed as not searched", async () => {
    await mount(PLACE);
    const boxes = [...g.root.querySelectorAll('.rz-near-ketten input[type="checkbox"]')].map((i) =>
      i.parentElement?.textContent?.trim(),
    );
    expect(boxes).not.toContain("REWE");
    expect(g.root.querySelector(".rz-near-nicht")!.textContent).not.toContain("REWE");
  });
  it("asks once, on the tap, for the typed postcode and lists the markets under the sentence", async () => {
    await mount(PLACE);
    await type("10115");
    await search();
    expect(calls.rewe).toEqual(["10115"]);
    expect(calls.edeka).toEqual([]);
    expect(g.root.querySelector("[data-rewe-results]")!.textContent).toContain(
      "REWE Markt, Musterweg 2, 50667 Köln / Mitte",
    );
    expect(g.root.querySelector("#rz-rewe [data-rewe-info]")!.textContent).toContain("on your own responsibility");
  });
  it("sends nothing and says so when the field is empty", async () => {
    await mount("# Stores\n");
    await search();
    expect(calls.rewe).toEqual([]);
    expect(g.root.querySelector("#rz-rewe")!.textContent).toContain("Enter a postcode.");
  });
  it("asks for a postcode when the text has none (the service sends nothing then)", async () => {
    st.reweAnswer = { chain: rewe, status: "ambiguous", markets: [] };
    await mount(PLACE);
    await type("Beispielstadt");
    await search();
    expect(g.root.querySelector("[data-rewe-says]")!.textContent).toContain("only a five digit postcode");
  });
  it("adds the picked market as a stop of the chain rewe with its id and position, once", async () => {
    await mount(PLACE);
    await search();
    await click(`[data-rewe-market="${REWE_MARKET.id}"]`);
    expect(edits).toHaveLength(1);
    expect(edits[0]).toMatchObject({
      kind: "addFoundStore",
      chain: "rewe",
      market: { id: "1234567", label: REWE_MARKET.label, lat: 50.94, lng: 6.96 },
    });
    const stops = stopsOf(st.text);
    expect(stops).toHaveLength(1);
    expect(stops[0]).toMatchObject({ chainId: "rewe", id: "1234567", use: "yes", lat: 50.94, lng: 6.96 });
    expect(g.root.querySelector(`[data-rewe-market="1234567"]`)!.textContent).toContain("✓");
    await click(`[data-rewe-market="1234567"]`);
    expect(edits).toHaveLength(1);
    expect(g.root.textContent).toContain("REWE Markt added.");
  });
  it("says why when there is no market or the site refuses, and shows no list", async () => {
    for (const [status, text] of [
      ["none", "REWE names no market with a pickup service here."],
      ["blocked", "The site refuses the request."],
      ["changed", "The site has changed, an update is needed."],
      ["offline", "No connection."],
    ] as const) {
      st.reweAnswer = { chain: rewe, status, markets: [] };
      await mount(PLACE);
      await search();
      expect(g.root.querySelector("[data-rewe-says]")!.textContent).toContain(text);
      expect(g.root.querySelector("[data-rewe-results]")).toBeNull();
    }
  });
  it("offers no search on a phone and says why (the cookie check has not run there)", async () => {
    st.reweOffered = false;
    await mount(PLACE);
    const block = g.root.querySelector("#rz-rewe")!;
    expect(block.querySelector("[data-rewe-not-here]")!.textContent).toContain("REWE is not available on phones yet");
    expect(block.querySelector("[data-rewe-search]")).toBeNull();
    expect(block.querySelector("input")).toBeNull();
    expect(calls.rewe).toEqual([]);
    setLanguage("de");
    await mount(PLACE);
    const de = g.root.querySelector("[data-rewe-not-here]")!.textContent;
    expect(de).toContain("REWE ist auf dem Handy noch nicht verfügbar");
    expect(de).not.toMatch(/[—–]/);
  });
  it("waits while a price fetch is on", async () => {
    st.fetching = true;
    await mount(PLACE);
    await search();
    expect(calls.rewe).toEqual([]);
  });
});
