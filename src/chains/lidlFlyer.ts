// Lidl, which flyer (issue #238, ADR 0012 "fetched prices"): the overview JSON lists the flyers (`/v4/overview`), each with its offer days and the
// regions it is for (`offer_region` codes, or `national` code 0); the flyer JSON (`/v4/flyer`) names the PDF. Only the weekly "Aktionsprospekt" of the
// current week is used, the one for the store's offer region, else the national one. The slug is the flyer's id (the note remembers it). The
// address of the flyer JSON is built from fixed hosts and a path with the checked slug. The address of the PDF is taken from the flyer JSON (`pdfUrl`) and is
// accepted only when it matches `https://assets.leaflets.schwarz/leaflets/pdfs/<path>.pdf` and contains no ".."; the transport checks the host again. Pure. Tests:
// tests/chains/lidlFlyer.test.ts.

import { asRecord, isoDay } from "./common";

export const OVERVIEW_URL = "https://endpoints.leaflets.schwarz/v4/overview?client_locale=lidl%2Fde-DE";
const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;
const PDF_URL = /^https:\/\/assets\.leaflets\.schwarz\/leaflets\/pdfs\/[A-Za-z0-9._/-]{1,200}\.pdf$/;
const MAX_FLYERS = 200;

export interface FlyerEntry {
  slug: string;
  from: string;
  until: string;
  /** Region codes the flyer is for ("901"); `national` for the one for everybody (code 0). */
  regions: string[];
  national: boolean;
}

/** The weekly flyers of the overview text; null when it is not an overview (the site changed). */
export function parseOverview(text: string): FlyerEntry[] | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const categories = asRecord(data)?.categories;
  if (!Array.isArray(categories)) return null;
  const out: FlyerEntry[] = [];
  for (const cat of categories) {
    const subs = asRecord(cat)?.subcategories;
    for (const sub of Array.isArray(subs) ? subs : []) {
      const flyers = asRecord(sub)?.flyers;
      for (const f of (Array.isArray(flyers) ? flyers : []).slice(0, MAX_FLYERS)) {
        const e = entryOf(f);
        if (e) out.push(e);
      }
    }
  }
  return out;
}

function entryOf(value: unknown): FlyerEntry | undefined {
  const f = asRecord(value);
  if (!f || typeof f.name !== "string" || !/^aktionsprospekt/i.test(f.name.trim())) return undefined;
  const link = typeof f.flyerJson === "string" ? f.flyerJson : "";
  const slug = (() => {
    try {
      const u = new URL(link);
      return u.hostname === "endpoints.leaflets.schwarz" ? (u.searchParams.get("flyer_identifier") ?? "") : "";
    } catch {
      return "";
    }
  })();
  const from = isoDay(f.offerStartDate);
  const until = isoDay(f.offerEndDate);
  if (!SLUG.test(slug) || !from || !until || from > until || !Array.isArray(f.regions)) return undefined;
  const regions: string[] = [];
  let national = false;
  for (const r of f.regions) {
    const rec = asRecord(r);
    const code = typeof rec?.code === "string" ? rec.code : "";
    if (rec?.type === "national") national = true;
    else if (rec?.type === "offer_region" && /^\d{1,3}$/.test(code)) regions.push(String(Number(code)));
  }
  return { slug, from, until, regions, national };
}

export type Pick =
  | {
      kind: "flyer";
      entry: FlyerEntry;
      /** The region has no flyer this week: the national one is used. */ fallback: boolean;
    }
  /** No flyer covers today; the next one starts on this day (or none is listed). */
  | { kind: "none"; next?: string };

/** The flyer of the current week for a region ("0": national). */
export function pickFlyer(entries: FlyerEntry[], region: string, today: string): Pick {
  const current = entries.filter((e) => e.from <= today && today <= e.until);
  const own = region === "0" ? current.find((e) => e.national) : current.find((e) => e.regions.includes(region));
  if (own) return { kind: "flyer", entry: own, fallback: false };
  const national = current.find((e) => e.national);
  if (national) return { kind: "flyer", entry: national, fallback: true };
  const next = entries
    .map((e) => e.from)
    .filter((d) => d > today)
    .sort()[0];
  return { kind: "none", ...(next ? { next } : {}) };
}

/**
 * The offer week a flyer slug names ("aktionsprospekt-30-11-2026-05-12-2026-reg901": 30.11. to 05.12.2026), so that the bar knows which week a flyer of
 * the note belongs to without a request; undefined for a slug of another shape or with impossible days.
 */
export function slugWeek(slug: string): { from: string; until: string } | undefined {
  const m = /-(\d{2})-(\d{2})-(\d{4})-(\d{2})-(\d{2})-(\d{4})(?:-|$)/.exec(slug);
  if (!m) return undefined;
  const from = isoDay(`${m[3]}-${m[2]}-${m[1]}`);
  const until = isoDay(`${m[6]}-${m[5]}-${m[4]}`);
  return from && until && from <= until ? { from, until } : undefined;
}

/** The address of a flyer's JSON: a fixed host and path, the slug (checked) and the region. */
export const flyerUrl = (slug: string, region: string): string =>
  `https://endpoints.leaflets.schwarz/v4/flyer?flyer_identifier=${slug}${region !== "0" ? `&region_id=${region}` : ""}&client=lidl`;

export interface FlyerFile {
  pdfUrl: string;
  /** The size the flyer states, in bytes; undefined when it does not. */
  size?: number;
}

/** The PDF a flyer's JSON names; null when it names none that lies where Lidl's flyers lie. */
export function parseFlyerFile(text: string): FlyerFile | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const f = asRecord(asRecord(data)?.flyer);
  const url = typeof f?.pdfUrl === "string" ? f.pdfUrl : "";
  if (!PDF_URL.test(url) || url.includes("..")) return null;
  const size =
    typeof f?.fileSize === "number" && Number.isFinite(f.fileSize) && f.fileSize > 0 ? f.fileSize : undefined;
  return { pdfUrl: url, ...(size !== undefined ? { size } : {}) };
}
