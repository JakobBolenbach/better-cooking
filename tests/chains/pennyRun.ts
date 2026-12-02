// Shared setup of the Penny run tests: the market, the paths and a table with a normal week.
import type { Market } from "../../src/chains/types";
import { NORMAL, NORMAL_TILES, offersPage, tilesJson } from "./pennyFixtures";

export const ORIGIN = "https://www.penny.de";
export const MARKET: Market = {
  chain: "penny",
  id: "100001",
  label: "Penny Test",
  zip: "50668",
  town: "Köln",
  region: "99Z-01-01",
};
export const TODAY = "2026-12-02";
export const PAGE_PATH = "/angebote/2026-49/99Z-01-01";
export const tilePath = (c: string): string => `/.rest/offers/by-category/2026-49/${c}?region=99Z-01-01`;

/** A table with the normal week: page, the tiles of the categories with app offers, and next week not published. */
export function normalTable(): Record<string, string> {
  return {
    [PAGE_PATH]: offersPage(NORMAL),
    [tilePath("top-angebote")]: tilesJson(NORMAL_TILES["top-angebote"]),
    [tilePath("obst-und-gemuese")]: tilesJson(NORMAL_TILES["obst-und-gemuese"]),
    [tilePath("getraenke")]: tilesJson(NORMAL_TILES["getraenke"]),
  };
}
