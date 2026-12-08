// The switch of the experimental price comparison (ADR 0020): fetching prices, the page "Stores & prices" and the shopping plan exist only while the
// setting "Experimental: price comparison and shopping plan" is on. Off is the default, also for a vault that used the plan in a beta: only a saved
// `true` counts. The services ask `priceComparisonOn` before they send anything, so the buttons are not the only guard. Pure; tests in tests/priceSwitch.test.ts.
import type { Settings } from "./settings";
import type { SettingSpec } from "./settingsSpec";
import type { SettingsStore } from "./settingsStore";
import type { TileFetch } from "./tileLoader";

/** Is the price comparison on? Only a saved `true`; a missing or odd value is off. */
export const priceComparisonOn = (s: Partial<Pick<Settings, "shopExperimental">>): boolean =>
  s.shopExperimental === true;

/** The pages that exist only with the price comparison. */
export const PRICE_PAGES = ["stores", "shopPlan"] as const;

/** The page to show: with the price comparison off, the pages "Stores & prices" and "Shopping plan" give way to the shopping list. */
export function pageAllowed<P extends string>(page: P, on: boolean): P | "shopping" {
  return !on && (PRICE_PAGES as readonly string[]).includes(page) ? "shopping" : page;
}

/** A tile transport that sends nothing while the price comparison is off (the map is part of it); the loader reads the refusal as a failed tile. */
export const gatedTileFetch =
  (fetch: TileFetch, on: () => boolean): TileFetch =>
  (url, headers) =>
    on() ? fetch(url, headers) : Promise.reject(new Error("price comparison is off"));

/** A setting that exists only while the price comparison is on; a `visible` it already has must hold too. */
export const onlyWithPlan = (spec: SettingSpec): SettingSpec => ({
  ...spec,
  visible: (st: SettingsStore) => priceComparisonOn(st.settings()) && (spec.visible?.(st) ?? true),
});

/** The setting was switched off: ends what the services have on (a request in flight cannot be aborted; each later request is refused at the gate). */
export function stopIfOff(
  settings: Partial<Pick<Settings, "shopExperimental">>,
  ...services: { cancel(): void }[]
): void {
  if (!priceComparisonOn(settings)) for (const s of services) s.cancel();
}
