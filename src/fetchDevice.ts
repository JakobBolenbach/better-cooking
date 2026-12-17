// What this device chose about the price fetch (issue #238, ADR 0012 "When"): the first-run notice was confirmed, and the switch "fetch automatically when
// I open the plan". Both are local values (src/localStore.ts), never synced; a value that cannot be read or saved never stops anything. Pure apart from the
// `LocalStore`s it is given. Tested through tests/fetchPricesService.test.ts and tests/fetchAuto.test.ts.

import { readAutoSwitch } from "./fetchAuto";
import type { LocalStore } from "./localStore";

/**
 * The version of the first-run notice: the day its list of hosts last grew (endpoints.leaflets.schwarz and assets.leaflets.schwarz with the Lidl flyer and its size, 17.12.2026, #676; www.rewe.de on phones and its new sentence, 07.12.2026; www.rewe.de on desktop, 06.12.2026; before: www.edeka.de, 05.12.2026, and www.aldi-sued.de, 03.12.2026). A device
 * that confirmed an older notice is asked again before the next fetch, and no automatic fetch runs until it confirmed: the host was not in the notice it saw.
 */
export const NOTICE_VERSION = "2026-12-17";

export class DeviceChoices {
  constructor(
    private confirmation: LocalStore,
    private autoSwitch?: LocalStore,
    private reference?: LocalStore,
    private version?: LocalStore,
    private large?: LocalStore,
  ) {}

  /** The notice was confirmed, in its current version (without a store for the version, the confirmation alone counts). */
  confirmed(): boolean {
    try {
      return this.confirmation.load() === true && (!this.version || this.version.load() === NOTICE_VERSION);
    } catch {
      return false;
    }
  }

  /** The notice confirmed on this device had the paragraph about the Lidl flyer (a stored `true`); without a store it counts as confirmed. */
  largeConfirmed(): boolean {
    try {
      return !this.large || this.large.load() === true;
    } catch {
      return false;
    }
  }

  confirm(auto = false, reference?: boolean, large = false): void {
    try {
      this.confirmation.save(true);
    } catch {
      /* the notice is shown again next time */
    }
    try {
      this.version?.save(NOTICE_VERSION);
    } catch {
      /* the notice is shown again next time */
    }
    try {
      this.large?.save(large);
    } catch {
      /* the notice is shown again next time */
    }
    this.setAuto(auto);
    if (reference !== undefined) this.setReference(reference);
  }

  /** The user ticked the separate box that allows reference prices from Aldi Nord (ADR 0012 D9) on this device; only a stored `true` counts. */
  referenceOk(): boolean {
    try {
      return this.reference?.load() === true;
    } catch {
      return false;
    }
  }

  /** The user answered the box on this device, yes or no (a stored boolean); a no is remembered so the notice does not come back at every tap. */
  referenceAnswered(): boolean {
    try {
      return typeof this.reference?.load() === "boolean";
    } catch {
      return false;
    }
  }

  setReference(on: boolean): void {
    try {
      this.reference?.save(on);
    } catch {
      /* the box is shown again next time */
    }
  }

  /** The switch is on and the notice was confirmed. */
  autoOn(): boolean {
    return this.confirmed() && this.autoChosen();
  }

  /** The switch as the device stores it. */
  autoChosen(): boolean {
    try {
      return readAutoSwitch(this.autoSwitch?.load());
    } catch {
      return false;
    }
  }

  /** True or false when the user chose, undefined when nothing was chosen yet. */
  autoStored(): boolean | undefined {
    try {
      const v: unknown = this.autoSwitch?.load();
      return typeof v === "boolean" ? v : undefined;
    } catch {
      return undefined;
    }
  }

  setAuto(on: boolean): void {
    try {
      this.autoSwitch?.save(on);
    } catch {
      /* stays as it was */
    }
  }
}
