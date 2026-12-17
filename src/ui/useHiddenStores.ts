// The state of the stores outside the radius in the list "Läden für deine Route" (#672): open or shut, the rows edited in this session that stay where they were
// (`kept` among the shown ones, `held` in the block), reset when the place or the radius of the note changes. Held by the section so "Fix it" (#660) decides by the
// same split as the list. Part of the UI from src/ui/nearSection.tsx (Preact).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { LatLng } from "../geo";
import { afterEdit, allBehind, splitGroups, type EditedRows, type StopGroup, type StopItem } from "../nearView";

export function useHiddenStores(groups: readonly StopGroup[], home: LatLng | undefined, radius: number) {
  const [open, setOpenState] = useState(false);
  const [rows, setRows] = useState<EditedRows>({ keep: new Set(), hold: new Set() });
  const split = useMemo(() => splitGroups(groups, rows.keep, open ? rows.hold : new Set()), [groups, rows, open]);
  /** Shutting the block lets the rows held in it go to their place by the rules (a used store is never out of sight). */
  const setOpen = (value: boolean) => {
    if (!value) setRows({ keep: rows.keep, hold: new Set() });
    setOpenState(value);
  };
  const scope = `${home?.lat},${home?.lng},${radius}`;
  const last = useRef(scope);
  useEffect(() => {
    if (last.current === scope) return;
    last.current = scope;
    setRows({ keep: new Set(), hold: new Set() });
    setOpenState(false);
  }, [scope]);
  // The block shuts by itself only when nothing is left in it.
  useEffect(() => {
    if (split.hidden === 0 && open) setOpen(false);
  }, [split.hidden]);
  /** A row was edited: it stays where it is for this session (in the block while it is open). */
  const edited = (it: StopItem) =>
    setRows(
      afterEdit(
        rows,
        it,
        split.behind.some((g) => g.items.includes(it)),
      ),
    );
  return { open, setOpen, ...split, edited, allBehind: (chainId: string) => allBehind(groups, split.shown, chainId) };
}

export type HiddenStores = ReturnType<typeof useHiddenStores>;
