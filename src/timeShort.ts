// Minutes as the recipe page shows them: "45 Min.", "1 Std.", "6 Std. 45 Min.". Pure module.
import { tr } from "./i18n";

export function timeShort(min?: number): string | undefined {
  if (!min) return undefined;
  if (min < 60) return tr("minutes", { m: min });
  const h = Math.floor(min / 60);
  const r = min % 60;
  return r ? tr("hoursMinutes", { h, m: r }) : tr("hours", { h });
}
