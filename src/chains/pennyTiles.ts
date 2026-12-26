// Penny, reading the REST tiles of the categories (issue #238, ADR 0012; parsers in pennyRest.ts): one request per category, at most
// `MAX_TILE_REQUESTS`. A category that cannot be read (a 404, an answer that is no tile list, an answer over the size cap) is skipped and
// the others are still read; the run is `partial` with one note. A refusal or a bug ends the run; a lost connection, a timeout, the run's
// limit or a cancel end the tile reading (and the rest of the run) but keep what was read. Tests: tests/chains/penny.test.ts.

import { failedOutcome } from "../fetchStatus";
import { parseTiles, type PennyTile } from "./pennyRest";
import { FetchFailure, type ChainOutcome, type Gap, type Get } from "./types";

export interface TileRun {
  tiles: Map<string, PennyTile>;
  /** Set when something is missing: the run is `partial` with this note. */
  note?: string;
  /** With `note`: why. */
  gap?: Gap;
  /** Set when the run must end without rows (a refusal, a bug). */
  failed?: ChainOutcome;
  /** Set when reading ended early (connection, timeout, limit, cancel): the rest of the run (next week's page) is not started. */
  stopped?: boolean;
}

const SKIPPED = "Penny: the prices of some categories could not be read.";

export async function readTiles(
  get: Get,
  origin: string,
  categoryPath: (category: string) => string,
  categories: string[],
  urls: string[],
  /** Requests the caller makes after the tiles (next week's page): they count into what the bar says is still to come. */
  afterwards = 0,
): Promise<TileRun> {
  const tiles = new Map<string, PennyTile>();
  let note: string | undefined;
  for (const [i, category] of categories.entries()) {
    const url = `${origin}${categoryPath(category)}`;
    try {
      urls.push(url);
      const res = await get(url, { ahead: categories.length - 1 - i + afterwards });
      const read = res.status === 200 ? parseTiles(res.text, category) : null;
      if (!read) {
        note = SKIPPED;
        continue;
      }
      for (const [k, v] of read) tiles.set(k, v);
    } catch (e) {
      // An answer over the size cap is one category's problem; every other failure of `get` ends the work (types.ts).
      if (e instanceof FetchFailure && e.kind === "tooLarge") {
        note = SKIPPED;
        continue;
      }
      const f = failedOutcome(e, urls);
      if (f.status === "blocked" || f.status === "error") return { tiles, failed: f };
      return {
        tiles,
        stopped: true,
        gap: f.gap ?? "connection",
        note: `Penny: ${f.note ?? SKIPPED} Some prices are missing.`,
      };
    }
  }
  return { tiles, ...(note ? { note, gap: "unreadable" } : {}) };
}
