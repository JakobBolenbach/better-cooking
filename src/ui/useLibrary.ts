// The recipes the App shows and how it finds them: the chosen list, the search text and its hits, the index by path, the
// originals without translations (issue #10, #119), and the lists and categories built from them. Used by src/ui/App.tsx.
import { useMemo, useRef, useState } from "preact/hooks";
import { RecipeSearch, type Hit } from "../search";
import type { RecipeView } from "../types";
import { language } from "../i18n";
import type { List } from "./shared";
import { categoriesOf, inList, listEntries, originalsOf } from "./lists";

export function useLibrary(o: { recipes: RecipeView[]; list?: string; search?: string }) {
  const [list, setList] = useState<List>((o.list as List) || "alle");
  const [search, setSearch] = useState(o.search ?? "");
  const searchIndex = useRef(new RecipeSearch());
  const visible = useMemo(() => o.recipes, [o.recipes]);
  useMemo(() => searchIndex.current.reconcile(visible), [visible]);
  const byPath = useMemo(() => new Map(visible.map((r) => [r.path, r])), [visible]);
  /** The original and its translations (issue #10); translations are not listed in the overview, unless the original is gone (#119). */
  const originals = useMemo(() => originalsOf(visible), [visible]);
  // Texts built here depend on the interface language, so it is a dependency (no remount: timers, dialogs and the open recipe stay).
  const lang = language();
  const categories = useMemo(() => categoriesOf(originals), [originals, lang]);
  const { lists, discarded } = useMemo(() => listEntries(originals), [originals, lang]);
  const inCurrentList = useMemo(() => inList(originals, visible, list), [originals, list]);
  const hits: Hit[] = useMemo(() => (search.trim() ? searchIndex.current.search(search) : []), [search, visible]);
  return {
    list,
    setList,
    search,
    setSearch,
    visible,
    byPath,
    originals,
    categories,
    lists,
    discarded,
    inCurrentList,
    hits,
    searchPaths: (q: string) => searchIndex.current.search(q).map((h) => h.path),
  };
}
