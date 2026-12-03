// What the notices of "Fetch prices" do with the user's answer (ADR 0012 D9, "When"): what is saved on the device and whether a run starts.
// Pure, no Obsidian, so the consent rules sit in one table. Tested in tests/fetchAnswer.test.ts.

export type NoticeKind =
  /** The device never confirmed: the first notice (hosts, size, automatic box, perhaps the reference box). */
  | "first"
  /** The device confirmed before: the second notice asks about the reference host alone. */
  | "second"
  /** Opened from the menu entry that brings the question back: it only answers, it never starts a fetch. */
  | "back";

export interface Answer {
  yes: boolean;
  /** The first and the second notice: the state of the reference box (undefined: the notice had none). */
  reference?: boolean;
  /** The first notice: the state of the automatic box. */
  auto?: boolean;
}

export interface Outcome {
  /** Save the first confirmation (with the automatic choice and the reference answer). */
  confirm?: { auto: boolean; reference?: boolean };
  /** Save the device's answer about the reference host (a yes or a no). */
  reference?: boolean;
  /** Start the fetch the user asked for. */
  run: boolean;
  /** Close the notice. */
  close: true;
}

/** The notice kind that opens for a tap or for the menu entry. */
export const noticeKind = (confirmed: boolean, back: boolean): NoticeKind =>
  back ? "back" : confirmed ? "second" : "first";

/**
 * The first notice: Yes saves the confirmation and runs. The second: Yes saves the box (if there is one) and runs, "No reference prices"
 * saves a no and runs. The way back: the main button is the yes (no box), Cancel saves nothing; neither runs anything.
 */
export function decide(kind: NoticeKind, a: Answer): Outcome {
  if (kind === "back") return a.yes ? { reference: true, run: false, close: true } : { run: false, close: true };
  if (kind === "second") {
    if (!a.yes) return { reference: false, run: true, close: true };
    return { ...(a.reference === undefined ? {} : { reference: a.reference }), run: true, close: true };
  }
  if (!a.yes) return { run: false, close: true };
  return { confirm: { auto: a.auto === true, reference: a.reference }, run: true, close: true };
}
