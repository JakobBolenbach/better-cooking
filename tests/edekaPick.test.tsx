// @vitest-environment jsdom
// The EDEKA block of "Where do you shop?": the sentence about EDEKA's terms, the one search on the tap, the pick that adds a stop.
import { describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import { edeka } from "../src/chains/edeka";
import { setLanguage } from "../src/i18n";
import { stopsOf } from "../src/edekaView";
import { EDEKA_MARKET, PLACE, calls, click, edits, g, mount, st } from "./nearHarness";

const field = () => g.root.querySelector<HTMLInputElement>("#rz-edeka-suche")!;
const type = (v: string) =>
  act(() => {
    field().value = v;
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
const search = () =>
  act(async () => {
    g.root.querySelector("#rz-edeka form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
  });

describe("EDEKA block", () => {
  it("says honestly what EDEKA's terms say, before anything is sent, and starts with the postcode of the place", async () => {
    await mount(PLACE);
    const block = g.root.querySelector("[data-edeka]")!;
    expect(block.querySelector("[data-edeka-info]")!.textContent).toBe(
      "EDEKA's terms of use forbid automatic reading and storing. If you switch EDEKA on here, you fetch the offer page of your market on your own responsibility.",
    );
    expect(field().value).toBe("50667");
    expect(block.textContent).toContain("Your text and your IP address are sent to www.edeka.de");
    expect(calls.edeka).toEqual([]);
  });
  it("has the sentence in German, without dashes", async () => {
    setLanguage("de");
    await mount(PLACE);
    const t = g.root.querySelector("[data-edeka-info]")!.textContent;
    expect(t).toBe(
      "EDEKAs Nutzungsbedingungen untersagen das automatische Auslesen und Speichern. Wenn du EDEKA hier einschaltest, rufst du die Angebotsseite deines Marktes auf eigene Verantwortung ab.",
    );
    expect(g.root.querySelector("[data-edeka]")!.textContent).not.toMatch(/[—–]/);
  });
  it("is no checkbox of the radius search and not listed as not searched", async () => {
    await mount(PLACE);
    const boxes = [...g.root.querySelectorAll('.rz-near-ketten input[type="checkbox"]')].map((i) =>
      i.parentElement?.textContent?.trim(),
    );
    expect(boxes).not.toContain("EDEKA");
    expect(g.root.querySelector(".rz-near-nicht")!.textContent).not.toContain("EDEKA");
  });
  it("asks once, on the tap, for the typed text and lists the markets under the sentence", async () => {
    await mount(PLACE);
    await type("12345");
    await search();
    expect(calls.edeka).toEqual(["12345"]);
    const list = g.root.querySelector("[data-edeka-results]")!;
    expect(list.textContent).toContain("EDEKA Beispiel, Musterweg 1, 50667 Köln");
    expect(g.root.querySelector("#rz-edeka [data-edeka-info]")!.textContent).toContain("on your own responsibility");
  });
  it("sends nothing and says so when the field is empty", async () => {
    await mount("# Stores\n");
    expect(field().value).toBe("");
    await search();
    expect(calls.edeka).toEqual([]);
    expect(g.root.querySelector("#rz-edeka")!.textContent).toContain("Enter a postcode or a place.");
  });
  it("adds the picked market as a stop with its id and position, once", async () => {
    await mount(PLACE);
    await search();
    await click(`[data-edeka-market="${EDEKA_MARKET.id}"]`);
    expect(edits).toHaveLength(1);
    expect(edits[0]).toMatchObject({
      kind: "addFoundStore",
      chain: "edeka",
      market: { id: "123456", label: EDEKA_MARKET.label, lat: 50.94, lng: 6.96 },
    });
    const stops = stopsOf(st.text);
    expect(stops).toHaveLength(1);
    expect(stops[0]).toMatchObject({ chainId: "edeka", id: "123456", use: "yes", lat: 50.94, lng: 6.96 });
    expect(g.root.querySelector(`[data-edeka-market="123456"]`)!.textContent).toContain("✓");
    await click(`[data-edeka-market="123456"]`);
    expect(edits).toHaveLength(1);
    expect(g.root.textContent).toContain("EDEKA Beispiel added.");
  });
  it("says why when there is no market or the site refuses, and shows no list", async () => {
    for (const [status, text] of [
      ["none", "EDEKA names no market with an offer page here."],
      ["blocked", "The site refuses the request."],
      ["changed", "The site has changed, an update is needed."],
      ["offline", "No connection."],
    ] as const) {
      st.edekaAnswer = { chain: edeka, status, markets: [] };
      await mount(PLACE);
      await search();
      expect(g.root.querySelector("[data-edeka-says]")!.textContent).toContain(text);
      expect(g.root.querySelector("[data-edeka-results]")).toBeNull();
    }
  });
  it("says how many results were left out, beside the list or when nothing is left", async () => {
    st.edekaAnswer = { chain: edeka, status: "found", markets: [EDEKA_MARKET], skipped: 2 };
    await mount(PLACE);
    await search();
    expect(g.root.querySelector("[data-edeka-says]")!.textContent).toBe("Not listed: 2 results without an offer page.");
    expect(g.root.querySelector("[data-edeka-results]")).not.toBeNull();
    st.edekaAnswer = { chain: edeka, status: "none", markets: [], skipped: 3 };
    await mount(PLACE);
    await search();
    expect(g.root.querySelector("[data-edeka-says]")!.textContent).toContain("EDEKA names 3 results here");
  });
  it("tells a screen reader that a market is added already", async () => {
    await mount(PLACE);
    await search();
    const label = () => g.root.querySelector(`[data-edeka-market="123456"]`)!.getAttribute("aria-label");
    expect(label()).toBe(`Choose ${EDEKA_MARKET.label}`);
    await click(`[data-edeka-market="123456"]`);
    expect(label()).toBe(`${EDEKA_MARKET.label}, added`);
  });
  it("waits while a price fetch is on", async () => {
    st.fetching = true;
    await mount(PLACE);
    await search();
    expect(calls.edeka).toEqual([]);
  });
});
