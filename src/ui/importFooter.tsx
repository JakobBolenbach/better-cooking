// The foot of the import dialog: "Close", the choice of the own AI where it reads (ADR 0022) and "Fetch". Part of
// src/ui/jobs.tsx.
import { tr } from "../i18n";
import { Icon } from "./icons";
import { AiPicker, describedBy, pickHint, type AiPickState } from "./aiPicker";

export function ImportFooter(p: {
  /** The own AI reads on this route: the picker stands before the button, which points to its fixed line. */
  ownAi: boolean;
  ai: AiPickState;
  locked: boolean;
  running: boolean;
  onClose: () => void;
  onFetch: () => void;
}) {
  return (
    <>
      <button type="button" class="rz-knopf" onClick={p.onClose}>
        {tr("close")}
      </button>
      {p.ownAi && <AiPicker pick={p.ai.pick} choose={p.ai.choose} id="rz-import-ki" name={tr("aiPickRead")} />}
      <button
        type="button"
        class="rz-knopf rz-knopf-haupt"
        disabled={p.locked}
        aria-describedby={describedBy(p.ownAi ? pickHint(p.ai.pick, "rz-import-ki") : "")}
        onClick={p.onFetch}
      >
        {p.running ? <Icon n="lader" large={16} className="rz-dreht" /> : <Icon n="funken" large={16} />}
        {tr("fetch")}
      </button>
    </>
  );
}
