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

/**
 * The choice of a screen: drawn from `read()` on every render, changed by `choose`, and read fresh by `now()` at the click.
 * `now()` is the id the action uses (undefined without a host: the plugin's own rule applies), or `null` when what the click
 * finds is not what was shown (another open view changed the remembered choice): the screen is drawn again and the caller
 * sends nothing, so what is shown and what is sent never differ. `shown: false`: this screen does not show the picker now (the
 * action uses the AI only on some routes; with `canShow` false the draw does not even work the choice out), so there is nothing to compare with: the remembered choice or the default counts.
 */
export function useAiPick(api?: AiChoiceApi, canShow = true) {
  const [, redraw] = useState(0);
  // The choice is worked out at every draw only where the picker can be shown (`canShow`); the click reads it afresh anyway.
  const pick = canShow ? api?.read() : undefined;
  const now = (shown = true): string | undefined | null => {
    const fresh = api?.read();
    if (shown && pick && pick.show !== "none" && fresh?.id !== pick.id) {
      redraw((n) => n + 1);
      return null;
    }
    return fresh?.id;
  };
  return {
    pick,
    now,
    /**
     * Runs the action that starts a request with the choice read at this click (`now`): nothing runs, and the screen is drawn
     * again, when the choice shown was stale.
     */
    run: (action: (aiId: string | undefined) => void, shown = true) => {
      const aiId = now(shown);
      if (aiId !== null) action(aiId);
    },
    choose: (id: string) => {
      api?.choose(id);
      redraw((n) => n + 1);
    },
  };
}

export type AiPickState = ReturnType<typeof useAiPick>;

/** What a button that starts a request adds to its `aria-describedby`: the fixed line "with: X" and the reason the default was not used. */
export function pickHint(pick: AiPick | undefined, id: string): string {
  if (!pick || pick.show === "none") return "";
  return pick.show === "fixed" ? id : pick.skipped ? `${id}-grund` : "";
}

/** The id of the one picker of "What can I cook?": beside "Read with my AI", where the reading and the ideas share it (aiPicker.tsx, not the page, so both of its files can use it without an import cycle). */
export const COOK_PICK_ID = "rz-da-ki-wahl";

/** The label of the AI the picker names now, for the sentence at a button ("sends ... to X"); undefined without a picker. */
export function pickedName(pick: AiPick | undefined): string | undefined {
  if (!pick || pick.show === "none") return undefined;
  return pick.options.find((o) => o.id === pick.id)?.label;
}

/** What a button adds to its `aria-describedby` when its sentence already names the AI: only the reason the default was not used. */
export const pickReason = (pick: AiPick | undefined, id: string): string =>
  pick && pick.show !== "none" && pick.skipped ? `${id}-grund` : "";

/** The ids for `aria-describedby`, without empty ones. */
export const describedBy = (...ids: string[]): string | undefined => ids.filter(Boolean).join(" ") || undefined;

/** `name`: the accessible name of the list, which says what the choice is for (several pickers can stand on one page). */
export function AiPicker(p: { pick?: AiPick; choose: (id: string) => void; id: string; name: string }) {
  const { pick } = p;
  if (!pick || pick.show === "none") return null;
  const reason =
    pick.skipped &&
    tr(pick.skipped.reason === "notReady" ? "aiPickNotReady" : "aiPickNoVision", { name: pick.skipped.label });
  const why = reason && `${p.id}-grund`;
  const label = (o: AiPick["options"][number]) => (o.unsure ? `${o.label} (${tr("aiPickUnsure")})` : o.label);
  return (
    <span class="rz-ki-wahl" id={pick.show === "fixed" ? p.id : undefined}>
      <span class="rz-ki-wahl-text">{tr("aiPickWith")}</span>
      {pick.show === "fixed" ? (
        <strong class="rz-ki-wahl-fest">{label(pick.options[0])}</strong>
      ) : (
        <select
          class="dropdown"
          aria-label={p.name}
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
