// The real transport of the geo requests (issue #325, ADR 0012 D3, D5, D6): `requestUrl` with the plugin's honest User-Agent for Overpass (its
// policy asks for an identifying one) and Obsidian's default for Photon (no rule there). Kept apart from src/geoGet.ts so that the guard and the
// tests import no Obsidian. The checks of the address (host list, https, public address) are those of `createPriceGet`, not of this file.
import { requestUrl } from "obsidian";
import type { Transport } from "./priceFetch";
import { OVERPASS } from "./geoGet";
import { userAgent } from "./tileLoader";

/** One plain GET; only an address on the Overpass host gets the header. Errors come back as statuses, a missing connection rejects. */
export const obsidianGeoTransport =
  (version: string): Transport =>
  async (url) => {
    const headers: Record<string, string> = {};
    if (new URL(url).hostname === OVERPASS) headers["User-Agent"] = userAgent(version);
    const r = await requestUrl({ url, method: "GET", headers, throw: false });
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(r.headers ?? {})) out[k.toLowerCase()] = String(v);
    let text = "";
    try {
      text = r.text;
    } catch {
      /* not text: an empty body is read as an answer that has nothing */
    }
    return { status: r.status, text, headers: out, bytes: r.arrayBuffer?.byteLength ?? 0 };
  };
