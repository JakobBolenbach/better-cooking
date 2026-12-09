// The date of a receipt as a model answers it or the user types it, made YYYY-MM-DD (ADR 0014, route 2). One reader for the AI answer and the review field.
// Pure, tested in tests/receipts/dateForms.test.ts.
import { addDays } from "../dates";
import { validDate, validTime } from "../receiptNote";

export interface AnswerDate {
  date: string;
  /** HH:MM, when the string carried a valid time. */
  time?: string;
}

/** The earliest date a receipt can have here; anything before is a misread year. */
const EARLIEST = "2000-01-01";

const TIME = String.raw`(?:(?:[T,\s]+)(\d{1,2}:\d{2})(?::\d{2}(?:[.,]\d+)?)?(?:\s*(?:Z|Uhr|[+-]\d{2}:?\d{2}))?)?`;
const ISO = new RegExp(String.raw`^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})${TIME}$`, "i");
const DAY_FIRST = new RegExp(String.raw`^(\d{1,2})([-/.])(\d{1,2})\2(\d{2}|\d{4})${TIME}$`, "i");
const NAMED = new RegExp(String.raw`^(\d{1,2})\.?\s+([\p{L}]{3,9})\.?\s+(\d{2}|\d{4})${TIME}$`, "iu");
/** Three-letter starts of the month names, English and German (Mär, Mai, Okt, Dez). */
const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  mai: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  okt: 10,
  nov: 11,
  dec: 12,
  dez: 12,
};

const two = (n: string | number) => String(n).padStart(2, "0");

/** A time as HH:MM from `8:05` or `18:42`; "" for anything that is no time. One rule for the time field and the time inside a date string. */
export function normTime(s: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  const t = m ? `${two(m[1])}:${m[2]}` : "";
  return validTime(t) ? t : "";
}

/** What a date field (`<input type="date">`) hands over: `YYYY-MM-DD`, or "" while it is empty or a part is still missing. A date that does not exist or is not plausible is "" too, so the review shows the error state. */
export const pickedDate = (value: string, today: string): string => readAnswerDate(value, today)?.date ?? "";

/** What a time field (`<input type="time">`) hands over as the time of the receipt: `HH:MM`, or undefined when it is empty (a time is optional). */
export const pickedTime = (value: string): string | undefined => normTime(value) || undefined;

/** Month number of an English or German name or abbreviation; 0 when it is none. */
const monthOf = (name: string): number => MONTHS[name.toLowerCase().replace("ä", "a").slice(0, 3)] ?? 0;

/**
 * The date in one string, or undefined when it is none, does not exist or is not plausible. Forms: `2026-12-09`, `2026-12-9`, `2026/12/09`, `09.12.2026`,
 * `9.12.26`, `09/12/2026`, `9. Dez. 2026`, `9 May 2026` and an ISO date with a time (`2026-12-09T18:42:00`). German receipts print the day first, so
 * `dd/mm/yyyy` is day first like the dotted form; but a slashed date whose two first parts are both 12 or less and differ (`12/09/2026`, month first in
 * the US) is ambiguous and not read. A two-digit year is 20xx and only with dots or slashes (`26-12-09` is no date). A date before 2000 or after
 * `today` plus one day is a misread (a future date would also freeze price book rows) and not read. A time in the string is returned as HH:MM.
 * `today` is YYYY-MM-DD.
 */
export function readAnswerDate(input: string, today: string): AnswerDate | undefined {
  const s = input.trim();
  let y: string, mo: string, d: string, t: string | undefined;
  let m = ISO.exec(s);
  if (m) [, y, mo, d, t] = m;
  else if ((m = DAY_FIRST.exec(s))) {
    let sep: string;
    [, d, sep, mo, y, t] = m;
    if (y.length === 2) {
      if (sep === "-") return undefined;
      y = `20${y}`;
    }
    if (sep === "/" && +d <= 12 && +mo <= 12 && +d !== +mo) return undefined;
  } else if ((m = NAMED.exec(s))) {
    let name: string;
    [, d, name, y, t] = m;
    const n = monthOf(name);
    if (!n) return undefined;
    mo = String(n);
    if (y.length === 2) y = `20${y}`;
  } else return undefined;
  const date = `${y}-${two(mo)}-${two(d)}`;
  if (!validDate(date) || date < EARLIEST || date > addDays(today, 1)) return undefined;
  const time = t ? normTime(t) : "";
  return { date, ...(time ? { time } : {}) };
}
