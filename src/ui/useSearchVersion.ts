// The version of the device's record of the store searches: a component that reads the answers (`api.searches`) puts it into the deps of its memo,
// so a search that changes an answer (and not the Stores note) makes it work its model out again (issue #610).
import { useEffect, useState } from "preact/hooks";

export interface SearchWatch {
  searchVersion?(): number;
  watchSearches?(fn: () => void): () => void;
}

export function useSearchVersion(api: SearchWatch | undefined): number {
  const [version, set] = useState(api?.searchVersion?.() ?? 0);
  useEffect(() => {
    const now = () => set(api?.searchVersion?.() ?? 0);
    now();
    return api?.watchSearches?.(now);
  }, [api]);
  return version;
}
