// Entry of the bundle that `pnpm e2e:map` injects into the real Obsidian (the map is not wired into a page yet): it mounts the stores map with the
// real transport (src/tileTransport.ts) and records every tile request and answer. Made-up home in Köln, no real addresses.
import { h, render } from "preact";
import { StoreMapGate, type MapStop } from "../../src/ui/storeMap";
import { obsidianTileFetch } from "../../src/tileTransport";
import type { TileFetch, TileResponse } from "../../src/tileLoader";

const HOME = { lat: 50.9375, lng: 6.9603 };
const STOPS: MapStop[] = [
  { id: "a", chain: "Aldi Süd", name: "Aldi Süd Beispielweg", lat: 50.951, lng: 6.917, used: true },
  { id: "b", chain: "Lidl", name: "Lidl Probeallee", lat: 50.968, lng: 6.981, used: true },
  { id: "c", chain: "Penny", name: "Penny Demostraße", lat: 50.928, lng: 7.04, used: false },
];
export interface Seen {
  url: string;
  sentHeaders: Record<string, string>;
  status: number;
  answerHeaders: Record<string, string>;
  bytes: number;
}
const seen: Seen[] = [];

const recording: TileFetch = async (url, headers) => {
  const r: TileResponse = await obsidianTileFetch(url, headers);
  seen.push({ url, sentHeaders: headers, status: r.status, answerHeaders: r.headers, bytes: r.body.byteLength });
  return r;
};

Object.assign(window, {
  bcMap: {
    seen,
    mount(el: HTMLElement) {
      render(
        h(StoreMapGate, {
          home: HOME,
          radiusKm: 15,
          stops: STOPS,
          route: ["a", "b"],
          roundTrip: true,
          onToggle: () => undefined,
          version: "e2e",
          fetchTile: recording,
          startOpen: true,
        }),
        el,
      );
    },
    /** Sends the loader's headers to a local server that echoes what arrived (the real transport, any address). */
    probe: (url: string, headers: Record<string, string>) => obsidianTileFetch(url, headers).then((r) => r.status),
  },
});
