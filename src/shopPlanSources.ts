// What the plan searched, per chain of the plan, to say it once above "Not in this plan" (#342, ADR 0012): offers only, earlier ("statt") prices, the
// regular catalog searched by name, paused, not fetched yet, no note. Only what the plan has read already (the prices notes and their headers), no
// request and no matching: it says where a gap can lie, never why one line has no price. Pure, no Obsidian. Tested in tests/shopPlanSources.test.ts.

import type { ChainRef } from "./chainKeys";
import { pausedUntil, regularHeld } from "./fetchPlan";
import { readCatalog } from "./fetchedRows";
import type { CatalogHeader } from "./priceCatalogHeader";
import { FETCHED_REFERENCE_ID, REFERENCE_CHAINS } from "./shopReference";

/**
 * One chain of the plan. `regular` says how the chain's normal prices are asked: `none` the chain publishes offers only, `byName` its regular catalog
 * was searched for list items by name (a note holds such rows or misses), `notYet` the chain does that but no fetch has yet, `held` the chain's own
 * host for them refused lately (Aldi Süd).
 */
export interface ChainSources {
  id: string;
  name: string;
  /** No readable prices note: nothing was fetched yet, or the note is damaged. */
  noNote?: true;
  /** Nothing is fetched automatically until this day (a refusal or a changed page). */
  paused?: string;
  regular: "none" | "byName" | "notYet" | "held";
  /** The note holds earlier ("statt") prices of offers. */
  earlier: boolean;
}

export interface PlanSources {
  chains: ChainSources[];
  /** The reference chains that are no chain of the plan and whose note was read: their regular catalog was searched by name for the items no chain prices. */
  reference: string[];
  /** The reference fetch of the setting has nothing to add: its chain (Aldi Nord) is a chain of the plan, or its note was read. */
  referenceCovered: boolean;
}

export interface SourcesInput {
  /** The plan's chain candidates (candidate id to chain). */
  chains: ReadonlyMap<string, ChainRef>;
  /** The text of the prices note per chain id. */
  catalogs: Readonly<Record<string, string | undefined>>;
  headers: Readonly<Record<string, CatalogHeader | undefined>>;
  today?: string;
}

function sourcesOf(ref: ChainRef, input: SourcesInput): ChainSources {
  const { catalog } = readCatalog(input.catalogs[ref.id]);
  const header = input.headers[ref.id];
  const paused = input.today === undefined ? undefined : pausedUntil(header, input.today);
  const held = !!ref.chain && input.today !== undefined && regularHeld(ref.chain, header, input.today);
  const asked = !!catalog && (catalog.regular.some((r) => r.kind === "regular") || catalog.header.misses.length > 0);
  return {
    id: ref.id,
    name: ref.name,
    ...(catalog ? {} : { noNote: true as const }),
    ...(paused ? { paused } : {}),
    regular: !ref.chain?.fetchRegular ? "none" : held ? "held" : asked ? "byName" : "notYet",
    earlier: !!catalog?.regular.some((r) => r.kind === "earlier"),
  };
}

/** The chains of the plan (a chain once) and the reference chains whose notes were read besides them. */
export function planSources(input: SourcesInput): PlanSources {
  const refs = new Map<string, ChainRef>();
  for (const ref of input.chains.values()) if (!refs.has(ref.id)) refs.set(ref.id, ref);
  const read = (id: string): boolean => !!readCatalog(input.catalogs[id]).catalog;
  return {
    chains: [...refs.values()].map((r) => sourcesOf(r, input)),
    reference: REFERENCE_CHAINS.filter((r) => !refs.has(r.id) && read(r.id)).map((r) => r.name),
    referenceCovered: refs.has(FETCHED_REFERENCE_ID) || read(FETCHED_REFERENCE_ID),
  };
}
