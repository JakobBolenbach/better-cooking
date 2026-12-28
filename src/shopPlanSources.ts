// What the plan searched, per chain of the plan, to say it once above "Not in this plan" (#342, ADR 0012): offers only, earlier ("statt") prices, the
// regular catalog searched by name, paused, not fetched yet, no note, a damaged note, and whether "Fetch prices" can ask the chain at all. Only what the plan has
// read already (the prices notes and their headers) and the fetch's own targets (src/chainUse.ts), no request and no matching: it says where a gap can lie, never
// why one line has no price. Pure, no Obsidian. Tested in tests/shopPlanSources.test.ts.

import type { ChainRef } from "./chainKeys";
import { noteKind } from "./chainNotes";
import type { ChainTarget } from "./chainUse";
import { lidlRegionUnknown } from "./chainRegions";
import { pausedUntil, regularHeld } from "./fetchPlan";
import { readCatalog } from "./fetchedRows";
import type { CatalogHeader } from "./priceCatalogHeader";
import type { PriceCatalog } from "./priceCatalog";
import { FETCHED_REFERENCE_ID, REFERENCE_CHAINS } from "./shopReference";
import { priceUsable } from "./shopPrices";
import { ownValue } from "./ownKeys";

/**
 * One chain of the plan. `fetch` says whether "Fetch prices" can ask the chain: `ready`, `blocked` (a chain in use that is skipped: no market, its markets gone,
 * not built, a note per store of the beta in the way, a text that is no prices note at its path), or `notTarget` (a candidate by rule 3 that the fetch does not
 * ask, as it needs a market: only the note it has is read). `regular` says how the chain's normal prices are asked: `none` the chain publishes offers only,
 * `byName` its regular catalog was searched for list items by name (its note holds such rows or misses), `notYet` the chain does that but no fetch has yet,
 * `held` the chain's own host for them refused lately (Aldi Süd), `wide` the chain is a fetch target by rule 3 only (no stop in use): only its offers are asked,
 * `unknown` the fetch does not ask the chain and its note holds none.
 */
export interface ChainSources {
  id: string;
  name: string;
  fetch: "ready" | "blocked" | "notTarget";
  /** No prices note: nothing was fetched yet. */
  noNote?: true;
  /** The prices note exists but cannot be read; "Fetch prices" rewrites it (where the chain is `ready`). */
  damaged?: true;
  /** The chain has no offers page (REWE): its note holds regular prices, and the offers of the fetch day at most. */
  noOffers?: true;
  /** A chain without an offers page: its note holds an offer row that is still valid today (REWE writes the lower price of the fetch day as one, never an earlier price). */
  dayOffers?: boolean;
  /** Lidl only: the representative market has no offer region, so the run reads the national flyer (#402, ADR 0012 "One chain, one flyer"). */
  regionUnknown?: true;
  /** The text at the note's path is no prices note: nothing is written there. */
  foreign?: true;
  /** Nothing is fetched automatically until this day (a refusal or a changed page); the button asks all the same. */
  paused?: string;
  regular: "none" | "byName" | "notYet" | "held" | "wide" | "unknown";
  /** The note holds earlier ("statt") prices of offers. */
  earlier: boolean;
  /**
   * What the readable note of a fetch holds today (#719): a price that counts (`current`), only offers that start later (`coming`, from the first
   * day of them), only offers that are over (`ended`), or nothing (`empty`). Unset: no note, one that cannot be read or was never fetched, or no day.
   */
  stock?: { state: "current" | "ended" | "empty" } | { state: "coming"; from: string };
}

export interface PlanSources {
  chains: ChainSources[];
  /** The reference chains that are no chain of the plan and whose note was read: their regular catalog was searched by name for the items no chain prices. */
  reference: string[];
  /** The reference fetch of the setting has nothing to add: its chain (Aldi Nord) is a chain in use. */
  referenceInUse: boolean;
  /** The reference chain's note holds regular rows or misses (it was asked). */
  referenceAsked: boolean;
  /** The reference chain's note (readable), to see which items are still due; unset: no note, or one the plan cannot read. */
  referenceNote?: PriceCatalog;
  /** The reference chain's note is one nothing is written to (a foreign text, a note per store of the beta): the fetch skips it. */
  referenceBlocked: boolean;
  /** Not in use, and the reference chain's note says nothing is fetched automatically until this day. */
  referencePaused?: string;
}

export interface SourcesInput {
  /** The plan's chain candidates (candidate id to chain). */
  chains: ReadonlyMap<string, ChainRef>;
  /** The text of the prices note per chain id. */
  catalogs: Readonly<Record<string, string | undefined>>;
  headers: Readonly<Record<string, CatalogHeader | undefined>>;
  /** What a run fetches (src/chainUse.ts `chainTargets`): a chain with `wide` is a candidate by rule 3 only, its run asks for offers, not for regular prices. */
  targets: readonly ChainTarget[];
  today?: string;
}

/** The note was asked for regular prices: it holds regular rows or misses (what `referenceSources` needs too). */
const askedOf = (catalog: PriceCatalog | undefined): boolean =>
  !!catalog && (catalog.regular.some((r) => r.kind === "regular") || catalog.header.misses.length > 0);

/** A text at the note's path that a fetch writes nothing to: not a prices note, or a note per store of the beta. */
const writtenNot = (text: string | undefined): boolean => ["foreign", "old"].includes(noteKind(text));

function fetchOf(target: ChainTarget | undefined, text: string | undefined): ChainSources["fetch"] {
  if (!target) return "notTarget";
  if (target.status !== "ready" || writtenNot(text)) return "blocked";
  return "ready";
}

function stockOf(catalog: PriceCatalog, today: string): ChainSources["stock"] {
  if (catalog.regular.length || catalog.offers.some((o) => priceUsable(o, today))) return { state: "current" };
  const from = catalog.offers
    .map((o) => o.from)
    .filter((day) => day > today)
    .sort()[0];
  if (from) return { state: "coming", from };
  if (catalog.offers.length) return { state: "ended" };
  return catalog.header.fetched ? { state: "empty" } : undefined;
}

function sourcesOf(ref: ChainRef, input: SourcesInput): ChainSources {
  const text = ownValue(input.catalogs, ref.id);
  const { catalog, state } = readCatalog(text);
  const damaged = state?.state === "damaged";
  const target = input.targets.find((t) => t.id === ref.id);
  const header = ownValue(input.headers, ref.id);
  const paused = input.today === undefined || damaged ? undefined : pausedUntil(header, input.today);
  const held = !!ref.chain && input.today !== undefined && regularHeld(ref.chain, header, input.today);
  const asked = askedOf(catalog);
  const stock = catalog && input.today !== undefined ? stockOf(catalog, input.today) : undefined;
  const regular: ChainSources["regular"] = !ref.chain?.fetchRegular
    ? "none"
    : !target
      ? asked
        ? "byName"
        : "unknown"
      : target.wide
        ? asked
          ? "byName"
          : "wide"
        : held
          ? "held"
          : asked
            ? "byName"
            : "notYet";
  return {
    id: ref.id,
    name: ref.name,
    fetch: fetchOf(target, text),
    ...(ref.chain?.noOffers
      ? { noOffers: true as const, dayOffers: !!catalog?.offers.some((o) => !input.today || o.until >= input.today) }
      : {}),
    ...(ref.id === "lidl" && lidlRegionUnknown(target) ? { regionUnknown: true as const } : {}),
    ...(damaged ? { damaged: true as const } : {}),
    ...(!damaged && !catalog
      ? noteKind(text) === "foreign"
        ? { foreign: true as const }
        : { noNote: true as const }
      : {}),
    ...(paused ? { paused } : {}),
    regular,
    earlier: !!catalog?.regular.some((r) => r.kind === "earlier"),
    ...(stock ? { stock } : {}),
  };
}

/**
 * The chains of the plan (a chain once) and the reference chains besides them. A reference chain is named when its note was asked for regular rows and it is no
 * chain in use: a `wide` one (rule 3 only) is not in use, its note holds the rows the reference run wrote (src/fetchReference.ts `referenceTarget`).
 */
export function planSources(input: SourcesInput): PlanSources {
  const refs = new Map<string, ChainRef>();
  for (const ref of input.chains.values()) if (!refs.has(ref.id)) refs.set(ref.id, ref);
  const inUse = (id: string): boolean => input.targets.some((t) => t.id === id && !t.wide);
  const asked = (id: string): boolean => askedOf(readCatalog(ownValue(input.catalogs, id)).catalog);
  const own = input.catalogs[FETCHED_REFERENCE_ID];
  const referenceInUse = inUse(FETCHED_REFERENCE_ID);
  const note = readCatalog(own).catalog;
  const paused =
    referenceInUse || input.today === undefined
      ? undefined
      : pausedUntil(input.headers[FETCHED_REFERENCE_ID], input.today);
  return {
    chains: [...refs.values()].map((r) => sourcesOf(r, input)),
    reference: REFERENCE_CHAINS.filter((r) => !inUse(r.id) && asked(r.id)).map((r) => r.name),
    referenceInUse,
    referenceAsked: asked(FETCHED_REFERENCE_ID),
    ...(note ? { referenceNote: note } : {}),
    referenceBlocked: writtenNot(own),
    ...(paused ? { referencePaused: paused } : {}),
  };
}
