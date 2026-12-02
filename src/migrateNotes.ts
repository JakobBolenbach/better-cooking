// The notes part of the migration to prices per chain (issue #327, ADR 0012 D15): the notes per store of one chain merge into the one note of the
// chain. Regular and earlier rows by Id with the newest Seen winning, misses and unlisted markets as a union with the newest day per key, the
// offers (and what belongs to them: fetch time, week, flyer, baseline, market, region) from the note with the newest fetch. The attempt is the most
// recent one of all notes, except that a running 7-day pause is kept: a refusal of yesterday is not forgotten by a merge, so the attempt of the
// note whose pause lasts longest wins while any pause runs. A damaged note of ours (marker, broken body) is not skipped: its regular rows that are
// valid on their own are rescued and what cannot be rescued is named. Nothing is dropped silently: rows beyond the limit of a note are counted.
// The note at the chain's own path is a source and the target at once (rewritten in place, never trashed); a note at that path without the marker
// is never touched and blocks only that chain's merge. Pure, no Obsidian, no network (today is passed in). Tested in tests/migrateNotes.test.ts.

import type { ChainSource } from "./chains/types";
import type { SectionRegion } from "./migrateStores";
import { mergeRegions, type RegionEntry } from "./chainRegions";
import { baseOf, chainOfOldNote, leftPaths, noteKind, type OldNote } from "./chainNotes";
import { pausedUntil } from "./fetchPlan";
import {
  newestById,
  parseCatalog,
  salvageRegular,
  type CatalogHeader,
  type PriceCatalog,
  type RegularRow,
} from "./priceCatalog";
import { MAX_LEFT, MAX_UNLISTED } from "./priceCatalogHeader";
import { MAX_MISSES } from "./priceCatalogCells";
import { formatCatalog } from "./priceCatalogWrite";

/** One note that goes into a merge. */
export interface MergeSource {
  path: string;
  /** `ok`: read whole; `damaged`: the regular rows that are valid on their own were rescued. */
  state: "ok" | "damaged";
  catalog: PriceCatalog;
  /** Damaged: why the note is unreadable, the rows rescued, and what cannot be (offers, misses, the week). */
  problem?: string;
  rescued?: number;
}

/** One chain's merge, ready to write. */
export interface ChainMerge {
  chain: ChainSource;
  /** The path of the chain's note (the file that is there, else the new one). */
  target: string;
  /** The old notes that go in, and the note of the new kind at the target that also goes in (not trashed). */
  sources: MergeSource[];
  /** The target is one of the old notes: it is rewritten in place and never trashed. */
  inPlace: boolean;
  /** The old notes to trash once the merged note is written and read back (the target itself never). */
  trash: string[];
  catalog: PriceCatalog;
  /** Rows of the merge that the writer cannot keep (beyond the limit of a note, the oldest regular rows go; rows that do not read back): counted, so the dialog says it. */
  dropped: number;
  /** Old notes the migration listed earlier and could not trash (retried, not merged again). */
  retry: string[];
  /** The text of the chain's note at the target as the plan saw it ("" for none), and of every old note that goes in: the run writes only on top of the same texts. */
  basis: { target: string; old: Record<string, string> };
  /** The regions of the Stores note's sections that go into this merge (they are not in any note). */
  regions: RegionEntry[];
  /** Nothing of the old notes is merged: only the regions of the sections are written into the chain's note. */
  regionsOnly?: boolean;
}

/** A chain whose merge is not done, and why. */
export interface BlockedMerge {
  chain: ChainSource;
  path: string;
  why: "foreign" | "unreadable";
}

export interface NotesMigration {
  merges: ChainMerge[];
  blocked: BlockedMerge[];
  /** Old notes whose chain cannot be told: not touched. */
  unassigned: string[];
}

const emptyHeader = (chain: string): CatalogHeader => ({ chain, sources: [], misses: [] });

/** An old note as a merge source: read whole, or damaged with its rescued rows. */
export function sourceOf(note: OldNote, chain: ChainSource): MergeSource {
  const read = parseCatalog(note.text);
  if (read.ok) return { path: note.path, state: "ok", catalog: read.catalog };
  const regular = salvageRegular(note.text);
  return {
    path: note.path,
    state: "damaged",
    problem: read.problem,
    rescued: regular.length,
    catalog: { header: emptyHeader(chain.id), offers: [], regular },
  };
}

const stamp = (c: PriceCatalog): string => c.header.fetched ?? "";

/** The newest entry per key (the later day wins), at most `max` of them, the newest kept. */
function newestDays<T extends { day: string }>(items: readonly T[], key: (t: T) => string, max: number): T[] {
  const best = new Map<string, T>();
  for (const it of items) {
    const old = best.get(key(it));
    if (!old || it.day >= old.day) best.set(key(it), it);
  }
  return [...best.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-max);
}

/** The attempt of the merged note: the most recent, but a running pause (the one that lasts longest) wins while any runs. */
function mergedAttempt(sources: readonly MergeSource[], today: string): CatalogHeader["attempt"] {
  const headers = sources.map((s) => s.catalog.header).filter((h) => h.attempt);
  const paused = headers
    .map((h) => ({ h, until: pausedUntil(h, today) }))
    .filter((x): x is { h: CatalogHeader; until: string } => !!x.until)
    .sort((a, b) => b.until.localeCompare(a.until));
  if (paused.length) return paused[0].h.attempt;
  return headers.reduce<CatalogHeader | undefined>(
    (best, h) => (!best?.attempt || (h.attempt && h.attempt.day > best.attempt.day) ? h : best),
    undefined,
  )?.attempt;
}

/** The entries of the sections for one chain, without the chain id. */
const entriesOf = (xs: readonly SectionRegion[], chainId: string): RegionEntry[] =>
  xs
    .filter((r) => r.chainId === chainId)
    .map(({ id, region, nextRegion }) => ({ id, region, ...(nextRegion ? { nextRegion } : {}) }));

/** The regions of the markets: the sections' first, then the notes' own lists and their fetched markets, the note fetched last winning per market id. */
function regionsOf(sources: readonly MergeSource[], sectionRegions: readonly RegionEntry[]): RegionEntry[] {
  const oldestFirst = [...sources].sort((a, b) => stamp(a.catalog).localeCompare(stamp(b.catalog)));
  return oldestFirst.reduce(
    (acc, { catalog: { header: h } }) => {
      const own =
        h.market && h.region
          ? [{ id: h.market, region: h.region, ...(h.nextRegion ? { nextRegion: h.nextRegion } : {}) }]
          : [];
      return mergeRegions(acc, [...(h.regions ?? []), ...own]);
    },
    mergeRegions(
      [],
      sectionRegions.map(({ id, region, nextRegion }) => ({ id, region, ...(nextRegion ? { nextRegion } : {}) })),
    ),
  );
}

/** The merged catalog of the sources of one chain (see the head). `left` are the paths the chain note lists already. */
export function mergeCatalogs(
  chain: ChainSource,
  sources: readonly MergeSource[],
  today: string,
  left: readonly string[],
  sectionRegions: readonly RegionEntry[] = [],
): PriceCatalog {
  // The note with the newest fetch gives the offers and everything that belongs to them; without any fetch, the one with the most recent attempt.
  const lead = [...sources].sort(
    (a, b) =>
      stamp(b.catalog).localeCompare(stamp(a.catalog)) ||
      (b.catalog.header.attempt?.day ?? "").localeCompare(a.catalog.header.attempt?.day ?? ""),
  )[0];
  const h = lead.catalog.header;
  const regular: RegularRow[] = newestById(sources.flatMap((s) => s.catalog.regular));
  const misses = newestDays(
    sources.flatMap((s) => s.catalog.header.misses),
    (m) => m.key,
    MAX_MISSES,
  );
  // A note of the beta whose last attempt found its market gone ("unlisted", #297) is an entry for that market, as the new notes keep it (D14).
  const gone = sources.flatMap((s) => {
    const { attempt, market } = s.catalog.header;
    return attempt?.result === "unlisted" && market ? [{ id: market, day: attempt.day }] : [];
  });
  const unlisted = newestDays(
    [...sources.flatMap((s) => s.catalog.header.unlisted ?? []), ...gone],
    (u) => u.id,
    MAX_UNLISTED,
  );
  const regions = regionsOf(sources, sectionRegions);
  const attempt = mergedAttempt(sources, today);
  const header: CatalogHeader = {
    chain: chain.id,
    format: "chain",
    ...(h.market ? { market: h.market } : {}),
    ...(h.region ? { region: h.region } : {}),
    ...(h.nextRegion ? { nextRegion: h.nextRegion } : {}),
    ...(h.fetched ? { fetched: h.fetched } : {}),
    ...(h.week ? { week: h.week } : {}),
    ...(h.preview ? { preview: h.preview } : {}),
    ...(attempt ? { attempt } : {}),
    ...(h.flyer ? { flyer: h.flyer } : {}),
    ...(h.tried ? { tried: h.tried } : {}),
    ...(h.dropped !== undefined ? { dropped: h.dropped } : {}),
    ...(h.baseline !== undefined ? { baseline: h.baseline } : {}),
    sources: h.sources,
    ...(h.parser ? { parser: h.parser } : {}),
    misses,
    ...(unlisted.length ? { unlisted } : {}),
    ...(left.length ? { migratedLeft: left.slice(-MAX_LEFT) } : {}),
    ...(regions.length ? { regions } : {}),
  };
  return { header, offers: lead.catalog.offers, regular };
}

const lower = (s: string): string => s.toLowerCase();

/** How many rows of the catalog do not read back from the note the writer makes of it (a note holds at most MAX_ROWS rows). */
function droppedBy(chain: ChainSource, catalog: PriceCatalog): number {
  const back = parseCatalog(formatCatalog(catalog, chain.name, "en"));
  const kept = back.ok ? back.catalog.offers.length + back.catalog.regular.length : 0;
  return Math.max(0, catalog.offers.length + catalog.regular.length - kept);
}

/**
 * The merges of a prices folder. `old` are the notes per store (marker, no format line), `chains` the notes of the chains by chain id (any text:
 * the plan decides what it is), `targets` the path of each chain's note (the file that is there, else the new one). A chain whose note at the target
 * is not the plugin's is blocked; one whose note at the target is of the new kind goes into the merge as a source that is not trashed.
 */
export function planNotes(
  old: readonly OldNote[],
  chains: Readonly<Record<string, string | undefined>>,
  targets: (chain: ChainSource) => string,
  chainOf: (id: string) => ChainSource | undefined,
  today: string,
  sectionRegions: readonly SectionRegion[] = [],
): NotesMigration {
  const out: NotesMigration = { merges: [], blocked: [], unassigned: [] };
  const groups = new Map<string, OldNote[]>();
  for (const note of old) {
    const id = chainOfOldNote(note.text, baseOf(note.path));
    if (!id || !chainOf(id)) out.unassigned.push(note.path);
    else groups.set(id, [...(groups.get(id) ?? []), note]);
  }
  for (const [id, notes] of groups) {
    const chain = chainOf(id)!;
    const target = targets(chain);
    const text = chains[id];
    const kind = noteKind(text);
    const here = notes.some((n) => lower(n.path) === lower(target));
    if (kind === "foreign") {
      out.blocked.push({ chain, path: target, why: "foreign" });
      continue;
    }
    const left = leftPaths(text);
    const regions = entriesOf(sectionRegions, id);
    // Notes listed as left earlier were merged already: they are only trashed again, never merged twice.
    // A listed note that holds more than the chain's note (a beta device wrote into it since) is a source again, not a note to trash.
    const retry = notes.filter((n) => left.some((p) => lower(p) === lower(n.path)) && covered(n, text, today));
    const fresh = notes.filter((n) => !retry.includes(n));
    if (!fresh.length) {
      if (retry.length) out.merges.push(retryOnly(chain, target, retry, text, regions, today));
      continue;
    }
    const sources = fresh.map((n) => sourceOf(n, chain));
    // The chain's note of the new kind at the target (a fetch or an earlier migration wrote it) is merged in and rewritten, never trashed.
    const existing = kind === "chain" && !here ? parseCatalog(text ?? "") : undefined;
    if (kind === "chain" && !here && !existing?.ok) {
      // A damaged note of the new kind: its regular rows are rescued like an old one's.
      sources.push(sourceOf({ path: target, text: text ?? "" }, chain));
    } else if (existing?.ok) sources.push({ path: target, state: "ok", catalog: existing.catalog });
    const keepLeft = left.filter((p) => !fresh.some((n) => lower(n.path) === lower(p)));
    const trash = fresh.map((n) => n.path).filter((p) => lower(p) !== lower(target));
    const listed = [...new Set([...keepLeft, ...trash])];
    const catalog = mergeCatalogs(chain, sources, today, listed, regions);
    const dropped = droppedBy(chain, catalog);
    out.merges.push({
      chain,
      target,
      sources,
      inPlace: here,
      trash,
      catalog,
      dropped,
      retry: retry.map((n) => n.path),
      basis: { target: text ?? "", old: Object.fromEntries([...fresh, ...retry].map((n) => [n.path, n.text])) },
      regions,
    });
  }
  const only = regionsOnlyMerges(chains, new Set(groups.keys()), sectionRegions, targets, chainOf, today);
  out.merges.push(...only.merges);
  out.blocked.push(...only.blocked);
  return out;
}

/**
 * A chain whose notes need no merge, but whose sections name regions the chain's note lacks: only the regions are written into its note. A chain
 * whose note at the target is a foreign one or damaged cannot take them: it is blocked (named in the dialog, and the Stores note waits for it).
 */
function regionsOnlyMerges(
  chains: Readonly<Record<string, string | undefined>>,
  skip: ReadonlySet<string>,
  sectionRegions: readonly SectionRegion[],
  targets: (chain: ChainSource) => string,
  chainOf: (id: string) => ChainSource | undefined,
  today: string,
): { merges: ChainMerge[]; blocked: BlockedMerge[] } {
  const out: ChainMerge[] = [];
  const blocked: BlockedMerge[] = [];
  for (const id of new Set(sectionRegions.map((r) => r.chainId))) {
    const chain = chainOf(id);
    if (!chain || skip.has(id)) continue;
    const target = targets(chain);
    const text = chains[id];
    const kind = noteKind(text);
    if (kind === "foreign") {
      blocked.push({ chain, path: target, why: "foreign" });
      continue;
    }
    if (kind === "old") continue;
    const read = parseCatalog(text ?? "");
    if (kind === "chain" && !read.ok) {
      blocked.push({ chain, path: target, why: "unreadable" });
      continue;
    }
    const base = read.ok ? read.catalog : { header: emptyHeader(chain.id), offers: [], regular: [] };
    const regions = entriesOf(sectionRegions, id);
    const has = (r: RegionEntry) => base.header.regions?.some((x) => x.id === r.id);
    if (regions.every(has)) continue;
    const sources: MergeSource[] = read.ok ? [{ path: target, state: "ok", catalog: read.catalog }] : [];
    const catalog = read.ok
      ? mergeCatalogs(chain, sources, today, leftPaths(text), regions)
      : { ...base, header: { ...base.header, format: "chain" as const, regions: mergeRegions([], regions) } };
    out.push({
      chain,
      target,
      sources,
      inPlace: false,
      trash: [],
      catalog,
      dropped: 0,
      retry: [],
      basis: { target: text ?? "", old: {} },
      regions,
      regionsOnly: true,
    });
  }
  return { merges: out, blocked };
}

/**
 * A merge that only tries again to trash notes that an earlier migration listed as left. Regions of the sections that the chain's note lacks are
 * written into it on the way (`regionsOnly`), so the sections can lose their region lines afterwards.
 */
function retryOnly(
  chain: ChainSource,
  target: string,
  retry: readonly OldNote[],
  text: string | undefined,
  regions: readonly RegionEntry[],
  today: string,
): ChainMerge {
  const read = parseCatalog(text ?? "");
  const base = read.ok ? read.catalog : { header: emptyHeader(chain.id), offers: [], regular: [] };
  const lacking = read.ok && regions.some((r) => !base.header.regions?.some((x) => x.id === r.id));
  const sources: MergeSource[] = lacking ? [{ path: target, state: "ok", catalog: base }] : [];
  return {
    chain,
    target,
    sources,
    inPlace: false,
    trash: [],
    catalog: lacking ? mergeCatalogs(chain, sources, today, leftPaths(text), [...regions]) : base,
    dropped: 0,
    retry: retry.map((n) => n.path),
    basis: { target: text ?? "", old: Object.fromEntries(retry.map((n) => [n.path, n.text])) },
    regions: lacking ? [...regions] : [],
    ...(lacking ? { regionsOnly: true } : {}),
  };
}

/**
 * Is everything a listed old note says in the chain's note already: then it was merged, and only the trash is left. That is its regular rows, its
 * misses and unlisted markets (by day), its attempt and a pause that still runs, and its offers (by the day they were fetched): a newer pause or
 * newer offers that a beta device wrote into the old note since are not in the chain's note, so the note is merged again, not trashed.
 */
function covered(note: OldNote, chainText: string | undefined, today: string): boolean {
  const old = parseCatalog(note.text);
  const now = parseCatalog(chainText ?? "");
  if (!old.ok || !now.ok) return false;
  const seen = new Map(now.catalog.regular.map((r) => [r.id, r.seen]));
  const newer = (a: { key: string; day: string }[], b: { key: string; day: string }[]) => {
    const days = new Map(b.map((m) => [m.key, m.day]));
    return a.every((m) => days.has(m.key) && (days.get(m.key) ?? "") >= m.day);
  };
  const oh = old.catalog.header;
  const nh = now.catalog.header;
  const untilOld = pausedUntil(oh, today);
  return (
    old.catalog.regular.every((r) => seen.has(r.id) && (seen.get(r.id) ?? "") >= r.seen) &&
    newer(oh.misses, nh.misses) &&
    newer(
      (oh.unlisted ?? []).map((u) => ({ key: u.id, day: u.day })),
      (nh.unlisted ?? []).map((u) => ({ key: u.id, day: u.day })),
    ) &&
    (oh.attempt?.day ?? "") <= (nh.attempt?.day ?? "") &&
    // A running pause of the old note counts only when it is newer than the chain note's attempt: a newer attempt there (an ok one) ends it.
    (!untilOld || (nh.attempt?.day ?? "") > (oh.attempt?.day ?? "") || (pausedUntil(nh, today) ?? "") >= untilOld) &&
    (!old.catalog.offers.length || (nh.fetched ?? "") >= (oh.fetched ?? ""))
  );
}
