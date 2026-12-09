// Title row of a page besides the overview: back (narrow layout), the title and the small button for the note behind it.
import { Icon } from "./icons";
import { tr } from "../i18n";

/** The title row of a page: Back (narrow only), the title and, for a page kept in a note, the button that opens the note. */
export function PageTitle(p: {
  title: string;
  note?: { label: string; onOpen: () => void };
  onBack: () => void;
  /** Back also on a wide screen (a page inside a page, where the sidebar does not lead back). */
  backAlways?: boolean;
  /** The name of the place Back leads to ("Shopping list"): shown next to the arrow, on a phone only the arrow. A page with a label shows Back also on a wide screen. */
  backLabel?: string;
}) {
  const label = p.backLabel;
  return (
    <header class="rz-ue-kopf">
      <div class="rz-ue-titelzeile rz-seite-titelzeile">
        {label ? (
          <button
            type="button"
            class="rz-symbol rz-zurueck-seite"
            aria-label={tr("backTo", { name: label })}
            onClick={p.onBack}
          >
            <Icon n="links" large={22} />
            <span>{label}</span>
          </button>
        ) : (
          <button
            type="button"
            class={p.backAlways ? "rz-symbol" : "rz-symbol rz-nur-schmal"}
            aria-label={tr("back")}
            onClick={p.onBack}
          >
            <Icon n="links" large={22} />
          </button>
        )}
        <h1 id="rz-titel" class="rz-ue-titel rz-ek-titel" tabIndex={-1}>
          {p.title}
        </h1>
        {p.note && (
          <button
            type="button"
            class="rz-knopf rz-knopf-klein rz-ek-notiz"
            aria-label={p.note.label}
            onClick={p.note.onOpen}
          >
            <Icon n="notiz" large={15} />
            <span class="rz-ek-notiz-text">{p.note.label}</span>
          </button>
        )}
      </div>
    </header>
  );
}
