// What the plan searched, per chain of the plan, to say it once above "Not in this plan" (#342, ADR 0012): offers only, earlier ("statt") prices, the
// regular catalog searched by name, paused, not fetched yet, no note, a damaged note. Only what the plan has read already (the prices notes and their headers), no
// request and no matching: it says where a gap can lie, never why one line has no price. Pure, no Obsidian. Tested in tests/shopPlanSources.test.ts.

import type { ChainRef } from "./chainKeys";
import { pausedUntil, regularHeld } from "./fetchPlan";
import { readCatalog } from "./fetchedRows";
import type { CatalogHeader } from "./priceCatalogHeader";
import type { PriceCatalog } from "./priceCatalog";
import { FETCHED_REFERENCE_ID, REFERENCE_CHAINS } from "./shopReference";

/**
 * One chain of the plan. `regular` says how the chain's normal prices are asked: `none` the chain publishes offers only, `byName` its regular catalog
 * was searched for list items by name (a note holds such rows or misses), `notYet` the chain does that but no fetch has yet, `held` the chain's own
 * host for them refused lately (Aldi Süd), `wide` the chain is a candidate by rule 3 only (no stop in use): only its offers are asked, never the regular part.
 */
export interface ChainSources {
  id: string;
  name: string;
  /** No prices note: nothing was fetched yet. */
  noNote?: true;
  /** The prices note exists but cannot be read; "Fetch prices" rewrites it. */
  damaged?: true;
  /** Nothing is fetched automatically until this day (a refusal or a changed page). */
  paused?: string;
  regular: "none" | "byName" | "notYet" | "held" | "wide";
  /** The note holds earlier ("statt") prices of offers. */
  earlier: boolean;
}

export interface PlanSources {
  chains: ChainSources[];
  /** The reference chains that are no chain of the plan and whose note was read: their regular catalog was searched by name for the items no chain prices. */
  reference: string[];
  /** The reference fetch of the setting has nothing to add: its chain (Aldi Nord) is a chain in use, or its note holds regular rows or misses (it was asked). */
  referenceCovered: boolean;
  /** Not covered, and the reference chain's note says nothing is fetched automatically until this day. */
  referencePaused?: string;
}

export interface SourcesInput {
  /** The plan's chain candidates (candidate id to chain). */
  chains: ReadonlyMap<string, ChainRef>;
  /** The text of the prices note per chain id. */
  catalogs: Readonly<Record<string, string | undefined>>;
  headers: Readonly<Record<string, CatalogHeader | undefined>>;
  /** The ids of the chains of the plan that have no stop in use (rule 3 only): their run asks for offers, not for regular prices. */
  wide?: ReadonlySet<string>;
  today?: string;
}

/** The note was asked for regular prices: it holds regular rows or misses (what `referenceSources` needs too). */
const askedOf = (catalog: PriceCatalog | undefined): boolean =>
  !!catalog && (catalog.regular.some((r) => r.kind === "regular") || catalog.header.misses.length > 0);

function sourcesOf(ref: ChainRef, input: SourcesInput): ChainSources {
  const { catalog, state } = readCatalog(input.catalogs[ref.id]);
  const damaged = state?.state === "damaged";
  const header = input.headers[ref.id];
  const paused = input.today === undefined || damaged ? undefined : pausedUntil(header, input.today);
  const held = !!ref.chain && input.today !== undefined && regularHeld(ref.chain, header, input.today);
  const asked = askedOf(catalog);
  return {
    id: ref.id,
    name: ref.name,
    ...(damaged ? { damaged: true as const } : catalog ? {} : { noNote: true as const }),
    ...(paused ? { paused } : {}),
    regular: !ref.chain?.fetchRegular
      ? "none"
      : input.wide?.has(ref.id)
        ? "wide"
        : held
          ? "held"
          : asked
            ? "byName"
            : "notYet",
    earlier: !!catalog?.regular.some((r) => r.kind === "earlier"),
  };
}

/**
 * The chains of the plan (a chain once) and the reference chains besides them. A reference chain is named when its note was asked for regular rows and it is no
 * chain in use: a `wide` one (rule 3 only) is not in use, its note holds the rows the reference run wrote (src/fetchReference.ts `referenceTarget`).
 */
export function planSources(input: SourcesInput): PlanSources {
  const refs = new Map<string, ChainRef>();
  for (const ref of input.chains.values()) if (!refs.has(ref.id)) refs.set(ref.id, ref);
  const inUse = (id: string): boolean => refs.has(id) && !input.wide?.has(id);
  const asked = (id: string): boolean => askedOf(readCatalog(input.catalogs[id]).catalog);
  const covered = inUse(FETCHED_REFERENCE_ID) || asked(FETCHED_REFERENCE_ID);
  const paused =
    covered || input.today === undefined ? undefined : pausedUntil(input.headers[FETCHED_REFERENCE_ID], input.today);
  return {
    chains: [...refs.values()].map((r) => sourcesOf(r, input)),
    reference: REFERENCE_CHAINS.filter((r) => !inUse(r.id) && asked(r.id)).map((r) => r.name),
    referenceCovered: covered,
    ...(paused ? { referencePaused: paused } : {}),
  };
}
