// The real transport of the map tiles (issue #320): `requestUrl` with the headers the loader gives (the plugin's User-Agent). Kept apart from
// src/tileLoader.ts so that the loader, the map and the browser preview import no Obsidian. Whether `requestUrl` really sends the User-Agent is
// checked in the real application by `pnpm e2e:map` (dev/e2e/mapReal.mjs).
import { requestUrl } from "obsidian";
import type { TileFetch } from "./tileLoader";

/** The real transport: `requestUrl` with the headers given, errors as statuses. */
export const obsidianTileFetch: TileFetch = async (url, headers) => {
  const r = await requestUrl({ url, method: "GET", headers, throw: false });
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(r.headers ?? {})) out[k.toLowerCase()] = String(v);
  return { status: r.status, headers: out, body: r.arrayBuffer };
};
