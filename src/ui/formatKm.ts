// One way to write a distance on the shopping plan page: the user's number format, one decimal at most. `fixed`: always one decimal ("3,0"), for the
// differences on the variant buttons; else "8,7" and "9".
import { locale } from "../i18n";

export const formatKm = (n: number, fixed = false): string =>
  n.toLocaleString(locale(), { maximumFractionDigits: 1, minimumFractionDigits: fixed ? 1 : 0 });
