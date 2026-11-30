// The overview as the App mounts it: the title, the recipes of the chosen list or the search hits, and the job cards that
// belong to them. Used by src/ui/App.tsx; the overview itself is src/ui/overview.tsx.
import type { RefObject } from "preact";
import type { RecipeView } from "../types";
import { tr } from "../i18n";
import type { AppProps } from "./appProps";
import type { JobActions } from "./jobActions";
import type { ReviewTarget } from "./improveBanner";
import { jobsFor, listName } from "./lists";
import { Overview } from "./overview";
import type { List } from "./shared";
import type { useLibrary } from "./useLibrary";

export function AppOverview(o: {
  p: AppProps;
  lib: ReturnType<typeof useLibrary>;
  searchRef: RefObject<HTMLInputElement>;
  actions: JobActions;
  running: number;
  /** The hint of the "what is new" page, if one is due. */
  banner: Parameters<typeof Overview>[0]["banner"];
  onList: (l: List) => void;
  onRecipe: (path: string) => void;
  onImport: () => void;
  onView: () => void;
  onReview: (t: ReviewTarget) => void;
}) {
  const { p, lib } = o;
  const { list, lists, search, hits, byPath } = lib;
  const searching = !!search.trim();
  return (
    <Overview
      title={searching ? tr("search") : listName(list, lists)}
      list={list}
      lists={lists}
      categories={lib.categories}
      discarded={lib.discarded}
      recipes={searching ? hits.map((t) => byPath.get(t.path)).filter((x): x is RecipeView => !!x) : lib.inCurrentList}
      hits={searching ? hits : null}
      search={search}
      onSearch={lib.setSearch}
      searchRef={o.searchRef}
      onList={o.onList}
      onRecipe={o.onRecipe}
      onImport={o.onImport}
      jobs={jobsFor(list, search, p.jobs)}
      running={o.running}
      actions={o.actions}
      failures={jobsFor(list, search, p.failures ?? [])}
      orphans={p.improve?.orphans}
      onOrphan={p.improve?.onOrphan}
      onOpenNote={p.onOpenNote}
      onReview={o.onReview}
      onView={o.onView}
      banner={o.banner}
      total={lib.visible.length}
      folder={p.folder}
      folderMissing={p.folderMissing}
    />
  );
}
