// What a command, a notice or a timer asks the view to show when it opens (#195). The request is handed to the view
// BEFORE it loads, so a view that is built for it (also a tab Obsidian restored and loads only when it is revealed)
// starts on that page, and the first-start guide does not take its place. A view that is already loaded gets the request
// applied afterwards. Pure, tests in tests/openRequest.test.ts.
import type { Page } from "./ui/pages";

export interface OpenStart {
  importRecipe?: boolean;
  page?: Page;
  recipe?: string;
  whatsNew?: boolean;
  /** The command "Run the setup again". */
  setup?: boolean;
}

/** One request waiting for the view that loads next. */
export class OpenRequests {
  private pending: OpenStart | undefined;

  hand(start: OpenStart | undefined) {
    this.pending = start;
  }

  /** The request, once: the view that loads takes it, nobody else gets it again. */
  take(): OpenStart | undefined {
    const s = this.pending;
    this.pending = undefined;
    return s;
  }
}

/** What the App starts on for a request (`recipeExists`: a deleted recipe is not opened). */
export function appStart(s: OpenStart, recipeExists: (path: string) => boolean) {
  return {
    importRecipe: s.importRecipe,
    news: s.whatsNew,
    page: s.setup ? ("setup" as const) : s.page,
    recipe: s.recipe && recipeExists(s.recipe) ? s.recipe : undefined,
  };
}

/** The pieces of Obsidian's workspace that opening needs, so the order can be tested. */
export interface OpenParts<L> {
  existing: L | undefined;
  create: () => L;
  setViewState: (leaf: L) => Promise<void>;
  /** Shows the leaf; a view that was restored deferred is loaded here. */
  reveal: (leaf: L) => Promise<void>;
  /** The view of the leaf if it is loaded now. */
  loaded: (leaf: L) => { apply: (start: OpenStart) => void } | null;
}

/**
 * Opens the view: the request is handed over first, the view takes it when it loads (new view, or a deferred one that
 * `reveal` loads); only if nobody took it the view was loaded before and gets it applied.
 */
export async function openView<L>(requests: OpenRequests, start: OpenStart | undefined, o: OpenParts<L>) {
  requests.hand(start);
  try {
    const leaf = o.existing ?? o.create();
    if (!o.existing) await o.setViewState(leaf);
    await o.reveal(leaf);
    const view = o.loaded(leaf);
    const left = requests.take();
    if (view && left) view.apply(left);
  } finally {
    requests.take();
  }
}
