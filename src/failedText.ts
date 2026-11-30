// The message of anything thrown, for notices and dialogs (one helper instead of copies, #151).
import { tr } from "./i18n";

/** The message of an exception (or a thrown string), at most `max` characters; "unknown" when it carries none. */
export function errorText(e: unknown, max = 120): string {
  const text = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  return (text.trim() || tr("unknown")).slice(0, max);
}

/** Message for an exception that reaches a dialog (instead of leaving it busy without a word). */
export const failedText = (e: unknown): string => tr("failedWith", { error: errorText(e) });
