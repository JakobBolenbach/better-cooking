// A self-written overview and flyer JSON in the shape of the real ones (invented ids, slugs and sizes).
import type { BinaryResponse } from "../../src/chains/types";

export interface FxFlyer {
  name?: string;
  slug: string;
  from: string;
  until: string;
  regions: { type: string; code: string }[];
}

const flyer = (f: FxFlyer) => ({
  id: `id-${f.slug}`,
  name: f.name ?? "Aktionsprospekt",
  flyerJson: `https://endpoints.leaflets.schwarz/v4/flyer?version=4&flyer_identifier=${f.slug}&client=lidl`,
  pdfUrl: `https://assets.leaflets.schwarz/leaflets/pdfs/${f.slug}/ignored.pdf`,
  offerStartDate: f.from,
  offerEndDate: f.until,
  regions: f.regions,
  enableDownload: false,
});

export const overview = (flyers: FxFlyer[]): string =>
  JSON.stringify({
    isRegionalized: true,
    categories: [
      { name: "Filial-Angebote", subcategories: [{ name: "Unsere Aktionsprospekte", flyers: flyers.map(flyer) }] },
    ],
  });

export const NATIONAL = { type: "national", code: "0" };
export const region = (...codes: string[]) => codes.map((code) => ({ type: "offer_region", code }));

export const WEEK1: FxFlyer[] = [
  {
    slug: "aktionsprospekt-30-11-2026-05-12-2026-nat001",
    from: "2026-11-30",
    until: "2026-12-05",
    regions: [NATIONAL],
  },
  {
    slug: "aktionsprospekt-30-11-2026-05-12-2026-reg901",
    from: "2026-11-30",
    until: "2026-12-05",
    regions: region("904", "905", "901"),
  },
  {
    slug: "aktionsprospekt-07-12-2026-12-12-2026-reg105",
    from: "2026-12-07",
    until: "2026-12-12",
    regions: region("901"),
  },
  {
    slug: "spielwarenmagazin-2026",
    name: "Spielwarenmagazin",
    from: "2026-10-19",
    until: "2026-12-24",
    regions: [NATIONAL],
  },
];

/** The flyer JSON; `size` null leaves `fileSize` out (a flyer that states none). */
export const flyerJson = (slug: string, size: number | null = 69_645_589): string =>
  JSON.stringify({
    flyer: {
      pdfUrl: `https://assets.leaflets.schwarz/leaflets/pdfs/${slug}/Aktionsprospekt.pdf`,
      ...(size === null ? {} : { fileSize: size }),
      enableDownload: false,
    },
  });

export const pdfResponse = (bytes = 8, status = 200): BinaryResponse => ({
  status,
  headers: {},
  data: new ArrayBuffer(bytes),
  bytes,
});
