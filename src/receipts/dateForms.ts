// The date of a receipt as a model answers it, made YYYY-MM-DD (ADR 0014, route 2). Pure, tested in tests/receipts/dateForms.test.ts.
import { parseDateInput } from "../dates";
import { validDate, validTime } from "../receiptNote";

export interface AnswerDate {
  date: string;
  /** HH:MM, when the string carried a valid time. */
  time?: string;
}

const TIME = String.raw`(?:(?:[T,\s]+)(\d{1,2}):(\d{2})(?::\d{2}(?:[.,]\d+)?)?(?:\s*(?:Z|Uhr|[+-]\d{2}:?\d{2}))?)?`;
const ISO = new RegExp(String.raw`^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})${TIME}$`, "i");
const DAY_FIRST = new RegExp(String.raw`^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})${TIME}$`, "i");

const two = (n: string | number) => String(n).padStart(2, "0");

/**
 * The date in one string, or undefined when it is none or does not exist. Forms: `2026-12-09`, `2026-12-9`, `2026/12/09`, `09.12.2026`, `9.12.26`,
 * `09/12/2026` and an ISO date with a time (`2026-12-09T18:42:00`). German receipts print the day first, so `dd/mm/yyyy` and `dd-mm-yyyy` are day first
 * like the dotted form, never month first. A two-digit year is 20xx. A time in the string is returned as HH:MM.
 */
export function readAnswerDate(input: string): AnswerDate | undefined {
  const s = input.trim();
  let y: string, mo: string, d: string, h: string | undefined, mi: string | undefined;
  let m = ISO.exec(s);
  if (m) [, y, mo, d, h, mi] = m;
  else if ((m = DAY_FIRST.exec(s))) {
    [, d, mo, y, h, mi] = m;
    if (y.length === 2) y = `20${y}`;
  } else {
    const other = parseDateInput(s);
    return other ? { date: other } : undefined;
  }
  const date = `${y}-${two(mo)}-${two(d)}`;
  if (!validDate(date)) return undefined;
  const time = h !== undefined && mi !== undefined ? `${two(h)}:${mi}` : "";
  return { date, ...(validTime(time) ? { time } : {}) };
}
