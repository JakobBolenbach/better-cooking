// What this device chose about the price fetch (issue #238, ADR 0012 "When"): the first-run notice was confirmed, and the switch "fetch automatically when
// I open the plan". Both are local values (src/localStore.ts), never synced; a value that cannot be read or saved never stops anything. Pure apart from the
// `LocalStore`s it is given. Tested through tests/fetchPricesService.test.ts and tests/fetchAuto.test.ts.

import { readAutoSwitch } from "./fetchAuto";
import type { LocalStore } from "./localStore";

export class DeviceChoices {
  constructor(
    private confirmation: LocalStore,
    private autoSwitch?: LocalStore,
    private reference?: LocalStore,
  ) {}

  confirmed(): boolean {
    try {
      return this.confirmation.load() === true;
    } catch {
      return false;
    }
  }

  confirm(auto = false, reference = false): void {
    try {
      this.confirmation.save(true);
    } catch {
      /* the notice is shown again next time */
    }
    this.setAuto(auto);
    if (reference) this.setReference(true);
  }

  /** The user ticked the separate box that allows reference prices from Aldi Nord (ADR 0012 D9) on this device; only a stored `true` counts. */
  referenceOk(): boolean {
    try {
      return this.reference?.load() === true;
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
