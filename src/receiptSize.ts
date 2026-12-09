// The size of a chosen file as the card of the import step shows it (issue #537): KB below one MB, else MB with one decimal, in the decimal sign of the language.
// Pure; tested in tests/receiptSize.test.ts.
import { locale } from "./i18n";

export function sizeLabel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const mb = (bytes / (1024 * 1024)).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${mb} MB`;
}
