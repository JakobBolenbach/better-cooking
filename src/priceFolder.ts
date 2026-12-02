// The folder next to the Stores note that holds the prices notes, per note language (either language is read, the note language is written).
// A leaf module with no imports, so that the text of a run's summary (src/fetchStatus.ts, read by the chains) can name it without a cycle through
// the note readers. Pure.

import type { NoteLang } from "./noteFormat";

export const FOLDER_NAMES: Record<NoteLang, string> = { en: "Prices", de: "Preise" };
