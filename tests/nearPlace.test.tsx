// @vitest-environment jsdom
// "Where do you shop?" (#330): the hint, the place and the radius, the OpenStreetMap credit.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { render } from "preact";
import { FOUND, PLACE, click, flush, g, lookup, mount, st, calls } from "./nearHarness";

describe("minimum-input hint", () => {
  it("is shown for an empty note, with a button to the place field", async () => {
    await mount("# Stores\n");
    const hint = g.root.querySelector("[data-needs-input]")!;
    expect(hint.textContent).toContain("The shopping plan still needs your place or a store.");
    const focus = vi.spyOn(g.root.querySelector<HTMLInputElement>("#rz-near-ort")!, "focus");
    await act(() => hint.querySelector("button")!.click());
    expect(focus).toHaveBeenCalled();
  });
  it("is gone once the note has a place", async () => {
    await mount(PLACE);
    expect(g.root.querySelector("[data-needs-input]")).toBeNull();
  });
});

describe("coming from the plan page", () => {
  it("focuses the place field once when the hint on the plan page asked for it", async () => {
    st.startAtField = true;
    await mount("# Stores\n");
    await flush();
    expect(document.activeElement?.id).toBe("rz-near-ort");
  });
});

describe("the price bar on the Stores page", () => {
  const ROWS =
    "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | auto |\n";
  it('leads from its hint "Enter your place" to the place field', async () => {
    st.withPrices = true;
    await mount(ROWS);
    const button = [...g.root.querySelectorAll("button")].find((b) => b.textContent === "Enter your place");
    expect(button).toBeTruthy();
    expect(g.root.querySelector(".rz-holen-hinweis")?.textContent).toContain("no place to measure from is set");
    await click(".rz-holen-hinweis button");
    expect(document.activeElement?.id).toBe("rz-near-ort");
  });
});

describe("place", () => {
  it("asks nothing until Look up place; then a candidate is picked and written", async () => {
    await mount("# Stores\n");
    expect(calls.geocode).toEqual([]);
    await lookup("50667 Köln");
    expect(calls.geocode).toEqual(["50667 Köln"]);
    expect(calls.setPlace).toEqual([]);
    await click("[data-candidate]");
    expect(calls.setPlace).toEqual([
      { text: "50667 Köln, Nordrhein-Westfalen", coords: { lat: 50.94, lng: 6.96 }, postcode: "50667", town: null },
    ]);
    expect(g.root.textContent).toContain("Your place: 50667 Köln, Nordrhein-Westfalen");
    expect(g.root.querySelector("[data-needs-input]")).toBeNull();
  });
  it("asks for a postcode or town instead of looking up an empty field", async () => {
    await mount("# Stores\n");
    await lookup("  ");
    expect(calls.geocode).toEqual([]);
    expect(g.root.textContent).toContain("Enter a postcode or a town.");
  });
  it("says so when the place is unknown, when the service failed and when the answer is the offline fallback", async () => {
    await mount("# Stores\n");
    st.geocodeAnswer = { status: "none", candidates: [] };
    await lookup("Nowhere");
    expect(g.root.textContent).toContain("I do not know that place.");
    st.geocodeAnswer = { status: "failed", candidates: [], reason: "offline" };
    await lookup("Nowhere");
    expect(g.root.textContent).toContain("The place lookup (Photon) cannot be reached right now: No connection.");
    st.geocodeAnswer = { ...FOUND, offline: true, reason: "offline" };
    await lookup("50667");
    expect(g.root.textContent).toContain("Offline: an approximation");
    expect(g.root.querySelector("[data-candidate]")).not.toBeNull();
  });
  it("writes the radius of a chip into the note and shows the drive time", async () => {
    await mount(PLACE);
    expect(g.root.textContent).toContain("15 km: about 20–29 min by car");
    await click('[data-radius="20"]');
    expect(calls.setPlace).toEqual([{ radius: 20 }]);
    expect(g.root.querySelector('[data-radius="20"]')?.getAttribute("aria-checked")).toBe("true");
    expect(g.root.textContent).toContain("20 km: about 26–39 min by car");
  });
  it("says how many stores of earlier places a change of the radius took out of the note", async () => {
    await mount(PLACE);
    expect(g.root.querySelector("[data-near-pruned]")).toBeNull();
    st.pruned = 3;
    await click('[data-radius="20"]');
    expect(g.root.querySelector("[data-near-pruned]")?.textContent).toBe(
      "3 stores of earlier places removed from the note.",
    );
    st.pruned = undefined;
  });
  it("lists the chains that cannot be searched, each with its reason", async () => {
    await mount(PLACE);
    const t = g.root.querySelector(".rz-near-nicht")!.textContent;
    for (const n of ["Netto", "dm", "Rossmann"]) expect(t).toContain(n);
    // EDEKA is picked in its own block (no list of its markets), not listed as "not searched".
    expect(t).not.toContain("EDEKA");
  });
});

describe("OpenStreetMap credit", () => {
  const OSM_ROWS = (chain: string) =>
    `${PLACE}\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| ${chain} | ${chain} Near | Weg 1 | 50.95000, 6.97000 | ${chain === "Globus" ? "ktr/koeln-test" : "77"} | auto |\n`;
  it("stands under the hits of the place lookup", async () => {
    await mount("# Stores\n");
    await lookup("50667");
    expect(g.root.querySelector(".rz-near-treffer")!.textContent).toContain("© OpenStreetMap contributors");
  });
  it("stands under the stops that come from OpenStreetMap data (Aldi Süd, Globus pins), not under others", async () => {
    await mount(OSM_ROWS("Aldi Süd"));
    expect(g.root.querySelector("[data-near-stops]")!.textContent).toContain("© OpenStreetMap contributors");
    await act(() => render(null, g.root));
    await mount(OSM_ROWS("Globus"));
    expect(g.root.querySelector("[data-near-stops]")!.textContent).toContain("© OpenStreetMap contributors");
    await act(() => render(null, g.root));
    await mount(OSM_ROWS("Penny"));
    expect(g.root.querySelector("[data-near-stops]")!.textContent).not.toContain("© OpenStreetMap contributors");
  });
});
