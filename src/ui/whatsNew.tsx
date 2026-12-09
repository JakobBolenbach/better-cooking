// "What is new" after an update (#196): the hint at the top of the overview, the page with the highlights and the hook
// that App uses for both. Part of the UI from src/ui/App.tsx (Preact), without Obsidian. Rules and texts:
// src/whatsNew.ts, src/strings/whatsNew.ts.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { HintLine, Modal } from "./shared";
import { language, tr } from "../i18n";
import { CHANGELOG_URL, releaseLines, type Release } from "../whatsNew";

/** What the host gives the App for the news. */
export interface WhatsNewHost {
  /** The plugin version, for the hint. */
  version: string;
  /** Releases the hint tells about (newest first); empty: no hint. */
  pending: Release[];
  /** Everything with an entry up to this version, for the command. */
  all: Release[];
  /** Counts up with each call of the command "Show what's new", 0 when none is waiting: the page opens when it grows (no remount, like `goto`). */
  request: number;
  /** The view took the request up: it is not repeated by a view built anew. */
  onRequest: (request: number) => void;
  /** The user saw it: store the version, no hint any more. */
  onSeen: () => void;
}

/** The unobtrusive line at the top of the overview. Closing it moves the focus to the app, so keyboard use goes on. */
function WhatsNewBanner(p: { version: string; onShow: () => void; onDismiss: () => void }) {
  return (
    <HintLine
      className="rz-hinweis-ok rz-neu"
      text={tr("whatsNewBanner", { version: p.version })}
      textClass="rz-neu-text"
      action={{ label: tr("whatsNewShow"), onClick: p.onShow }}
      close={{
        label: tr("whatsNewDismiss"),
        onClick: (e) => {
          const app = (e.currentTarget as HTMLElement).closest<HTMLElement>(".rz-app");
          p.onDismiss();
          app?.focus({ preventScroll: true });
        },
      }}
    />
  );
}

/** The page: the lines of each release, newest first, and the link to the full changelog. */
function WhatsNewModal(p: { releases: Release[]; onCloseView: () => void }) {
  const lang = language();
  return (
    <Modal
      title={tr("whatsNewTitle")}
      id="rz-neu-titel"
      onCloseView={p.onCloseView}
      footer={
        <>
          <a class="rz-knopf" href={CHANGELOG_URL} target="_blank" rel="noopener">
            {tr("whatsNewChangelog")}
          </a>
          <button type="button" class="rz-knopf rz-knopf-haupt" onClick={p.onCloseView}>
            {tr("close")}
          </button>
        </>
      }
    >
      {p.releases.length === 0 && <p class="rz-neu-leer">{tr("whatsNewEmpty")}</p>}
      {p.releases.map((r) => (
        <section key={r.version} class="rz-neu-version">
          <h3 class="rz-neu-kopf">{tr("whatsNewVersion", { version: r.version })}</h3>
          <ul class="rz-neu-liste">
            {releaseLines(r, lang).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      ))}
    </Modal>
  );
}

/**
 * State of the hint and the page for App. `hint` goes into the overview, `modal` at the end of the view.
 * - `open` and `close` are the Esc layer "news": closing by the user (Esc, X, Close) counts as seen.
 * - `closeForPageChange` closes the page when another page, list or search is chosen: that is not "seen".
 * - The command (`host.request` grows) opens the page with every release, without a remount.
 * - `startOpen`: the preview opens the page at once.
 */
export function useWhatsNew(host: WhatsNewHost | undefined, startOpen?: boolean) {
  const [news, setNews] = useState<"pending" | "all" | null>(startOpen ? "all" : null);
  // A request counts once; the host forgets it when told, so a view built anew does not repeat it.
  const handled = useRef(0);
  useEffect(() => {
    if (!host || host.request <= handled.current) return;
    handled.current = host.request;
    host.onRequest(host.request);
    setNews("all");
  }, [host?.request]);
  const close = () => {
    setNews(null);
    host?.onSeen();
  };
  const hint: ComponentChildren = host?.pending.length ? (
    <WhatsNewBanner version={host.version} onShow={() => setNews("pending")} onDismiss={host.onSeen} />
  ) : undefined;
  const modal: ComponentChildren =
    news && host ? (
      <WhatsNewModal releases={news === "all" ? host.all : host.pending} onCloseView={close} />
    ) : undefined;
  return {
    open: news !== null,
    close,
    showAll: () => setNews("all"),
    closeForPageChange: () => setNews(null),
    hint,
    modal,
  };
}
