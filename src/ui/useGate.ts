// Follows the shared request gate (src/requestGate.ts, issue #300): who holds it now, drawn again whenever that changes. Part of the UI from
// src/ui/fetchPricesBar.tsx and src/ui/nearSection.tsx (Preact).
import { useEffect, useState } from "preact/hooks";
import type { GateHolder, GateView } from "../requestGate";

export function useGate(gate?: GateView): GateHolder | null {
  const [, tick] = useState(0);
  useEffect(() => gate?.subscribe(() => tick((n) => n + 1)), [gate]);
  return gate?.held() ?? null;
}
