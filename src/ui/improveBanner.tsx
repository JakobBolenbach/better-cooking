// Improvement proposals in the UI (ADR 0007): the banner on a recipe page that has a proposal waiting for a look, and the
// cards for proposals whose recipe is gone. Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import { useState } from "preact/hooks";
import { waitSpan } from "../improveWait";
import { HintLine, useTick } from "./shared";
import { tr } from "../i18n";
import { failedText } from "../failedText";
import { Icon } from "./icons";
import type { Preview } from "../refetch";
import type { Part } from "../fingerprint";
import type { Orphan } from "../improveProposal";
import type { Done } from "./useChanges";

/**
 * The proposal a review dialog was opened for from a card (#171): its file and the `auftrag` the note had when the user
 * looked at it. The dialog hands it back with every call, so what is applied is what was looked at, not whatever the card
 * says by then. Without it the proposal is the one a job holds for review.
 */
export interface ProposalView {
  proposal: string;
  from?: string;
}

/** The review dialog's calls: what a proposal would change, applying it, "Discard". */
export interface ImproveApi {
  preview: (path: string, view?: ProposalView) => Promise<Preview>;
  cancel: (path: string) => void;
  apply: (path: string, replace: Part[], view?: ProposalView, skip?: Part[]) => Promise<Done>;
  discard: (path: string, view?: ProposalView) => Promise<{ ok: boolean; message?: string }>;
}

/** What "View and apply" gives back: the note to open and the proposal to show against it. */
export type ReviewTarget = { review: string; view: ProposalView };

/** What the host gives the App for improvement proposals. */
export interface ImproveHost {
  api: ImproveApi;
  orphans: Orphan[];
  /** After "View and apply" (#171): the note and the proposal whose review the user should be taken to. */
  onOrphan: (path: string, what: OrphanAction) => void | ReviewTarget | Promise<void | ReviewTarget>;
}

export type OrphanAction = "save" | "discard" | "view";

/** "Verbesserte Fassung bereit [Ansehen]" under the title of a recipe whose proposal needs a look. */
export function ImproveBanner(p: { onView?: () => void; other?: boolean }) {
  // Without `onView` another device is to apply it: only a hint. `other` (#221): the proposal is a card's, the note
  // carries another job ID; the action is the card's "View and apply".
  const text = p.other
    ? p.onView
      ? "improveOtherId"
      : "improveOtherIdWaiting"
    : p.onView
      ? "improveBanner"
      : "improveWaiting";
  return (
    <HintLine
      className="rz-hinweis-ok rz-verbesserung"
      text={tr(text)}
      action={p.onView && { label: tr(p.other ? "improveApplyLook" : "improveView"), onClick: p.onView }}
    />
  );
}

const CARD = {
  orphan: { title: "improveOrphanTitle", hint: "improveOrphanHint" },
  invalid: { title: "improveInvalidTitle", hint: "improveInvalidHint" },
  claimed: { title: "improveClaimedTitle", hint: "improveClaimedHint" },
  waiting: { title: "improveSyncingTitle", hint: "improveSyncingHint" },
  diverged: { title: "improveDivergedTitle", hint: "improveDivergedHint" },
  failed: { title: "improveFailedCardTitle", hint: "improveFailedCardHint" },
  gone: { title: "improveOrphanTitle", hint: "improveGoneCardHint" },
} as const;

/**
 * A proposal without a recipe: save it as a new recipe or discard it; an invalid one, one whose job ID a note carries
 * and one that waits for another device (#156, with a link to the note of the same source and since when it waits)
 * can only be discarded. A "diverged" one (#171) can be applied to the note of the same source after a look.
 */
export function OrphanCard(p: {
  o: Orphan;
  onAct: (what: OrphanAction) => void | Promise<void>;
  onOpen?: (path: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const act = async (what: OrphanAction) => {
    setBusy(true);
    setError(undefined);
    try {
      await p.onAct(what);
    } catch (e) {
      setError(failedText(e));
    } finally {
      setBusy(false);
    }
  };
  // A proposal that waits for another device, or that can be applied to its recipe, is no error: a neutral card.
  const calm = p.o.kind === "waiting" || p.o.kind === "diverged";
  const now = useTick();
  const span = p.o.since !== undefined ? waitSpan(now, p.o.since) : { since: "", until: "" };
  const note = p.o.note?.title ?? p.o.title;
  // The text tells what is true of this card: the note has no job ID at all, or this device started the job.
  const hint =
    p.o.kind === "diverged" && p.o.note && !p.o.note.job
      ? "improveDivergedHintNoJob"
      : p.o.kind === "waiting" && p.o.here
        ? "improveSyncingHintHere"
        : CARD[p.o.kind].hint;
  return (
    <div class={`rz-karte rz-karte-auftrag${calm ? " rz-karte-ruhig" : " fehler"}`}>
      <span class="rz-karte-bild rz-auftrag-bild">
        <Icon n={calm ? "uhr" : "warnung"} large={28} />
      </span>
      <span class="rz-karte-text">
        <span class="rz-karte-titel">
          {tr(p.o.kind === "waiting" && !span.until ? "improveSyncingTitleLong" : CARD[p.o.kind].title, {
            title: note,
            ...span,
          })}
        </span>
        <span class="rz-karte-meta">
          <span>{p.o.title}</span>
        </span>
        <span class="rz-karte-grund">{tr(hint, { note })}</span>
        {error && (
          <span class="rz-karte-grund" role="alert">
            {error}
          </span>
        )}
        <span class="rz-auftrag-knoepfe">
          {p.o.kind === "diverged" && (
            <button
              type="button"
              class="rz-knopf rz-knopf-klein rz-knopf-haupt"
              disabled={busy}
              onClick={() => void act("view")}
            >
              {tr("improveApplyLook")}
            </button>
          )}
          {p.o.note && p.onOpen && (
            <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => p.onOpen?.(p.o.note!.path)}>
              {tr("improveSyncingOpen", { title: p.o.note.title })}
            </button>
          )}
          {p.o.kind === "orphan" && (
            <button type="button" class="rz-knopf rz-knopf-klein" disabled={busy} onClick={() => void act("save")}>
              {tr("improveOrphanSave")}
            </button>
          )}
          <button type="button" class="rz-knopf rz-knopf-klein" disabled={busy} onClick={() => void act("discard")}>
            <Icon n="x" large={14} />
            {tr("improveOrphanDiscard")}
          </button>
        </span>
      </span>
    </div>
  );
}
