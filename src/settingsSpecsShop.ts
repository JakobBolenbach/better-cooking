// The settings of the shopping plan (#238, ADR 0012), in the category "Shopping list and stores". Part of the one definition
// (src/settingsSpec.ts). Numbers are typed as text, with a comma or a point; a value that is not valid is not saved and the field says why.
import { decimalSeparator, tr, type Key } from "./i18n";
import { MAX_STORES } from "./shopPrices";
import type { SettingSpec } from "./settingsSpec";
import { toggle } from "./settingsSpec";
import type { Settings } from "./settings";

type NumberKey = "shopMaxStores" | "shopStoreCost" | "shopKmCost" | "shopOldDays";

const show = (n: number): string => String(n).replace(".", decimalSeparator());

/** A number as typed ("2,5" or "2.5"); undefined for anything else. */
export function readShopNumber(input: string): number | undefined {
  const t = input.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(t)) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

function numberSpec(
  id: NumberKey,
  name: Key,
  brief: Key,
  p: { whole?: boolean; min?: number; max?: number; example: string },
): SettingSpec {
  return {
    id,
    category: "shopping",
    name,
    brief,
    desc: () => tr(brief),
    keys: [id],
    type: "text",
    placeholder: () => p.example,
    get: (s: Settings) => show(s[id]),
    parse: (input) => {
      const n = readShopNumber(input);
      const ok = n !== undefined && (!p.whole || Number.isInteger(n)) && n >= (p.min ?? 0) && n <= (p.max ?? Infinity);
      return ok ? { ok: true, patch: { [id]: n } } : { ok: false, hint: tr("shopSettingBad") };
    },
  };
}

export const SHOP_SPECS: SettingSpec[] = [
  numberSpec("shopMaxStores", "setShopMax", "briefShopMax", { whole: true, min: 1, max: MAX_STORES, example: "3" }),
  numberSpec("shopStoreCost", "setShopStoreCost", "briefShopStoreCost", { example: "2" }),
  numberSpec("shopKmCost", "setShopKmCost", "briefShopKmCost", { example: "0.30" }),
  {
    id: "shopBrand",
    category: "shopping",
    name: "setShopBrand",
    brief: "briefShopBrand",
    desc: () => tr("briefShopBrand"),
    keys: ["shopBrand"],
    type: "select",
    options: () => [
      ["any", tr("shopBrandAny")],
      ["same", tr("shopBrandSame")],
    ],
    get: (st) => st.settings().shopBrand,
    set: (st, v) => st.save({ shopBrand: v === "same" ? "same" : "any" }),
  },
  toggle("shopAppPrices", "shopping", "setShopApp", "briefShopApp"),
  numberSpec("shopOldDays", "setShopOld", "briefShopOld", { whole: true, example: "90" }),
];
