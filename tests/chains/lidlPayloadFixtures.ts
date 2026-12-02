// Self-written Lidl store data in devalue's flat form (one array, values are indexes into it), with invented stores and addresses.
export function flatten(root: unknown): string {
  const out: unknown[] = [];
  const add = (v: unknown): number => {
    const i = out.length;
    out.push(null);
    if (Array.isArray(v)) out[i] = v.map(add);
    else if (v && typeof v === "object") out[i] = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, add(x)]));
    else out[i] = v;
    return i;
  };
  add(root);
  return JSON.stringify(out);
}

export interface FxStore {
  id: string;
  zip: string;
  city: string;
  street?: string;
  region?: number | null;
  lat?: number;
  lon?: number;
  status?: string;
}

const store = (s: FxStore, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  objectNumber: s.id,
  objectType: "STORE",
  storeName: s.city,
  address: {
    streetName: s.street ?? "Beispielweg 1",
    streetNumber: null,
    city: s.city,
    zip: s.zip,
    ...(s.lat !== undefined ? { longitude: s.lon, latitude: s.lat } : {}),
  },
  status: { name: s.status ?? "open" },
  marketingData: {
    offerRegion: s.region === undefined ? 901 : s.region,
    offerRegionName: "Beispielstadt",
    zone: "DE1",
  },
  ...extra,
});

/** A town payload: the town's own stores (with coordinates) and, below each, the nearby stores (without). */
export function townPayload(own: FxStore[], nearby: FxStore[] = []): string {
  return flatten({
    data: { key: own.map((s) => store(s, { nearbyStores: nearby.map((n) => store(n)) })) },
    prerenderedAt: 1,
  });
}

export const MUSTERSTADT: FxStore[] = [
  { id: "DE90001", zip: "12345", city: "Musterstadt", street: "Beispielstr. 20", lat: 50.937512, lon: 6.960304 },
  { id: "DE90002", zip: "12345", city: "Musterstadt", street: "Probeweg 23", lat: 50.941002, lon: 6.951508 },
];
export const NEARBY: FxStore[] = [
  { id: "DE90003", zip: "12346", city: "Neudorf", street: "Hauptstr. 5" },
  { id: "DE90004", zip: "12347", city: "Hinterbach", street: "Stadtwall 19", region: null },
  { id: "DE90005", zip: "12348", city: "Altdorf", street: "Wiesenweg 11", status: "permanently_closed" },
];

export const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?><urlset>
<url><loc>https://www.lidl.de/s/</loc></url>
<url><loc>https://www.lidl.de/s/de-DE/filialen/</loc></url>
<url><loc>https://www.lidl.de/s/de-DE/filialen/musterstadt/</loc></url>
<url><loc>https://www.lidl.de/s/de-DE/filialen/musterstadt-nord/</loc></url>
<url><loc>https://www.lidl.de/s/de-DE/filialen/koeln/</loc></url>
<url><loc>https://www.lidl.de/s/de-DE/filialen/musterstadt/beispielstr-20/</loc></url>
<url><loc>https://www.lidl.de/s/de-DE/filialen/BAD/</loc></url>
<url><loc>https://www.lidl.de/s/de-DE/filialen/a.b/</loc></url>
</urlset>`;

export const townPage = (build = "bid_test_1"): string =>
  `<html><script>window.__NUXT__={}</script><link rel="preload" href="/s/de-DE/filialen/x/_payload.json?_b=${build}" as="fetch"></html>`;
