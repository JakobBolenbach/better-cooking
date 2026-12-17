// The state of the stores outside the radius in the list "Läden für deine Route" (#672): open or shut, the rows edited in this session that stay where they were
// (`kept` among the shown ones, `held` in the block), reset when the place or the radius of the note changes. Held by the section so "Fix it" (#660) decides by the
// same split as the list. Part of the UI from src/ui/nearSection.tsx (Preact).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { LatLng } from "../geo";
import { splitGroups, type StopGroup, type StopItem } from "../nearView";

export function useHiddenStores(groups: readonly StopGroup[], home: LatLng | undefined, radius: number) {
  const [open, setOpen] = useState(false);
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const split = useMemo(() => splitGroups(groups, kept, held), [groups, kept, held]);
  const scope = `${home?.lat},${home?.lng},${radius}`;
  const last = useRef(scope);
  useEffect(() => {
    if (last.current === scope) return;
    last.current = scope;
    setKept(new Set());
    setHeld(new Set());
    setOpen(false);
  }, [scope]);
  // The block shuts by itself only when nothing is left in it.
  useEffect(() => {
    if (split.hidden === 0 && open) setOpen(false);
  }, [split.hidden]);
  /** A row was edited: it stays where it is for this session, in the block or among the shown ones. */
  const edited = (it: StopItem) => {
    if (!it.mapId) return;
    const inBlock = split.behind.some((g) => g.items.includes(it));
    if (inBlock) setHeld(new Set(held).add(it.mapId));
    else setKept(new Set(kept).add(it.mapId));
  };
  /** Are all rows of the chain behind the line (by the same split as the list). */
  const allBehind = (chainId: string): boolean => {
    const mine = groups.find((g) => g.chainId === chainId)?.items ?? [];
    const shownIds = new Set(split.shown.flatMap((g) => g.items.map((i) => i.key)));
    return mine.length > 0 && mine.every((i) => !shownIds.has(i.key));
  };
  return { open, setOpen, ...split, edited, allBehind };
}

export type HiddenStores = ReturnType<typeof useHiddenStores>;
