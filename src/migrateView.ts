// What the dialog of the switch to prices per chain says (issue #327, ADR 0012 D15): the plan as headed lists of plain lines, in the language of the
// page. Everything that comes from a note (store names, paths, product names) is shown as text, the UI never builds markup from it. Pure, no Obsidian.
// Tested in tests/migrateView.test.ts.

import { trIn, type Lang } from "./i18n";
import type { MigrationPlan } from "./migratePlan";
import { MAX_ROWS } from "./priceCatalog";
import { USE_WORDS } from "./stops";

export interface MigrateSection {
  head: string;
  lines: string[];
}

const join = (xs: readonly string[]): string => xs.join(", ");

const PROBLEMS = {
  format: "migrateProblemFormat",
  foreign: "migrateProblemForeign",
  header: "migrateProblemHeader",
  sections: "migrateProblemSections",
  table: "migrateProblemTable",
  row: "migrateProblemRow",
  ids: "migrateProblemIds",
  counts: "migrateProblemCounts",
  week: "migrateProblemWeek",
  size: "migrateProblemSize",
} as const;

/** The reason a note is unreadable, in words (the code of `parseCatalog` for a reason this list does not know). */
const problemText = (problem: string | undefined, lang: Lang): string =>
  problem && problem in PROBLEMS ? trIn(lang, PROBLEMS[problem as keyof typeof PROBLEMS]) : (problem ?? "");

/** The sections of the dialog; a section without lines is left out. */
export function migrateSections(plan: MigrationPlan, lang: Lang): MigrateSection[] {
  const t = (key: Parameters<typeof trIn>[1], vars?: Record<string, string | number>) => trIn(lang, key, vars);
  const out: MigrateSection[] = [];
  const stops = plan.stores.added.map((s) =>
    s.id
      ? t("migrateStop", { name: s.name, chain: s.chain, id: s.id, use: USE_WORDS[lang][s.use] })
      : t("migrateStopNoId", { name: s.name, chain: s.chain, use: USE_WORDS[lang][s.use] }),
  );
  if (plan.stores.kept.length) stops.push(t("migrateStopsKept", { names: join(plan.stores.kept) }));
  if (plan.stores.aliased.length) stops.push(t("migrateStopsAliased", { names: join(plan.stores.aliased) }));
  const national = plan.stores.added.filter((s) => s.use === "auto");
  if (national.length) stops.push(t("migrateStopsAuto", { names: join(national.map((s) => s.name)) }));
  if (stops.length) out.push({ head: t("migrateStopsHead"), lines: stops });
  const sections = plan.stores.sections.map((s) =>
    t(s.gone ? "migrateSectionGone" : "migrateSectionKept", { name: s.name }),
  );
  if (plan.stores.unconverted.length) sections.push(t("migrateUnconverted", { names: join(plan.stores.unconverted) }));
  if (sections.length) out.push({ head: t("migrateSectionsHead"), lines: sections });
  const notes: string[] = [];
  for (const m of plan.notes.merges) {
    const from = m.sources.filter((s) => s.path.toLowerCase() !== m.target.toLowerCase()).map((s) => s.path);
    if (m.inPlace) notes.push(t("migrateInPlace", { chain: m.chain.name, target: m.target }));
    if (from.length) notes.push(t("migrateMerge", { chain: m.chain.name, sources: join(from), target: m.target }));
    if (m.trash.length) notes.push(t("migrateTrash", { target: m.target, paths: join(m.trash) }));
    if (m.retry.length) notes.push(t("migrateRetry", { paths: join(m.retry) }));
    for (const s of m.sources.filter((x) => x.state === "damaged"))
      notes.push(t("migrateDamaged", { path: s.path, problem: problemText(s.problem, lang), n: s.rescued ?? 0 }));
    if (m.regions.length) notes.push(t("migrateRegions", { chain: m.chain.name, n: m.regions.length }));
    if (m.dropped) notes.push(t("migrateDropped", { chain: m.chain.name, n: m.dropped, max: MAX_ROWS }));
  }
  for (const b of plan.notes.blocked)
    notes.push(
      t(b.why === "foreign" ? "migrateBlocked" : "migrateBlockedDamaged", { chain: b.chain.name, path: b.path }),
    );
  if (plan.notes.unassigned.length) notes.push(t("migrateUnassigned", { paths: join(plan.notes.unassigned) }));
  if (notes.length) out.push({ head: t("migrateNotesHead"), lines: notes });
  if (plan.conflicts.length)
    out.push({
      head: t("migrateConflictsHead"),
      lines: plan.conflicts.map((c) =>
        t("migrateConflict", {
          item: c.item,
          product: c.product,
          chain: c.chain,
          says: join(c.says.map((s) => `${s.store}: ${s.choice}`)),
        }),
      ),
    });
  if (plan.readAsChain.prices || plan.readAsChain.choices)
    out.push({
      head: t("migrateKeptHead"),
      lines: [t("migrateReadAsChain", { prices: plan.readAsChain.prices, choices: plan.readAsChain.choices })],
    });
  return out;
}
