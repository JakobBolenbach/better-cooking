// "What is new" of this start (#196): decides once with the pure rules of src/whatsNew.ts, keeps what is still to be
// shown and stores the seen version per vault and device. Without Obsidian: the storage is passed in, tests in
// tests/whatsNewService.test.ts.
import type { LocalStore } from "./localStore";
import { coreVersion, releasesBetween, whatsNewPlan, type Release } from "./whatsNew";
import type { WhatsNewHost } from "./ui/whatsNew";

export class WhatsNewState {
  private shown: Release[];
  /** Calls of the command, and how many of them a view has taken up (a view built anew must not repeat one). */
  private asked = 0;
  private handled = 0;
  /** The version that counts for the rules (a pre-release counts as its core), or null if it is no version. */
  private core: string | null;

  constructor(
    private o: {
      store: LocalStore;
      /** The installed version, as in the manifest. */
      current: string;
      /** `isNewInstall` (src/installState.ts). */
      newInstall: boolean;
      /** Setting "Show what's new after updates" at start. */
      enabled: boolean;
      releases: readonly Release[];
    },
  ) {
    this.core = coreVersion(o.current);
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
    return this.core ? releasesBetween(this.o.releases, "0.0.0", this.core) : [];
  }

  /** The user saw it (closed the hint or the page): store this version, show nothing more. True if that changed anything. */
  seen(): boolean {
    if (!this.shown.length || !this.core) return false;
    this.shown = [];
    this.write(this.core);
    return true;
  }

  /** The command "Show what's new" was called: the next host carries a request until a view took it up. */
  ask() {
    this.asked++;
  }

  /**
   * What the App gets. `enabled` is the setting now (turned off while the hint is up: the hint goes, nothing is stored),
   * `rerender` draws the view again after something changed.
   */
  host(enabled: boolean, rerender: () => void): WhatsNewHost {
    return {
      version: this.o.current,
      pending: enabled ? this.shown : [],
      all: this.all(),
      request: this.asked > this.handled ? this.asked : 0,
      onRequest: (n) => (this.handled = Math.max(this.handled, n)),
      onSeen: () => {
        if (this.seen()) rerender();
      },
    };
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
