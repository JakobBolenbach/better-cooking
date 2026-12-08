// The settings of the shopping plan (#238, ADR 0012), in the category "Shopping list and stores". Part of the one definition
// (src/settingsSpec.ts). Numbers are typed as text; money like the price book reads it (comma or point), whole numbers as digits only.
// A field shows the value the plan uses (an invalid value in data.json shows as the default). The brand rule of the planner is not
// offered: list items carry no brand. "Cost per extra store" and "Cost per km" sit under the group "More settings" (stage 1 trim);
// the km cost is always there (so the field never unmounts while typing) and counts only if every store in the plan has a distance.
import { decimalSeparator, tr, type Key } from "./i18n";
import { MAX_STORES, type ShopSettings } from "./shopPrices";
import { shopSettingsOf } from "./shopPlanItems";
import { parseMoney } from "./storesCells";
import type { SettingSpec } from "./settingsSpec";
import { toggle } from "./settingsSpec";
import type { Settings } from "./settings";
import type { SettingsStore } from "./settingsStore";
import { priceComparisonOn } from "./priceSwitch";

type NumberKey = "shopMaxStores" | "shopMinSaving" | "shopStoreCost" | "shopKmCost" | "shopOldDays";
const FIELD: Record<NumberKey, keyof ShopSettings> = {
  shopMaxStores: "maxStores",
  shopMinSaving: "minSaving",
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

/** A setting that exists only while the price comparison is on (ADR 0020). */
export const onlyWithPlan = (spec: SettingSpec): SettingSpec => ({
  ...spec,
  visible: (st: SettingsStore) => priceComparisonOn(st.settings()),
});

/** "Fetch prices when I open the plan" (ADR 0012 "When"): per device (the device's own storage, not data.json), so a select on the store's own accessor. */
const FETCH_AUTO: SettingSpec = {
  id: "fetchAuto",
  category: "shopping",
  name: "setFetchAuto",
  brief: "briefFetchAuto",
  desc: () => tr("setFetchAutoDesc"),
  aliases: ["Preise holen", "Fetch prices", "Automatisch", "Automatic"],
  keys: [],
  type: "select",
  options: () => [
    ["on", tr("fetchAutoOn")],
    ["off", tr("fetchAutoOff")],
  ],
  get: (st) => (st.fetchAuto() ? "on" : "off"),
  set: (st, v) => st.setFetchAuto(v === "on"),
};

/** The one setting that switches the rest on (ADR 0020): the tab draws all rows again after it, so the plan's settings appear or go. */
const EXPERIMENTAL: SettingSpec = {
  ...toggle("shopExperimental", "shopping", "setShopExperimental", "briefShopExperimental", "setShopExperimentalDesc"),
  aliases: ["Preisvergleich", "Einkaufsplan", "Price comparison", "Shopping plan", "Plan", "Läden", "Stores"],
  redraw: true,
};

/** The settings that serve only the price comparison and the plan: shown while it is on, their saved values stay when it is off. */
const PLAN_SPECS: SettingSpec[] = [
  numberSpec("shopMaxStores", "setShopMax", "briefShopMax", { whole: true, min: 1, max: MAX_STORES, example: "3" }),
  numberSpec("shopMinSaving", "setShopMinSaving", "briefShopMinSaving", { example: "3" }),
  numberSpec("shopStoreCost", "setShopStoreCost", "briefShopStoreCost", { example: "0", more: true }),
  numberSpec("shopKmCost", "setShopKmCost", "briefShopKmCost", {
    example: "0",
    more: true,
  }),
  toggle("shopAppPrices", "shopping", "setShopApp", "briefShopApp"),
  toggle("shopReference", "shopping", "setShopReference", "briefShopReference"),
  numberSpec("shopOldDays", "setShopOld", "briefShopOld", { whole: true, example: "90" }),
  FETCH_AUTO,
];

export const SHOP_SPECS: SettingSpec[] = [EXPERIMENTAL, ...PLAN_SPECS.map(onlyWithPlan)];
