// The recipe page as the layer over the lists: gives RecipePage what the App and the host hold for the open recipe.
import { useRef } from "preact/hooks";
import { failedText } from "../failedText";
import { RecipePage } from "./recipePage";
import { refetchAction } from "./refetchModal";
import type { AppProps } from "./appProps";
import type { ReviewTarget } from "./improveBanner";
import type { RecipeDialog } from "./recipeDialogs";
import type { RecipeInputs } from "./recipeInputs";
import type { RecipeView } from "../types";
import type { SyncRun } from "../importSync";
import { tr } from "../i18n";
import { safeSource } from "../source";

export function RecipeLayer(p: {
  r: RecipeView;
  host: Pick<
    AppProps,
    | "theme"
    | "onStatus"
    | "onRating"
    | "onMade"
    | "onUndoMade"
    | "onConfirmAssumptions"
    | "onShop"
    | "onOpenNote"
    | "canTranslate"
    | "onTranslate"
    | "refetch"
    | "feedback"
    | "improve"
    | "deleteRecipe"
    | "edit"
    | "onHint"
    | "jobActions"
  >;
  inputs: RecipeInputs;
  languages?: { path: string; label: string }[];
  onSyncNow?: SyncRun;
  onBack: () => void;
  onCook: () => void;
  onTimer: (title: string, sec: number) => void;
  onAttempt: () => void;
  onDialog: (kind: RecipeDialog) => void;
  /** The review of a proposal from a card, opened for its note (#221). */
  onReview: (target: ReviewTarget) => void;
  onOpen: (path: string) => void;
  /** The menu of the toolbar is one of the recipe's dialogs, so Esc and the dialog's rules apply to it. */
  menuOpen: boolean;
  onMenu: (open: boolean) => void;
}) {
  const { r, host, inputs } = p;
  const processor = host.feedback?.improveWith?.(r);
  const improve = host.feedback?.improve;
  const failed = r.improveFailed;
  // The card's own "View and apply" (#221): the same call, the same review with its compare-and-set.
  const viewing = useRef(false);
  const viewCard = async (proposal: string) => {
    if (viewing.current) return;
    viewing.current = true;
    try {
      const res = await host.improve?.onOrphan(proposal, "view");
      if (res) p.onReview(res);
    } catch (e) {
      host.onHint(failedText(e));
    } finally {
      viewing.current = false;
    }
  };
  return (
    <RecipePage
      key={r.path}
      r={r}
      theme={host.theme}
      faktor={inputs.faktorVon(r)}
      serving={inputs.servings[r.path]}
      onServing={(n) => inputs.setServing(r.path, n)}
      checked={inputs.checkedOf(r.path)}
      onCheck={(k) => inputs.toggleChecked(r.path, k)}
      onSyncNow={p.onSyncNow}
      onBack={p.onBack}
      onCook={p.onCook}
      onTimer={p.onTimer}
      onStatus={(s) => host.onStatus(r.path, s)}
      onRating={(n) => host.onRating(r.path, n)}
      onMade={() => host.onMade(r.path)}
      onUndoMade={() => host.onUndoMade(r.path)}
      onConfirmAssumptions={
        host.onConfirmAssumptions && r.assumptions
          ? () => host.onConfirmAssumptions!(r.path, r.assumptions!.stepsHash)
          : undefined
      }
      onAttempt={p.onAttempt}
      onShop={(factor, skip) => host.onShop(r.path, factor, skip)}
      onOpenNote={() => host.onOpenNote(r.path)}
      onShare={() => p.onDialog("share")}
      onPlan={() => p.onDialog("plan")}
      onTranslate={host.canTranslate && host.onTranslate ? () => p.onDialog("translate") : undefined}
      refetch={refetchAction(r, !!host.refetch, () => p.onDialog("refetch"))}
      feedback={
        host.feedback && host.feedback.way(r).via !== "off" ? { onClick: () => p.onDialog("feedback") } : undefined
      }
      improve={
        r.improvement && host.improve
          ? { onClick: r.improvement === "ready" ? () => p.onDialog("improve") : undefined }
          : r.improveCard && host.improve
            ? {
                other: true,
                onClick: r.improveCard.viewable ? () => void viewCard(r.improveCard!.proposal) : undefined,
              }
            : undefined
      }
      improveNow={
        processor && improve
          ? {
              processor,
              // A note without a link sends its text: the user is told first (src/ui/improveAskModal.tsx).
              onClick: () =>
                safeSource(r.source)
                  ? void improve(r.path).then((res) => {
                      if (!res.ok) host.onHint(res.message ?? tr("failed"));
                    })
                  : p.onDialog("improveAsk"),
            }
          : undefined
      }
      onFailed={
        failed
          ? {
              retry: async () => {
                const res = await host.jobActions.onRetry(failed.job);
                if (!res.ok) host.onHint(res.message ?? tr("failed"));
              },
              close: () => host.jobActions.onJobGone(failed.job),
            }
          : undefined
      }
      languages={p.languages}
      onOpen={p.onOpen}
      onEdit={host.edit ? () => p.onDialog("edit") : undefined}
      onDelete={host.deleteRecipe ? () => p.onDialog("delete") : undefined}
      menuOpen={p.menuOpen}
      onMenu={p.onMenu}
    />
  );
}
