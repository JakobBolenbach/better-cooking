// "What is new" of this start (#196): decides once with the pure rules of src/whatsNew.ts, keeps what is still to be
// shown and stores the seen version per device. Without Obsidian: the storage is passed in, tests/whatsNewService.test.ts.
import type { LocalStore } from "./localStore";
import { SEEN_KEY, releasesBetween, whatsNewPlan, type Release } from "./whatsNew";

export { SEEN_KEY };

export class WhatsNewState {
  private shown: Release[];

  constructor(
    private o: {
      store: LocalStore;
      current: string;
      /** data.json existed at start: this device was used before. */
      hasSettings: boolean;
      /** Setting "Show what's new after updates". */
      enabled: boolean;
      releases: readonly Release[];
    },
  ) {
    const plan = whatsNewPlan({ ...o, seen: this.read() });
    this.shown = plan.show;
    if (plan.remember) this.write(plan.remember);
  }

  /** Releases the hint tells about (newest first); empty once seen. */
  pending(): Release[] {
    return this.shown;
  }

  /** Everything with an entry up to this version, newest first, for the command. */
  all(): Release[] {
    return releasesBetween(this.o.releases, "0.0.0", this.o.current);
  }

  /** The user saw it (closed the hint or the page): store this version, show nothing more. */
  seen() {
    if (!this.shown.length) return;
    this.shown = [];
    this.write(this.o.current);
  }

  // The storage must not throw (private mode, blocked data): news are a convenience, never an error.
  private read(): unknown {
    try {
      return this.o.store.load();
    } catch {
      return null;
    }
  }

  private write(version: string) {
    try {
      this.o.store.save(version);
    } catch {
      /* not stored: the hint may come again at the next start */
    }
  }
}
