// The choice of the own AI at an action (ADR 0022 decision 2): "with: Gemini" as a compact list directly beside the button
// that starts the request, or a fixed line when only one AI fits, or nothing with one AI set up. The rule is the pure
// function in src/aiChoice.ts; the choice is read when the screen is drawn and again at the click that starts the action,
// so it counts only then and nothing starts by itself.
import { useState } from "preact/hooks";
import type { AiPick } from "../aiChoice";
import { tr } from "../i18n";

/** What the host gives a screen for one kind of action: the choice as it is now, and the user's change of it. */
export interface AiChoiceApi {
  read: () => AiPick;
  choose: (id: string) => void;
}

/** The choice of a screen: drawn from `read()` on every render, changed by `choose`, and read fresh by `now()` at the click. */
export function useAiPick(api?: AiChoiceApi) {
  const [, redraw] = useState(0);
  return {
    pick: api?.read(),
    /** The id of the AI the action would use at this moment (undefined without a host: the plugin's own rule applies). */
    now: (): string | undefined => api?.read().id,
    choose: (id: string) => {
      api?.choose(id);
      redraw((n) => n + 1);
    },
  };
}

export type AiPickState = ReturnType<typeof useAiPick>;

export function AiPicker(p: { pick?: AiPick; choose: (id: string) => void; id: string }) {
  const { pick } = p;
  if (!pick || pick.show === "none") return null;
  const reason =
    pick.skipped &&
    tr(pick.skipped.reason === "notReady" ? "aiPickNotReady" : "aiPickNoVision", { name: pick.skipped.label });
  const why = reason && `${p.id}-grund`;
  const label = (o: AiPick["options"][number]) => (o.unsure ? `${o.label} (${tr("aiPickUnsure")})` : o.label);
  return (
    <span class="rz-ki-wahl">
      <span class="rz-ki-wahl-text">{tr("aiPickWith")}</span>
      {pick.show === "fixed" ? (
        <strong class="rz-ki-wahl-fest">{label(pick.options[0])}</strong>
      ) : (
        <select
          class="dropdown"
          aria-label={tr("aiPickName")}
          aria-describedby={why}
          value={pick.id}
          onChange={(e) => p.choose((e.target as HTMLSelectElement).value)}
        >
          {pick.options.map((o) => (
            <option key={o.id} value={o.id}>
              {label(o)}
            </option>
          ))}
        </select>
      )}
      {reason && (
        <span id={why} class="rz-leise rz-ki-wahl-grund">
          {reason}
        </span>
      )}
    </span>
  );
}
