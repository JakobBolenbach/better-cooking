// "What can I cook?" (#609): the names the user took away with a cross. `useRemoved` keeps them and works out which stay
// away from the text; `RemovedLine` shows them under the chips, each name a small button that brings it back.
import { useMemo, useState } from "preact/hooks";
import { activeRemoved, countReadings, type RemovedMap } from "../cookReading";
import { haveReadings, uniqueReadings } from "../haveText";
import { tr } from "../i18n";

/** The names taken away, the plugin's reading of `input` (once: its items for the chips and its counts), and the names that stay away now. */
export function useRemoved(input: string) {
  const [removed, setRemoved] = useState<RemovedMap>(new Map());
  const readings = useMemo(() => haveReadings(input), [input]);
  const local = useMemo(() => uniqueReadings(readings), [readings]);
  const counts = useMemo(() => countReadings(readings), [readings]);
  const away = useMemo(() => activeRemoved(removed, counts), [removed, counts]);
  return { removed, setRemoved, local, counts, away };
}

/** "Removed: Pilz, Paprika": a quiet line, each name brings itself back. `locked`: an AI action runs. */
export function RemovedLine(p: {
  away: ReadonlyMap<string, string>;
  locked: boolean;
  onBack: (key: string, name: string) => void;
}) {
  if (p.away.size === 0) return null;
  return (
    <div class="rz-da-entfernt rz-leise">
      <span id="rz-da-entfernt">{tr("cookRemovedList")}</span>
      <ul class="rz-da-entfernt-liste" aria-labelledby="rz-da-entfernt">
        {[...p.away].map(([key, name]) => (
          <li key={key}>
            <button
              type="button"
              class="rz-link"
              aria-label={tr("cookBringBack", { name })}
              aria-disabled={p.locked}
              onClick={() => p.onBack(key, name)}
            >
              {name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
