// @vitest-environment jsdom
// "Where do you shop?" (#330): edits that do not write, the stops list and the map.
import { describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import type { RadiusResult } from "../src/radiusService";
import { formatCatalog } from "../src/priceCatalogWrite";
import { setLanguage } from "../src/i18n";
import { PLACE, click, edits, flush, g, lookup, mount, report, st, calls } from "./nearHarness";

describe("edits that do not write", () => {
  const AUTO_ROW = `${PLACE}\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny Near | Weg 1 | 50.95000, 6.97000 | 1111 | auto |\n| Aldi Süd | Aldi Süd | | | | auto |\n`;
  const FAILED_SUED = {
    status: "done",
    reports: [report({ id: "aldi-sued", name: "Aldi Süd", status: "failed", reason: "error", inRadius: 0, kept: 0 })],
    requests: 1,
    bytes: 1,
  } as RadiusResult;
  it("sets a chain row that is there but not yes to yes, instead of a dead button", async () => {
    st.confirmed = true;
    await mount(AUTO_ROW);
    st.searchAnswer = FAILED_SUED;
    await click("[data-near-search]");
    await click('[data-add-anyway="aldi-sued"]');
    expect(edits).toEqual([expect.objectContaining({ kind: "stopUse", use: "yes" })]);
    expect(st.text).toContain("| Aldi Süd | Aldi Süd | | | | yes |");
    expect(g.root.querySelector('[data-chain="aldi-sued"]')?.textContent).toContain("added, not on the route");
  });
  it("says so when the note changed between reading and the tap, and writes nothing", async () => {
    await mount(AUTO_ROW);
    st.editAnswer = "notFound";
    await act(async () => {
      g.root.querySelector<HTMLElement>('[data-use="no"]')!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(g.root.querySelector("[data-near-edit-said]")!.textContent).toContain("The note changed in the meantime");
    st.editAnswer = "written";
    await act(async () => {
      g.root.querySelector<HTMLElement>('[data-use="no"]')!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(g.root.querySelector("[data-near-edit-said]")).toBeNull();
  });
  it("makes a repeated failure a new alert, and clears the message when a search starts", async () => {
    await mount(AUTO_ROW);
    st.editAnswer = "notFound";
    const tap = () =>
      act(async () => {
        g.root.querySelector<HTMLElement>('[data-use="no"]')!.click();
        await new Promise((r) => setTimeout(r, 0));
      });
    await tap();
    const first = g.root.querySelector("[data-near-edit-said]");
    await tap();
    const second = g.root.querySelector("[data-near-edit-said]");
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    // One announcing channel: the alert; the polite region stays empty for a failed edit.
    expect(g.root.querySelector('.rz-sr[role="status"]')?.textContent).toBe("");
    st.confirmed = true;
    st.editAnswer = undefined;
    await click("[data-near-search]");
    expect(g.root.querySelector("[data-near-edit-said]")).toBeNull();
  });
  it("says so when the write failed", async () => {
    await mount(AUTO_ROW);
    st.editAnswer = "failed";
    await act(async () => {
      g.root.querySelector<HTMLElement>('[data-use="no"]')!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(g.root.querySelector("[data-near-edit-said]")!.textContent).toContain("could not be written");
  });
  it("keeps the focus on the button that was tapped while the write is on", async () => {
    await mount(AUTO_ROW);
    const btn = g.root.querySelector<HTMLButtonElement>('[data-use="yes"]')!;
    btn.focus();
    await click('[data-use="yes"]');
    expect(document.activeElement).toBe(btn);
    expect(btn.disabled).toBe(false);
  });
});

describe("stops list and map", () => {
  const WITH_STOPS = `${PLACE}\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny Near | Weg 1 | 50.95000, 6.97000 | 1111 | auto |\n| Aldi Nord | Aldi Nord | | | | yes |\n| Lidl | Lidl Far | Weg 9 | 51.80000, 7.90000 | DE90001 | auto |\n`;
  it("shows the stops per chain with distance, marks and the Use toggle", async () => {
    await mount(WITH_STOPS);
    const s = g.root.querySelector("[data-near-stops]")!;
    expect(s.textContent).toContain("Penny Near");
    expect(s.textContent).toMatch(/1[.,]\d km straight line/);
    expect(s.textContent).toContain("not on the route");
    // Lidl Far is `auto` and outside the radius: hidden behind one line (#672).
    expect(s.textContent).not.toContain("Lidl Far");
    const penny = [...s.querySelectorAll("li")].find((li) => li.textContent?.includes("Penny Near"))!;
    expect(penny.querySelector('[data-use="auto"]')?.getAttribute("aria-checked")).toBe("true");
    expect(penny.querySelector('[role="radiogroup"]')?.getAttribute("aria-label")).toBe("Penny Near: use");
  });
  it("opens the stores outside the radius in a block under one line, with the chevron and aria", async () => {
    await mount(WITH_STOPS);
    const line = () => g.root.querySelector<HTMLButtonElement>("[data-hidden-stores]")!;
    expect(line().textContent).toBe("1 store outside the radius hidden");
    const controls = line().getAttribute("aria-controls");
    expect(g.root.querySelector("[data-hidden-block]")).toBeNull();
    await click("[data-hidden-stores]");
    const block = g.root.querySelector("[data-hidden-block]")!;
    expect(block.id).toBe(controls);
    expect(block.textContent).toContain("Lidl Far");
    expect(block.textContent).toContain("outside the radius");
    expect(g.root.querySelector("[data-near-stops] .rz-icon.auf")).not.toBeNull();
    expect(line().getAttribute("aria-expanded")).toBe("true");
    expect(line().textContent).toBe("Hide the stores outside the radius again");
    await click("[data-hidden-stores]");
    expect(g.root.querySelector("[data-near-stops]")!.textContent).not.toContain("Lidl Far");
  });
  it("a row set to yes inside the block stays in the block, the block stays open and the focus stays on the switch", async () => {
    await mount(WITH_STOPS);
    await click("[data-hidden-stores]");
    const far = () =>
      [...g.root.querySelectorAll("[data-hidden-block] li")].find((li) => li.textContent?.includes("Lidl Far"))!;
    const button = far().querySelector<HTMLElement>('[data-use="yes"]')!;
    button.focus();
    await act(async () => {
      button.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(st.text).toContain("yes");
    expect(far()).toBeDefined();
    expect(g.root.querySelector("[data-hidden-stores]")!.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(far().querySelector('[data-use="yes"]'));
    // Shutting the block lets the row go to its place: it is used now, so it is shown above and nothing is hidden.
    await click("[data-hidden-stores]");
    expect(g.root.querySelector("[data-hidden-stores]")).toBeNull();
    expect(g.root.querySelector("[data-near-stops]")!.textContent).toContain("Lidl Far");
  });
  it("names the block as a region by its button, and shows the help instead of the way out when it is open", async () => {
    await mount(
      `${PLACE}\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny Far | Weg 9 | 51.80000, 7.90000 | 1112 | auto |\n`,
    );
    await click("[data-hidden-stores]");
    const block = g.root.querySelector("[data-hidden-block]")!;
    expect(block.getAttribute("role")).toBe("region");
    expect(g.root.querySelector(`#${block.getAttribute("aria-labelledby")}`)!.textContent).toBe(
      "Stores outside the radius",
    );
    expect(g.root.querySelector("[data-none-shown]")).toBeNull();
    expect(g.root.querySelector("[data-near-stops]")!.textContent).toContain("yes: always");
  });
  it("a row edited in this session stays in sight although the edit hides it (#672)", async () => {
    const far = `${PLACE}\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny Near | Weg 1 | 50.95000, 6.97000 | 1111 | auto |\n| Penny | Penny Far | Weg 9 | 51.80000, 7.90000 | 1112 | yes |\n`;
    await mount(far);
    const row = () =>
      [...g.root.querySelectorAll("[data-near-stops] li")].find((li) => li.textContent?.includes("Penny Far"))!;
    await act(async () => {
      row().querySelector<HTMLElement>('[data-use="auto"]')!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(st.text).toContain("| 1112 | auto |");
    expect(row()).toBeDefined();
    expect(g.root.querySelector("[data-hidden-stores]")).toBeNull();
  });
  it("says so, with the way out, when no store lies within the radius", async () => {
    await mount(
      `${PLACE}\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny Far | Weg 9 | 51.80000, 7.90000 | 1112 | auto |\n`,
    );
    const none = g.root.querySelector("[data-none-shown]")!;
    expect(none.textContent).toContain("Search stores nearby");
    expect(g.root.querySelector("[data-near-stops]")!.textContent).not.toContain("yes: always");
    expect(g.root.querySelector("[data-hidden-stores]")!.textContent).toBe("1 store outside the radius hidden");
  });
  it("writes Use of the row that was tapped, through the stores edit", async () => {
    await mount(WITH_STOPS);
    const penny = [...g.root.querySelectorAll("[data-near-stops] li")].find((li) =>
      li.textContent?.includes("Penny Near"),
    )!;
    await act(async () => {
      penny.querySelector<HTMLElement>('[data-use="no"]')!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(edits[0]).toMatchObject({ kind: "stopUse", use: "no" });
    expect(st.text).toContain("| Penny | Penny Near | Weg 1 | 50.95000, 6.97000 | 1111 | no |");
  });
  it("loads no tile before Show map and mounts the map on the tap", async () => {
    await mount(WITH_STOPS);
    expect(g.root.querySelector(".rz-map")).toBeNull();
    expect(calls.tiles).toBe(0);
    await click("[data-map-show]");
    expect(g.root.querySelector(".rz-map")).not.toBeNull();
    await flush();
    expect(g.root.querySelector("[data-map-show]")).toBeNull();
  });
  it("says there are no stores yet, and offers no map without a stop that has a position", async () => {
    await mount(PLACE);
    expect(g.root.querySelector("[data-near-stops]")!.textContent).toContain("No stores yet.");
    expect(g.root.querySelector("[data-map-show]")).toBeNull();
  });
  it("keeps the manual store as the secondary button", async () => {
    await mount("# Stores\n");
    expect(g.root.querySelector('[data-add="store"]')?.textContent).toContain("Other store (prices by hand)");
  });
});

describe("a Lidl stop without a known region (#402)", () => {
  const LIDL = (use: string) =>
    `${PLACE}\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Lidl | Lidl Muster | Weg 9 | 50.95000, 6.97000 | DE90001 | ${use} |\n| Penny | Penny Near | Weg 1 | 50.95000, 6.97000 | 1111 | yes |\n`;
  const note = (regions: { id: string; region: string }[]): string =>
    formatCatalog(
      {
        header: { chain: "lidl", format: "chain", fetched: "2026-12-01T10:00", sources: [], misses: [], regions },
        offers: [],
        regular: [],
      },
      "Lidl",
      "en",
    );
  const hint = () => g.root.querySelector("[data-lidl-region]")?.textContent ?? "";
  it("says in one line that the national flyer is used, and where to pick the store", async () => {
    await mount(LIDL("yes"));
    expect(hint()).toBe(
      "The region of the Lidl store is unknown, so the national flyer is used. If the store is in your radius, run “Search stores nearby” again with Lidl ticked: the flyer of this store’s region is read from then on.",
    );
    expect(g.root.querySelectorAll("[data-lidl-region]")).toHaveLength(1);
  });
  it("says it in German without a dash", async () => {
    setLanguage("de");
    await mount(LIDL("auto"));
    expect(hint()).toContain("Region der Lidl-Filiale ist unbekannt");
    expect(hint()).not.toMatch(/[—–]/);
  });
  it("stays away when the prices note knows the region, when the stop is off, or for another chain", async () => {
    st.catalogs = { lidl: note([{ id: "DE90001", region: "901" }]) };
    await mount(LIDL("yes"));
    expect(hint()).toBe("");
  });
  it("a stop that is switched off asks nothing", async () => {
    await mount(LIDL("no"));
    expect(hint()).toBe("");
  });
  it("is gone once the region is known", async () => {
    await mount(LIDL("yes"));
    expect(hint()).not.toBe("");
    st.catalogs = { lidl: note([{ id: "DE90001", region: "901" }]) };
    await mount(LIDL("yes"));
    expect(hint()).toBe("");
  });
});

describe("the plan's Fix it at a store that is not on the route (#660)", () => {
  const ROWS = `${PLACE}\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny Near | Weg 1 | 50.95000, 6.97000 | 1111 | auto |\n| Penny | Penny Ohne | Weg 2 | | 1112 | auto |\n| Aldi Süd | Aldi Süd | | | | auto |\n`;
  const focused = () => g.root.ownerDocument.activeElement as HTMLElement | null;
  it("scrolls to and focuses the first row of the chain that is not on the route, once", async () => {
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    st.startAtChain = "aldi-sued";
    await mount(ROWS);
    const row = g.root.querySelector('[data-stop-chain="aldi-sued"][data-not-on-route]')!;
    expect(row).not.toBeNull();
    expect(scrolled).toContain(row);
    expect(focused()).toBe(row);
  });
  it("takes the row of the chain that has no position, not another row of it", async () => {
    st.startAtChain = "penny";
    await mount(ROWS);
    const row = g.root.querySelector('[data-stop-chain="penny"][data-not-on-route]')!;
    expect(row.textContent).toContain("Penny Ohne");
    expect(focused()).toBe(row);
  });
  it("falls back to the list of stops for a chain without a row once the note is read", async () => {
    st.startAtChain = "lidl";
    await mount(ROWS);
    expect(focused()).toBe(g.root.querySelector("[data-near-stops]"));
  });
  it("prefers a row of the chain that is not set to no, and takes the one set to no when there is no other", async () => {
    const withNo = `${PLACE}\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny Aus | Weg 3 | | 1113 | no |\n| Penny | Penny Ohne | Weg 2 | | 1112 | auto |\n`;
    st.startAtChain = "penny";
    await mount(withNo);
    expect(focused()?.textContent).toContain("Penny Ohne");
  });
  it("opens the hidden stores for a chain whose rows are all hidden, and focuses its group", async () => {
    Element.prototype.scrollIntoView = function () {};
    const far = `${PLACE}\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny Far | Weg 9 | 51.80000, 7.90000 | 1112 | auto |\n`;
    st.startAtChain = "penny";
    await mount(far);
    expect(g.root.querySelector("[data-hidden-block]")).not.toBeNull();
    expect(focused()).toBe(g.root.querySelector('[data-hidden-block] [data-stop-group="penny"]'));
  });
  it("takes a row set to no when it is the only one of the chain", async () => {
    const onlyNo = `${PLACE}\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Penny | Penny Aus | Weg 3 | | 1113 | no |\n`;
    st.startAtChain = "penny";
    await mount(onlyNo);
    expect(focused()?.textContent).toContain("Penny Aus");
  });
  it("waits for the note while it is not read yet, and then goes to the row (the request is used up only when its target is there)", async () => {
    st.startAtChain = "penny";
    await mount("");
    expect(focused()).toBe(g.root.ownerDocument.body);
    st.text = ROWS;
    await lookup("50667 Köln");
    await click("[data-candidate]");
    expect(focused()?.textContent).toContain("Penny Ohne");
  });
  it("drops a request that is still open when the page is left, so it does not move the focus on a later visit", async () => {
    st.startAtChain = "penny";
    await mount("");
    await click('button[aria-label="Back"]');
    st.text = ROWS;
    await click("[data-reopen]");
    expect(g.root.querySelector('[data-stop-chain="penny"]')).not.toBeNull();
    expect(focused()).toBe(g.root.ownerDocument.body);
  });
  it("does not move the focus without being asked", async () => {
    await mount(ROWS);
    expect(focused()).toBe(g.root.ownerDocument.body);
  });
});
