// The settings of the shopping plan (#238, ADR 0012), in the category "Shopping list and stores". Part of the one definition
// (src/settingsSpec.ts). Numbers are typed as text; money like the price book reads it (comma or point), whole numbers as digits only.
// A field shows the value the plan uses (an invalid value in data.json shows as the default). The brand rule of the planner is not
// offered: list items carry no brand. "Cost per km" is not offered any more (stage 1 trim); it shows under More only while a value other than the default is stored (set in 1.2.0-beta.4), so that it can still be seen and changed.
import { decimalSeparator, tr, type Key } from "./i18n";
import { DEFAULT_SHOP_SETTINGS, MAX_STORES, type ShopSettings } from "./shopPrices";
import { shopSettingsOf } from "./shopPlanItems";
import { parseMoney } from "./storesCells";
import type { SettingSpec } from "./settingsSpec";
import { toggle } from "./settingsSpec";
import type { Settings } from "./settings";
import type { SettingsStore } from "./settingsStore";

type NumberKey = "shopMaxStores" | "shopStoreCost" | "shopKmCost" | "shopOldDays";
const FIELD: Record<NumberKey, keyof ShopSettings> = {
  shopMaxStores: "maxStores",
  shopStoreCost: "perStoreCost",
  shopKmCost: "perKm",
  shopOldDays: "oldAfterDays",
};

const show = (n: number): string => String(n).replace(".", decimalSeparator());

/** A whole number as digits ("90"); "1.000" is refused rather than guessed. */
export const readWhole = (input: string): number | undefined => (/^\s*\d+\s*$/.test(input) ? Number(input) : undefined);

function numberSpec(
  id: NumberKey,
  name: Key,
  brief: Key,
  p: {
    whole?: boolean;
    min?: number;
    max?: number;
    example: string;
    more?: boolean;
    visible?: (st: SettingsStore) => boolean;
  },
): SettingSpec {
  return {
    id,
    category: "shopping",
    name,
    brief,
    desc: () => tr(brief),
    keys: [id],
    ...(p.more ? { more: true } : {}),
    ...(p.visible ? { visible: p.visible } : {}),
    type: "text",
    placeholder: () => p.example,
    get: (s: Settings) => show(shopSettingsOf(s)[FIELD[id]] as number),
    parse: (input) => {
      const n = p.whole ? readWhole(input) : parseMoney(input);
      const ok = n !== undefined && n >= (p.min ?? 0) && n <= (p.max ?? Infinity);
      return ok ? { ok: true, patch: { [id]: n } } : { ok: false, hint: tr("shopSettingBad") };
    },
  };
}

export const SHOP_SPECS: SettingSpec[] = [
  numberSpec("shopMaxStores", "setShopMax", "briefShopMax", { whole: true, min: 1, max: MAX_STORES, example: "3" }),
  numberSpec("shopStoreCost", "setShopStoreCost", "briefShopStoreCost", { example: "2", more: true }),
  numberSpec("shopKmCost", "setShopKmCost", "briefShopKmCost", {
    example: "0.30",
    more: true,
    visible: (st) => shopSettingsOf(st.settings()).perKm !== DEFAULT_SHOP_SETTINGS.perKm,
  }),
  toggle("shopAppPrices", "shopping", "setShopApp", "briefShopApp"),
  numberSpec("shopOldDays", "setShopOld", "briefShopOld", { whole: true, example: "90" }),
];
