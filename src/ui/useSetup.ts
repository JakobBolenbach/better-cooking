// The first-start guide inside the App (#195): the page it opens on, "left" (finished, skipped or closed by going elsewhere) and what
// follows it (the example recipe). The guide counts as seen when it is left, however it was left. "Paste a link" tries the
// import over the guide (#225): the normal import dialog opens, and its first successful send goes back to the guide.
import { useEffect, useRef } from "preact/hooks";
import { tr } from "../i18n";
import type { ImportResult } from "../types";
import type { Page } from "./pages";
import type { AppProps } from "./appProps";
import type { SetupHost } from "./setupHost";
import type { SettingsStart } from "../settingsCategories";
import type { SetupPageProps, SetupThen } from "./setupPage";

/**
 * The page the view opens on: the guide while it is due, unless something asked for another page (a command, a notice of a
 * timer, the import command, a preview start). Then the guide is not shown and not counted as seen; it stays due.
 */
export function firstPage(host: SetupHost | undefined, start?: AppProps["start"], goto?: AppProps["goto"]): Page {
  const asked = !!(
    goto ||
    start?.page ||
    start?.recipe ||
    start?.importRecipe ||
    start?.search ||
    start?.view ||
    start?.news
  );
  return start?.page ?? (host?.due && !asked ? "setup" : "overview");
}

export function useSetup(o: {
  host?: SetupHost;
  page: Page;
  total: number;
  goPage: (page: Page) => boolean;
  openImport: () => void;
  importOpen: boolean;
  closeImport: () => void;
  openRecipe: (path: string) => void;
  /** The category the page "Settings" opens on. */
  setCategory: (category: SettingsStart) => void;
}) {
  const { host } = o;
  // Leaving the page counts, and so does the view closing while the guide is shown.
  // Starts false, so a view that opens on the guide counts as opening it (the effect below runs once after mounting).
  const shown = useRef(false);
  const hostRef = useRef(host);
  hostRef.current = host;
  useEffect(() => {
    if (shown.current && o.page !== "setup") hostRef.current?.seen();
    if (!shown.current && o.page === "setup") hostRef.current?.wholeGuide?.();
    shown.current = o.page === "setup";
  }, [o.page]);
  useEffect(
    () => () => {
      if (shown.current) hostRef.current?.seen();
    },
    [],
  );

  // The guide waits for the import it opened: the message of its first successful send, or null when it closed without one.
  const waiting = useRef<((message: string | null) => void) | null>(null);
  const settle = (message: string | null) => {
    const w = waiting.current;
    waiting.current = null;
    w?.(message);
  };
  useEffect(() => {
    if (!o.importOpen) settle(null);
  }, [o.importOpen]);

  const page: SetupPageProps | undefined = host && {
    host,
    total: o.total,
    onWhole: () => void o.goPage("setup"),
    onSettings: (category: SettingsStart) => {
      if (o.goPage("settings")) o.setCategory(category);
    },
    onDone: (then?: SetupThen) => {
      if (o.goPage("overview") && then && "open" in then) o.openRecipe(then.open);
    },
    tryImport: () =>
      new Promise<string | null>((resolve) => {
        settle(null);
        waiting.current = resolve;
        o.openImport();
      }),
  };
  /** The import dialog sent successfully: a guide that waits for it gets the message and the dialog closes. */
  const imported = (r: ImportResult) => {
    if (!waiting.current) return;
    settle(r.message ?? tr("jobOnItsWay"));
    o.closeImport();
  };
  return { page, imported };
}
