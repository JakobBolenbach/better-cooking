// Parts of the page "Purchase history" (src/ui/receiptHistoryPage.tsx): a list of amounts with bars, and the notices about what was left out or counted
// once. View only, no Obsidian.
import { tr, type Key } from "../i18n";
import type { HistoryNotes } from "../receiptHistory";
import { Icon } from "./icons";

export interface BarRow {
  key: string;
  label: string;
  cents: number;
  /** Shown after the label, small ("3 purchases"). */
  note?: string;
  /** The running month: the one bar in the accent colour. */
  current?: boolean;
}

/** Money in the interface language with the euro sign. */
export const euro = (cents: number, lang: string): string =>
  new Intl.NumberFormat(lang, { style: "currency", currency: "EUR" }).format(cents / 100);

/** Rows of a label, a bar as long as the amount is to the biggest one, and the amount. The text carries the numbers; the bar is only a picture. A negative amount (a discount with no line) has no bar: its track is drawn dashed. */
export function Bars(p: { rows: BarRow[]; lang: string; title: string }) {
  const max = Math.max(1, ...p.rows.map((r) => r.cents));
  return (
    <section class="rz-vl-gruppe" aria-label={p.title}>
      <h2 class="rz-h2">{p.title}</h2>
      <ul class="rz-vl-liste">
        {p.rows.map((r) => (
          <li
            key={r.key}
            class={["rz-vl-zeile", r.cents < 0 && "rz-vl-minus", r.current && "rz-vl-jetzt"].filter(Boolean).join(" ")}
          >
            <span class="rz-vl-name">
              {r.label}
              {r.note && <span class="rz-leise"> {r.note}</span>}
            </span>
            <span class="rz-vl-wert">{euro(r.cents, p.lang)}</span>
            <span class="rz-vl-balken" aria-hidden="true">
              <span style={{ width: `${Math.max(0, Math.round((r.cents / max) * 100))}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The year back and forward, like the week of the meal plan: "‹ 2026 ›". The years are the ones with a receipt, latest first; at either end the button is off. */
export function YearSwitch(p: { years: readonly number[]; year: number; onPick: (year: number) => void }) {
  const i = p.years.indexOf(p.year);
  const older = p.years[i + 1];
  const newer = i > 0 ? p.years[i - 1] : undefined;
  return (
    <div class="rz-vl-jahr">
      <button
        type="button"
        class="rz-symbol"
        aria-label={tr("receiptHistoryPrevYear")}
        disabled={older === undefined}
        onClick={() => older !== undefined && p.onPick(older)}
      >
        <Icon n="links" large={22} />
      </button>
      <span class="rz-vl-jahr-zahl" aria-live="polite">
        {p.year}
      </span>
      <button
        type="button"
        class="rz-symbol"
        aria-label={tr("receiptHistoryNextYear")}
        disabled={newer === undefined}
        onClick={() => newer !== undefined && p.onPick(newer)}
      >
        <Icon n="rechts" large={22} />
      </button>
    </div>
  );
}

/** How many paths of one kind of notice are listed, and how many groups of possible doubles; a vault full of copies does not fill the page. */
const SHOWN = 6;
const GROUPS_SHOWN = 3;

/** "and N more", with its own text for exactly one. */
const more = (n: number, one: Key, many: Key) => (n === 1 ? tr(one) : tr(many, { count: n }));

const Warn = (p: { children: preact.ComponentChildren }) => (
  <p class="rz-hinweis rz-hinweis-warn" role="status">
    <Icon n="warnung" large={16} />
    {p.children}
  </p>
);

/** What was left out of the sums, and what was counted once or twice, with the notes named (at most SHOWN paths of each kind). Nothing is dropped without a sign. */
export function Notices(p: { notes: HistoryNotes; onOpen: (path: string) => void }) {
  const { notes } = p;
  const buttons = (list: readonly string[]) =>
    list.map((path) => (
      <span key={path}>
        <button
          type="button"
          class="rz-knopf rz-knopf-klein rz-vl-pfad"
          aria-label={tr("receiptHistoryOpen", { path })}
          onClick={() => p.onOpen(path)}
        >
          {path}
        </button>
      </span>
    ));
  const paths = (list: readonly string[]) =>
    list.length > 0 && (
      <div class="rz-vl-pfade">
        {buttons(list.slice(0, SHOWN))}
        {list.length > SHOWN && (
          <span class="rz-leise">{more(list.length - SHOWN, "receiptHistoryMoreOne", "receiptHistoryMore")}</span>
        )}
      </div>
    );
  /** One row per group, so it is clear which notes belong together; the cap counts whole groups and never splits a pair. */
  const groups = (list: readonly (readonly string[])[]) => (
    <>
      {list.slice(0, GROUPS_SHOWN).map((g) => (
        <div key={g.join("|")} class="rz-vl-pfade rz-vl-gruppe-doppelt">
          {buttons(g)}
        </div>
      ))}
      {list.length > GROUPS_SHOWN && (
        <p class="rz-leise">
          {more(list.length - GROUPS_SHOWN, "receiptHistoryMoreGroupsOne", "receiptHistoryMoreGroups")}
        </p>
      )}
    </>
  );
  return (
    <>
      {notes.unreadable.length > 0 && (
        <>
          <Warn>{tr("receiptHistoryUnreadable", { count: notes.unreadable.length })}</Warn>
          {paths(notes.unreadable)}
        </>
      )}
      {notes.foreign.length > 0 && (
        <>
          <Warn>{tr("receiptHistoryForeign", { count: notes.foreign.length })}</Warn>
          {paths(notes.foreign)}
        </>
      )}
      {notes.twice.length > 0 && (
        <>
          <p class="rz-leise">{tr("receiptHistoryTwice")}</p>
          {paths(notes.twice)}
        </>
      )}
      {notes.possibleDoubles.length > 0 && (
        <>
          <Warn>{tr("receiptHistoryDoubles")}</Warn>
          {groups(notes.possibleDoubles)}
        </>
      )}
    </>
  );
}
