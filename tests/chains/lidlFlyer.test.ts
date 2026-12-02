import { describe, expect, it } from "vitest";
import { flyerUrl, parseFlyerFile, parseOverview, pickFlyer } from "../../src/chains/lidlFlyer";
import { flyerJson, NATIONAL, overview, region, WEEK1 } from "./lidlFlyerFixtures";

describe("parseOverview", () => {
  it("reads the weekly flyers with their days and regions, and leaves other brochures out", () => {
    const e = parseOverview(overview(WEEK1));
    expect(e?.map((x) => x.slug)).toEqual([
      "aktionsprospekt-30-11-2026-05-12-2026-nat001",
      "aktionsprospekt-30-11-2026-05-12-2026-reg901",
      "aktionsprospekt-07-12-2026-12-12-2026-reg105",
    ]);
    expect(e?.[1]).toMatchObject({
      from: "2026-11-30",
      until: "2026-12-05",
      regions: ["904", "905", "901"],
      national: false,
    });
    expect(e?.[0].national).toBe(true);
  });
  it("gives null for a text that is no overview and skips entries with bad slugs, days or regions", () => {
    expect(parseOverview("nope")).toBeNull();
    expect(parseOverview("{}")).toBeNull();
    const bad = overview([
      { slug: "Bad Slug!", from: "2026-11-30", until: "2026-12-05", regions: [NATIONAL] },
      { slug: "ok-slug", from: "2026-12-05", until: "2026-11-30", regions: [NATIONAL] },
      { slug: "ok-slug-2", from: "2026-13-30", until: "2026-12-05", regions: [NATIONAL] },
      { slug: "ok-slug-3", from: "2026-11-30", until: "2026-12-05", regions: [{ type: "offer_region", code: "<x>" }] },
    ]);
    expect(parseOverview(bad)?.map((x) => x.slug)).toEqual(["ok-slug-3"]);
    expect(parseOverview(bad)?.[0].regions).toEqual([]);
  });
  it("refuses a flyer address on another host", () => {
    const text = overview(WEEK1).replace(/endpoints\.leaflets\.schwarz/g, "evil.example");
    expect(parseOverview(text)).toEqual([]);
  });
});

describe("pickFlyer", () => {
  const entries = parseOverview(overview(WEEK1)) ?? [];
  it("takes the flyer of the region for the current week only", () => {
    const pick = pickFlyer(entries, "901", "2026-12-02");
    expect(pick).toMatchObject({ kind: "flyer", fallback: false });
    expect(pick.kind === "flyer" && pick.entry.slug).toBe("aktionsprospekt-30-11-2026-05-12-2026-reg901");
    const next = pickFlyer(entries, "901", "2026-12-08");
    expect(next.kind === "flyer" && next.entry.slug).toBe("aktionsprospekt-07-12-2026-12-12-2026-reg105");
  });
  it("takes the national flyer for region 0, and as a fallback when the region has none", () => {
    expect(pickFlyer(entries, "0", "2026-12-02")).toMatchObject({ kind: "flyer", fallback: false });
    const fb = pickFlyer(entries, "903", "2026-12-02");
    expect(fb).toMatchObject({ kind: "flyer", fallback: true });
    expect(fb.kind === "flyer" && fb.entry.national).toBe(true);
  });
  it("finds none on a Sunday between two weeks, and says when the next one starts", () => {
    expect(pickFlyer(entries, "901", "2026-12-06")).toEqual({ kind: "none", next: "2026-12-07" });
    expect(pickFlyer(entries, "901", "2027-03-01")).toEqual({ kind: "none" });
  });
  it("does not take a region flyer for another region", () => {
    const only =
      parseOverview(overview([{ slug: "a-1", from: "2026-11-30", until: "2026-12-05", regions: region("902") }])) ?? [];
    expect(pickFlyer(only, "11", "2026-12-02")).toEqual({ kind: "none", next: undefined } as never);
  });
});

describe("flyer addresses", () => {
  it("builds the flyer address from a fixed host and path", () => {
    expect(flyerUrl("aktionsprospekt-x", "901")).toBe(
      "https://endpoints.leaflets.schwarz/v4/flyer?flyer_identifier=aktionsprospekt-x&region_id=901&client=lidl",
    );
    expect(flyerUrl("aktionsprospekt-x", "0")).toBe(
      "https://endpoints.leaflets.schwarz/v4/flyer?flyer_identifier=aktionsprospekt-x&client=lidl",
    );
  });
  it("reads the PDF a flyer names, only where Lidl's flyers lie", () => {
    expect(parseFlyerFile(flyerJson("abc", 100))).toEqual({
      pdfUrl: "https://assets.leaflets.schwarz/leaflets/pdfs/abc/Aktionsprospekt.pdf",
      size: 100,
    });
    expect(parseFlyerFile(JSON.stringify({ flyer: { pdfUrl: "https://evil.example/x.pdf" } }))).toBeNull();
    expect(
      parseFlyerFile(
        JSON.stringify({ flyer: { pdfUrl: "https://assets.leaflets.schwarz/leaflets/pdfs/../../x.pdf" } }),
      ),
    ).toBeNull();
    expect(
      parseFlyerFile(JSON.stringify({ flyer: { pdfUrl: "http://assets.leaflets.schwarz/leaflets/pdfs/a.pdf" } })),
    ).toBeNull();
    expect(parseFlyerFile("x")).toBeNull();
    expect(parseFlyerFile(flyerJson("abc", -1))?.size).toBeUndefined();
  });
});
