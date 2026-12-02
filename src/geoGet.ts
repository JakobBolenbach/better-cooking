// The guarded fetch of the geo hosts (issue #325, ADR 0012 D3, D5 "Request limits"): Photon and Overpass, nothing else. It is a `createPriceGet`
// (src/priceFetch.ts) with an allowlist of exactly these two hosts, https only, public addresses only, one request at a time with the pause per
// host, a timeout, a size cap, a small request limit and byte budget. It takes the shared `HostPace` of the request gate (src/requestGate.ts), so a
// geocode never runs next to a request of the fetch run to the same host and the pause holds across both. Pure apart from the transport,
// which is injectable (the real one is src/geoTransport.ts). Tests: tests/geoGet.test.ts.

import { PHOTON_HOST } from "./geocode";
import type { HostPace } from "./hostPace";
import { createPriceGet, type Clock, type PriceGet, type Transport } from "./priceFetch";

export const OVERPASS = "overpass-api.de";
/** The allowlist of the geo requests. */
export const GEO_HOSTS: readonly string[] = [PHOTON_HOST, OVERPASS];
/** One geocode, up to `MAX_GLOBUS_PINS` pins and one Overpass query and some room: a run never sends more than this. */
export const GEO_MAX_REQUESTS = 12;
export const GEO_BUDGET_BYTES = 2 * 1024 * 1024;

export function createGeoGet(transport: Transport, pace?: HostPace, clock?: Clock): PriceGet {
  return createPriceGet(
    { hosts: GEO_HOSTS, maxBytes: GEO_BUDGET_BYTES, maxRequests: GEO_MAX_REQUESTS, maxResponseBytes: GEO_BUDGET_BYTES },
    { transport, ...(pace ? { pace } : {}), ...(clock ? { clock } : {}) },
  );
}
