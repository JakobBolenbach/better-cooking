import { describe, expect, it } from "vitest";
import { fetchLidlOffers, lidl } from "../../src/chains/lidl";
import {
  FetchFailure,
  type BinaryResponse,
  type Market,
  type OfferExtras,
  type TextItem,
} from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { flyerJson, overview, pdfResponse, WEEK1 } from "./lidlFlyerFixtures";
import { producePage } from "./lidlFixtures";

const ORIGIN = "https://endpoints.leaflets.schwarz";
const OVERVIEW = "/v4/overview?client_locale=lidl%2Fde-DE";
const FLYER_SLUG = "aktionsprospekt-30-11-2026-05-12-2026-reg901";
const SLUG0 = "aktionsprospekt-30-11-2026-05-12-2026-nat001";
const MARKET: Market = {
  chain: "lidl",
  id: "DE90001",
  label: "Lidl, Beispielstr. 20, 12345 Musterstadt",
  region: "901",
};
const TODAY = "2026-12-02";
/** What a note says that holds this week's flyer, read by this parser, with 100 offers. */
const HELD = { flyer: FLYER_SLUG, tried: `${FLYER_SLUG}@lidl@1`, offers: 100 };

const flyerPath = (slug: string, region: string) =>
  `/v4/flyer?flyer_identifier=${slug}${region === "0" ? "" : `&region_id=${region}`}&client=lidl`;

function setup(opts: { size?: number; pdf?: BinaryResponse; read?: (d: ArrayBuffer) => Promise<TextItem[][]> } = {}) {
  const fake = fakeGet(
    {
      [OVERVIEW]: overview(WEEK1),
      [flyerPath(FLYER_SLUG, "901")]: flyerJson(FLYER_SLUG, opts.size),
      [flyerPath(SLUG0, "0")]: flyerJson(SLUG0),
    },
    ORIGIN,
  );
  const downloads: string[] = [];
  const stages: string[] = [];
  const seen: ArrayBuffer[] = [];
  const extras: OfferExtras = {
    binary: async (url) => {
      downloads.push(url);
      return opts.pdf ?? pdfResponse(16);
    },
    pdf: async (data) => {
      seen.push(data);
      return opts.read ? opts.read(data) : [producePage()];
    },
    stage: (s) => stages.push(s),
  };
  return { fake, downloads, stages, seen, extras };
}

describe("fetchLidlOffers", () => {
  it("reads overview, flyer JSON and the PDF, parses the text and keeps the flyer's id", async () => {
    const s = setup();
    const out = await fetchLidlOffers(MARKET, s.fake.get, TODAY, s.extras);
    expect(out.status).toBe("ok");
    expect(out.docId).toBe(FLYER_SLUG);
    expect(out.tried).toBe(HELD.tried);
    expect(out.week).toEqual({ from: "2026-11-30", until: "2026-12-05" });
    expect(out.products.map((p) => p.title).sort()).toEqual([
      "Beispiel Lauchzwiebeln",
      "Beispiel Paprika Mix",
      "Fantasie Datteltomaten",
    ]);
    expect(out.dropped).toBe(0);
    expect(out.note).toContain("3 offers kept");
    expect(s.fake.calls.map((c) => c.url)).toEqual([
      `${ORIGIN}${OVERVIEW}`,
      `${ORIGIN}${flyerPath(FLYER_SLUG, "901")}`,
    ]);
    expect(s.downloads).toEqual([`https://assets.leaflets.schwarz/leaflets/pdfs/${FLYER_SLUG}/Aktionsprospekt.pdf`]);
    expect(s.stages).toEqual(["download", "read"]);
    expect(out.urls).toEqual([`${ORIGIN}${OVERVIEW}`, `${ORIGIN}${flyerPath(FLYER_SLUG, "901")}`, s.downloads[0]]);
  });

  it("downloads nothing when the flyer's id is the one the note holds (once per region and week)", async () => {
    const s = setup();
    const out = await fetchLidlOffers(MARKET, s.fake.get, TODAY, { ...s.extras, known: HELD });
    expect(out).toMatchObject({
      status: "ok",
      same: true,
      products: [],
      docId: FLYER_SLUG,
      week: { from: "2026-11-30", until: "2026-12-05" },
    });
    expect(s.downloads).toEqual([]);
    expect(s.fake.calls).toHaveLength(1);
  });

  it("downloads again when the id is another one (a new week)", async () => {
    const s = setup();
    const out = await fetchLidlOffers(MARKET, s.fake.get, TODAY, { ...s.extras, known: { flyer: "last-week" } });
    expect(out.same).toBeUndefined();
    expect(s.downloads).toHaveLength(1);
  });

  it("reads again when the note's flyer came from another parser version, or the note holds no offers of it", async () => {
    const old = setup();
    await fetchLidlOffers(MARKET, old.fake.get, TODAY, {
      ...old.extras,
      known: { ...HELD, tried: `${FLYER_SLUG}@lidl@0` },
    });
    expect(old.downloads).toHaveLength(1);
    const empty = setup();
    const out = await fetchLidlOffers(MARKET, empty.fake.get, TODAY, {
      ...empty.extras,
      known: { ...HELD, offers: 0 },
    });
    expect(empty.downloads).toHaveLength(1);
    expect(out.same).toBeUndefined();
  });

  it("remembers a flyer that was read and not accepted, and does not download it again unless the note holds it", async () => {
    const empty = setup({ read: async () => [[]] });
    const first = await fetchLidlOffers(MARKET, empty.fake.get, TODAY, empty.extras);
    expect(first).toMatchObject({ status: "changed", tried: HELD.tried });
    const broken = setup({ read: async () => Promise.reject(new Error("bad pdf")) });
    expect(await fetchLidlOffers(MARKET, broken.fake.get, TODAY, broken.extras)).toMatchObject({ tried: HELD.tried });
    // the next tap: the note says "tried" and has no such flyer: nothing is downloaded and the user is told how to read it anew
    const again = setup();
    const out = await fetchLidlOffers(MARKET, again.fake.get, TODAY, {
      ...again.extras,
      known: { tried: HELD.tried, offers: 0 },
    });
    expect(again.downloads).toEqual([]);
    expect(out).toMatchObject({ status: "partial", products: [] });
    expect(out.note).toContain("fetch again");
    // another parser version tries again, and so does a forced fetch (`again`: a flyer read before and not accepted is read anew)
    const next = setup();
    await fetchLidlOffers(MARKET, next.fake.get, TODAY, { ...next.extras, known: { tried: `${FLYER_SLUG}@lidl@0` } });
    expect(next.downloads).toHaveLength(1);
    const forced = setup();
    await fetchLidlOffers(MARKET, forced.fake.get, TODAY, {
      ...forced.extras,
      known: { tried: HELD.tried, offers: 0 },
      again: true,
    });
    expect(forced.downloads).toHaveLength(1);
    // but a flyer whose offers the note holds is not read anew, forced or not
    const held = setup();
    const same = await fetchLidlOffers(MARKET, held.fake.get, TODAY, {
      ...held.extras,
      known: { ...HELD, offers: 5 },
      again: true,
    });
    expect(held.downloads).toEqual([]);
    expect(same).toMatchObject({ status: "ok", same: true });
  });

  it("takes the national flyer for a store without an offer region, and says so when the region has no flyer", async () => {
    const s = setup();
    const national = await fetchLidlOffers({ ...MARKET, region: "0" }, s.fake.get, TODAY, s.extras);
    expect(national.docId).toBe(SLUG0);
    expect(national.note).not.toContain("national one is used");
    const s2 = setup();
    const odd = await fetchLidlOffers({ ...MARKET, region: "903" }, s2.fake.get, TODAY, s2.extras);
    expect(odd.docId).toBe(SLUG0);
    expect(odd.note).toContain("national one is used");
  });

  it("reads nothing on a day between two flyers, without rows and with the day the next starts", async () => {
    const s = setup();
    const out = await fetchLidlOffers(MARKET, s.fake.get, "2026-12-06", s.extras);
    expect(out).toMatchObject({ status: "partial", products: [] });
    expect(out.note).toContain("2026-12-07");
    expect(s.downloads).toEqual([]);
  });

  it("is `changed` for a list, a flyer JSON or a file that is not what the parser knows, and never downloads then", async () => {
    const noList = fakeGet({ [OVERVIEW]: "{}" }, ORIGIN);
    const s = setup();
    expect((await fetchLidlOffers(MARKET, noList.get, TODAY, s.extras)).status).toBe("changed");
    const noFile = fakeGet({ [OVERVIEW]: overview(WEEK1), [flyerPath(FLYER_SLUG, "901")]: "{}" }, ORIGIN);
    expect((await fetchLidlOffers(MARKET, noFile.get, TODAY, s.extras)).status).toBe("changed");
    expect(s.downloads).toEqual([]);
    const big = setup({ size: 101 * 1024 * 1024 });
    const out = await fetchLidlOffers(MARKET, big.fake.get, TODAY, big.extras);
    expect(out).toMatchObject({ status: "changed", products: [] });
    expect(big.downloads).toEqual([]);
  });

  it("is `changed` when the file is not there, the text cannot be read, or no offer comes out", async () => {
    const gone = setup({ pdf: pdfResponse(0, 404) });
    expect((await fetchLidlOffers(MARKET, gone.fake.get, TODAY, gone.extras)).status).toBe("changed");
    const broken = setup({ read: async () => Promise.reject(new Error("bad pdf")) });
    expect((await fetchLidlOffers(MARKET, broken.fake.get, TODAY, broken.extras)).status).toBe("changed");
    const empty = setup({ read: async () => [[]] });
    expect((await fetchLidlOffers(MARKET, empty.fake.get, TODAY, empty.extras)).status).toBe("changed");
  });

  it("passes a failure of the download on (a refusal, a cancel, a timeout), and gives the reader no reference back", async () => {
    const s = setup();
    const failing: OfferExtras = { ...s.extras, binary: async () => Promise.reject(new FetchFailure("timeout", "t")) };
    await expect(fetchLidlOffers(MARKET, s.fake.get, TODAY, failing)).rejects.toMatchObject({ kind: "timeout" });
    // the bytes went to the reader exactly once and the outcome holds no buffer
    const ok = setup();
    const out = await fetchLidlOffers(MARKET, ok.fake.get, TODAY, ok.extras);
    expect(ok.seen).toHaveLength(1);
    expect(JSON.stringify(out)).not.toContain("ArrayBuffer");
    expect(Object.values(out).some((v) => v instanceof ArrayBuffer)).toBe(false);
  });

  it("needs a market and the means to read a flyer", async () => {
    const s = setup();
    expect((await fetchLidlOffers(null, s.fake.get, TODAY, s.extras)).status).toBe("error");
    expect((await fetchLidlOffers(MARKET, s.fake.get, TODAY, {})).status).toBe("error");
  });

  it("is a chain that needs a market, is read only on the user's tap and reaches three hosts", () => {
    expect(lidl).toMatchObject({ id: "lidl", needsMarket: true, large: { mb: 70 } });
    expect(lidl.hosts).toEqual(["www.lidl.de", "endpoints.leaflets.schwarz", "assets.leaflets.schwarz"]);
    expect("fetchRegular" in lidl).toBe(false);
  });
});
