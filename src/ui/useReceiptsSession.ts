// What the page "Receipts" takes from the session of the open view when it is shown (issue #601): the session (the page's own where the host gives none), the
// host's functions, the first step of the preview, the finished pieces of work cleared, the files dropped on the purchase history taken (kept in the session until the import step takes them, once; refused with a
// message while a run, a review or a read is open), and the step the page shows. Part of src/ui/receiptsPage.tsx.
import { useEffect, useState } from "preact/hooks";
import { tr } from "../i18n";
import { ReceiptSession, type Step } from "../receiptSession";
import type { ReceiptDraft } from "../receiptsService";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";
import { useSession } from "./useSession";

export function useReceiptsSession(p: {
  api: ReceiptsApi;
  session?: ReceiptSession;
  start?: ReceiptDraft;
  startFiles?: PickedFile[];
  /** Gives the files dropped on the purchase history once, then nothing. */
  takeDropped?: () => PickedFile[] | undefined;
}) {
  const [own] = useState(() => (p.session ? undefined : new ReceiptSession()));
  const session = p.session ?? own!;
  session.bind(p.api);
  // Once, in the first render (not in an effect, so that the first frame already shows the right step and no import step flashes before it).
  const [first] = useState(() => {
    // A finished piece of work (the summary of a run, a saved receipt) is not a state to come back to, whenever it finished: the page starts at the import again.
    const { step } = session.get();
    if (step.kind === "saved" || (step.kind === "batch" && session.run.done)) session.setStep({ kind: "import" });
    session.seed(
      p.start
        ? { kind: "review", draft: p.start, n: 0 }
        : p.startFiles
          ? { kind: "batch", files: p.startFiles, rest: [] }
          : undefined,
    );
    session.shown = true;
    // The files are taken from the way in at once; a run, a review or a read that is open does not take them (they would open later without any action).
    const files = p.takeDropped?.();
    if (!files) return {};
    if (session.get().step.kind !== "import") return { notice: tr("receiptsRunOpen") };
    if (session.going) return { notice: tr("receiptsRunWait") };
    session.drop = files;
    return {};
  });
  useEffect(() => {
    session.shown = true;
    return () => {
      session.shown = false;
      own?.dispose();
    };
  }, []);
  const step = useSession(session, () => session.get().step);
  // The warning is about the step the page was shown on; the next step change clears it.
  const [noticeStep] = useState(() => session.get().step);
  return {
    session,
    step,
    setStep: (s: Step) => session.setStep(s),
    notice: step === noticeStep ? first.notice : undefined,
  };
}
