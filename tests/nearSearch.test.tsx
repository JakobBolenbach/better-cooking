// @vitest-environment jsdom
// "Where do you shop?" (#330): the search, its notice and its result.
import { describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import { PLACE, calls, click, edits, g, lookup, mount, st } from "./nearHarness";

describe("search", () => {
  it("needs a place first and sends nothing", async () => {
    await mount("# Stores\n");
    await click("[data-near-search]");
    expect(calls.search).toEqual([]);
    expect(g.root.textContent).toContain("Pick your place first.");
  });
  it("shows the notice once per device before the first search, then searches", async () => {
    await mount(PLACE);
    await click("[data-near-search]");
    expect(calls.search).toEqual([]);
    const notice = g.root.querySelector("[data-near-notice]")!;
    expect(notice.textContent).toContain("photon.komoot.io");
    expect(notice.textContent).toContain("overpass-api.de");
    expect(notice.textContent).toContain("www.penny.de");
    await click("[data-near-yes]");
    expect(st.confirmed).toBe(true);
    expect(calls.search).toEqual([
      {
        home: { lat: 50.94, lng: 6.96 },
        radius: 15,
        chains: ["aldi-nord", "aldi-sued", "penny", "kaufland", "globus", "fristo", "lidl"],
        place: { text: "50667 Köln" },
      },
    ]);
    expect(g.root.querySelector("[data-near-notice]")).toBeNull();
  });
  it("names the servers the search asks, not those of the price fetch", async () => {
    await mount(PLACE);
    for (const n of ["Aldi Nord", "Aldi Süd", "Globus", "Fristo", "Lidl", "Penny"])
      await act(() =>
        [...g.root.querySelectorAll<HTMLInputElement>('.rz-near input[type="checkbox"]')]
          .find((i) => i.parentElement?.textContent?.trim() === n)!
          .click(),
      );
    await click("[data-near-search]");
    const hosts = g.root.querySelector("[data-near-notice]")!.textContent;
    for (const h of ["filiale.kaufland.de", "www.penny.de", "www.aldi-nord.de", "www.fristo.de"])
      expect(hosts).toContain(h);
    for (const h of ["photon.komoot.io", "overpass-api.de", "leaflets.schwarz", "aldi-sued.de"])
      expect(hosts).not.toContain(h);
  });
  it("does not show the notice again once it was st.confirmed", async () => {
    st.confirmed = true;
    await mount(PLACE);
    await click("[data-near-search]");
    expect(calls.search).toHaveLength(1);
    expect(g.root.querySelector("[data-near-notice]")).toBeNull();
  });
  it("searches only the ticked chains", async () => {
    st.confirmed = true;
    await mount(PLACE);
    for (const n of ["Aldi Nord", "Aldi Süd", "Kaufland", "Globus", "Fristo", "Lidl"])
      await act(() =>
        [...g.root.querySelectorAll<HTMLInputElement>('.rz-near input[type="checkbox"]')]
          .find((i) => i.parentElement?.textContent?.trim() === n)!
          .click(),
      );
    await click("[data-near-search]");
    expect(calls.search).toEqual([
      { home: { lat: 50.94, lng: 6.96 }, radius: 15, chains: ["penny"], place: { text: "50667 Köln" } },
    ]);
  });
  it("is off while prices are being fetched", async () => {
    st.fetching = true;
    await mount(PLACE);
    const btn = g.root.querySelector<HTMLButtonElement>("[data-near-search]")!;
    expect(btn.getAttribute("aria-disabled")).toBe("true");
    expect(g.root.textContent).toContain("Prices are being fetched.");
    st.confirmed = true;
    await click("[data-near-search]");
    expect(calls.search).toEqual([]);
  });
  it("locks the place hits and the radius chips while a search runs, and drops the hits of an earlier lookup", async () => {
    st.confirmed = true;
    await mount("# Stores\n");
    await lookup("50667");
    expect(g.root.querySelectorAll("[data-candidate]")).toHaveLength(1);
    await click("[data-candidate]");
    await lookup("50667");
    let open!: () => void;
    st.searchGate = new Promise<void>((r) => (open = r));
    const hit = g.root.querySelector("[data-candidate]");
    expect(hit).not.toBeNull();
    await click("[data-near-search]");
    expect(g.root.querySelector("[data-candidate]")).toBeNull();
    expect(g.root.querySelector('[data-radius="20"]')!.getAttribute("aria-disabled")).toBe("true");
    await click('[data-radius="20"]');
    expect(calls.setPlace).toHaveLength(1);
    await act(async () => {
      open();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(g.root.querySelector('[data-radius="20"]')!.getAttribute("aria-disabled")).toBe("false");
  });
  it("shows the result per chain and the counts of the merge", async () => {
    st.confirmed = true;
    await mount(PLACE);
    await click("[data-near-search]");
    const r = g.root.querySelector("[data-near-result]")!;
    expect(r.querySelector('[data-chain="penny"]')?.textContent).toContain("1 found");
    expect(r.querySelector('[data-chain="aldi-nord"]')?.textContent).toContain("Aldi Nord");
    expect(r.textContent).toContain("Not searched.");
    expect(r.textContent).toContain("The site refuses the request.");
    expect(r.querySelector('[data-chain="rewe"]')).toBeNull();
    expect(r.querySelector("[data-near-merge]")?.textContent).toContain("New: 1, removed: 0, kept: 0.");
  });
  it("says apart that stores of earlier places were removed, also for a chain the search did not read", async () => {
    st.confirmed = true;
    const head = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
    await mount(
      PLACE.replace("radius: 15\n", 'radius: 15\nstops-search:\n  - "kaufland|DE1234"\n') +
        `\n## Branches\n\n${head}| Kaufland | Kaufland Weit | | 53.55000, 10.00000 | DE1234 | auto |\n`,
    );
    await click("[data-near-search]");
    const m = g.root.querySelector("[data-near-merge]")!.textContent;
    expect(m).toContain("1 store of an earlier place removed from the note.");
    expect(m).toContain("removed: 0");
    expect(st.text).not.toContain("Kaufland Weit");
  });
  it("adds a chain anyway as a stop without position and then says so", async () => {
    st.confirmed = true;
    await mount(PLACE);
    await click("[data-near-search]");
    await click('[data-add-anyway="globus"]');
    expect(edits).toEqual([{ kind: "addChainStop", chain: "globus" }]);
    expect(st.text).toContain("| Globus | Globus |");
    expect(g.root.querySelector('[data-chain="globus"]')?.textContent).toContain("added, not on the route");
  });
});
