// The list of what a fresh reading changes (ADR 0006): shared by "Fetch again", the review of an improvement proposal
// (ADR 0007) and feedback (#120). Issue #176: a summary first, the choice per part only behind "Choose parts".
import { Disclosure } from "./disclosure";
import { Icon } from "./icons";
import { PartCompareView } from "./partCompare";
import { tr } from "../i18n";
import { isEditablePart, type Change, type Preview } from "../refetch";
import { PART_KEY, choosableParts, isMine, summaryText } from "../changeView";
import type { Part } from "../fingerprint";

const VIA_FEEDBACK = { page: "feedbackViaPage", caption: "feedbackViaCaption", note: "feedbackViaNote" } as const;

/** "Steps: 3 → 11" for lists, the plain name for other parts. */
export const changeText = (c: Change) =>
  c.from === undefined || c.to === undefined
    ? tr(PART_KEY[c.part])
    : `${tr(PART_KEY[c.part])}: ${c.from === c.to ? tr("refetchChanged") : `${c.from} → ${c.to}`}`;

type Read = Extract<Preview, { ok: true }>;

/** What is written whatever the choice: the cover image, the timeline graphic, the import state. */
const alwaysName = (c: Change) =>
  tr(c.part === "image" ? "reviewPartImage" : c.part === "timeline" ? "reviewPartTimeline" : "reviewPartState");

/** Where the reading came from, when the summary does not say it (feedback names its own source). */
function viaText(preview: Read): string | undefined {
  if (preview.feedback) return tr(VIA_FEEDBACK[preview.feedback]);
  return preview.via === "ai" ? tr("refetchViaAi") : undefined;
}

/** One part in "Choose parts": a checkbox, the note if the part is the user's, and before and after. */
function Item(p: { preview: Read; change: Change & { part: Part }; ticked: boolean; onTick: (on: boolean) => void }) {
  const { preview, change } = p;
  const mine = isMine(preview, change.part);
  const compare = preview.compare?.[change.part];
  return (
    <li>
      <label class="rz-haken-zeile">
        <input
          type="checkbox"
          checked={p.ticked}
          onChange={(ev) => p.onTick((ev.target as HTMLInputElement).checked)}
        />
        <span>
          {changeText(change)}
          {mine && (
            <span class="rz-bearbeitet">
              {tr("reviewMineTag")}, {tr(p.ticked ? "reviewMineReplacedTag" : "reviewMineKeptTag")}
            </span>
          )}
          {!mine && !p.ticked && <span class="rz-bearbeitet">{tr("reviewKeptTag")}</span>}
        </span>
      </label>
      {compare && <PartCompareView compare={compare} name={tr(PART_KEY[change.part])} />}
    </li>
  );
}

/** The parts the user can choose from, folded away: the default is right for nearly everyone. */
function Choice(p: { preview: Read; chosen: Part[]; onChosen: (next: Part[]) => void }) {
  const { preview, chosen } = p;
  const parts = choosableParts(preview);
  return (
    <Disclosure class="rz-teile" closedLabel={tr("reviewChoose")} openLabel={tr("reviewChoose")}>
      <p class="rz-leise">{tr("reviewChooseHint")}</p>
      <fieldset class="rz-teile-feld">
        <legend class="rz-leise">{tr("reviewChooseLegend")}</legend>
        <ul class="rz-aenderungen">
          {parts.map((part) => (
            <Item
              key={part}
              preview={preview}
              change={preview.changes.find((c) => c.part === part) as Change & { part: Part }}
              ticked={chosen.includes(part)}
              onTick={(on) => p.onChosen([...chosen.filter((x) => x !== part), ...(on ? [part] : [])])}
            />
          ))}
        </ul>
      </fieldset>
    </Disclosure>
  );
}

export function ChangeList(p: {
  preview: Read;
  /** The parts taken from the new reading (`defaultChosen` until the user changes it). */
  chosen: Part[];
  onChosen: (next: Part[]) => void;
  /** Proposal dialog: no hint on the cover image. */
  improve?: boolean;
  /** Nothing is chosen, so nothing would be written. */
  nothing?: boolean;
}) {
  const { preview, chosen } = p;
  const { changes } = preview;
  const keptMine = choosableParts(preview).filter((part) => isMine(preview, part) && !chosen.includes(part));
  const via = viaText(preview);
  const always = changes.filter((c) => !isEditablePart(c.part)).map(alwaysName);
  return (
    <>
      {changes.length ? (
        <>
          <h3 class="rz-gruppe-titel">{tr("refetchChanges")}</h3>
          <p class="rz-zusammenfassung">{summaryText(preview)}</p>
          {via && <p class="rz-leise">{via}</p>}
          {preview.unknown ? (
            <p class="rz-hinweis">{tr("reviewUnknown")}</p>
          ) : (
            <p class="rz-leise">{tr("reviewBackup")}</p>
          )}
          {keptMine.length > 0 && (
            <p class="rz-leise">
              {tr("reviewMineKept", { parts: keptMine.map((part) => tr(PART_KEY[part])).join(", ") })}
            </p>
          )}
          <Choice preview={preview} chosen={chosen} onChosen={p.onChosen} />
          {p.nothing && <p class="rz-hinweis rz-hinweis-warn">{tr("reviewNoneChosen")}</p>}
          {always.length > 0 && <p class="rz-leise">{tr("reviewAlways", { parts: always.join(", ") })}</p>}
          {changes.some((c) => c.part === "image") && (
            <p class="rz-leise">{tr(p.improve ? "improveCoverHint" : "refetchCoverHint")}</p>
          )}
        </>
      ) : (
        <p class="rz-hinweis rz-hinweis-ok">{tr("refetchNothing")}</p>
      )}
    </>
  );
}

/** A warning line (role alert, so it is announced). */
export function Warning({ text }: { text: string }) {
  return (
    <p class="rz-hinweis rz-hinweis-warn" role="alert">
      <Icon n="warnung" large={16} />
      {text}
    </p>
  );
}

/** "Reading …" with the spinner, for the live region. */
export function Loading() {
  return (
    <p class="rz-hinweis">
      <Icon n="lader" large={16} className="rz-dreht" />
      {tr("refetchLoading")}
    </p>
  );
}

/** The main button that writes what the list shows ("Update"). */
export function ApplyButton(p: {
  label: string;
  busyLabel: string;
  acting: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" class="rz-knopf rz-knopf-haupt" disabled={p.disabled} onClick={p.onClick}>
      {p.acting ? <Icon n="lader" large={16} className="rz-dreht" /> : <Icon n="nochmal" large={16} />}
      {p.acting ? p.busyLabel : p.label}
    </button>
  );
}
