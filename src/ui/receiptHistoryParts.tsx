// Parts of the page "Purchase history" (src/ui/receiptHistoryPage.tsx): a list of amounts with bars, and the notices about what was left out or counted
// once. View only, no Obsidian.
import { tr } from "../i18n";
import type { HistoryNotes } from "../receiptHistory";
import { Icon } from "./icons";

export interface BarRow {
  key: string;
  label: string;
  cents: number;
  /** Shown after the label, small ("3 purchases"). */
  note?: string;
}

/** Money in the interface language with the euro sign. */
export const euro = (cents: number, lang: string): string =>
  new Intl.NumberFormat(lang, { style: "currency", currency: "EUR" }).format(cents / 100);

/** Rows of a label, a bar as long as the amount is to the biggest one, and the amount. The text carries the numbers; the bar is only a picture. */
export function Bars(p: { rows: BarRow[]; lang: string; title: string }) {
  const max = Math.max(1, ...p.rows.map((r) => Math.abs(r.cents)));
  return (
    <section class="rz-vl-gruppe" aria-label={p.title}>
      <h2 class="rz-vl-titel">{p.title}</h2>
      <ul class="rz-vl-liste">
        {p.rows.map((r) => (
          <li key={r.key} class="rz-vl-zeile">
            <span class="rz-vl-name">
              {r.label}
              {r.note && <span class="rz-leise"> {r.note}</span>}
            </span>
            <span class="rz-vl-wert">{euro(r.cents, p.lang)}</span>
            <span class="rz-vl-balken" aria-hidden="true">
              <span style={{ width: `${Math.max(0, Math.round((Math.abs(r.cents) / max) * 100))}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** How many paths of possible doubles are listed; a vault full of copies does not fill the page. */
const SHOWN = 6;

const Warn = (p: { children: preact.ComponentChildren }) => (
  <p class="rz-hinweis rz-hinweis-warn" role="status">
    <Icon n="warnung" large={16} />
    {p.children}
  </p>
);

/** What was left out of the sums, and what was counted once or twice, with the notes named. Nothing is dropped without a sign. */
export function Notices(p: { notes: HistoryNotes; onOpen: (path: string) => void }) {
  const { notes } = p;
  const doubles = notes.possibleDoubles.flat();
  const link = (path: string) => (
    <button
      type="button"
      class="rz-knopf rz-knopf-klein rz-vl-pfad"
      aria-label={tr("receiptHistoryOpen", { path })}
      onClick={() => p.onOpen(path)}
    >
      {path}
    </button>
  );
  return (
    <>
      {notes.unreadable > 0 && <Warn>{tr("receiptHistoryUnreadable", { count: notes.unreadable })}</Warn>}
      {notes.foreign > 0 && <Warn>{tr("receiptHistoryForeign", { count: notes.foreign })}</Warn>}
      {notes.twice.map((path) => (
        <p key={path} class="rz-leise">
          {tr("receiptHistoryTwice")} {link(path)}
        </p>
      ))}
      {notes.possibleDoubles.length > 0 && (
        <>
          <Warn>{tr("receiptHistoryDoubles")}</Warn>
          <div class="rz-vl-pfade">
            {doubles.slice(0, SHOWN).map((path) => (
              <span key={path}>{link(path)}</span>
            ))}
            {doubles.length > SHOWN && (
              <span class="rz-leise">{tr("receiptHistoryMore", { count: doubles.length - SHOWN })}</span>
            )}
          </div>
        </>
      )}
    </>
  );
}
