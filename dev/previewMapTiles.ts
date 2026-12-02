// Placeholder map tiles for the preview (?karte=1): no network. Each tile is a small SVG, drawn to PNG, in neutral colours with a grid line along its edges,
// a few made-up lines and its own number, so that pan and zoom can be judged without a request to OpenStreetMap. They are no map data.
import type { TileFetch, TileResponse } from "../src/tileLoader";

function hash(z: number, x: number, y: number): () => number {
  let s = (z * 73856093) ^ (x * 19349663) ^ (y * 83492791);
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function placeholderTile(z: number, x: number, y: number): string {
  const r = hash(z, x, y);
  const lines = Array.from({ length: 4 }, () => {
    const [x1, y1, x2, y2] = [r(), r(), r(), r()].map((v) => Math.round(v * 256));
    return `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="#fbfaf7" stroke-width="${3 + Math.round(r() * 3)}" stroke-linecap="round" fill="none"/>`;
  }).join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">` +
    `<rect width="256" height="256" fill="#e6e1d6"/>${lines}` +
    `<rect x="0.5" y="0.5" width="255" height="255" fill="none" stroke="#b9b2a3" stroke-width="1"/>` +
    `<text x="8" y="18" font-family="sans-serif" font-size="11" fill="#7a7466">placeholder ${z}/${x}/${y}</text></svg>`
  );
}

/** The loader takes only PNG (ADR 0012), so the placeholder is drawn on a canvas and handed over as PNG bytes. */
async function toPng(svg: string): Promise<ArrayBuffer> {
  const address = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = address;
    await img.decode();
    const canvas = new OffscreenCanvas(256, 256);
    canvas.getContext("2d")!.drawImage(img, 0, 0, 256, 256);
    return await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer();
  } finally {
    URL.revokeObjectURL(address);
  }
}

/** A tile transport that answers with placeholders (after a short pause, like a network). */
export const placeholderFetch: TileFetch = async (url): Promise<TileResponse> => {
  const m = /\/(\d+)\/(\d+)\/(\d+)\.png$/.exec(url);
  if (!m) return { status: 404, headers: {}, body: new ArrayBuffer(0) };
  await new Promise((r) => window.setTimeout(r, 40));
  const svg = placeholderTile(Number(m[1]), Number(m[2]), Number(m[3]));
  return {
    status: 200,
    headers: { "content-type": "image/png", "cache-control": "max-age=3600" },
    body: await toPng(svg),
  };
};
