// "What is new" after an update (#196): the hint at the top of the overview and the page with the highlights.
// Part of the UI from src/ui/App.tsx (Preact), without Obsidian. Rules and texts: src/whatsNew.ts, src/strings/whatsNew.ts.
import { Icon } from "./icons";
import { Modal } from "./shared";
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
  /** The user saw it: store the version, no hint any more. */
  onSeen: () => void;
}

/** The hint at the top of the overview while releases are pending; closing it counts as seen. */
export function WhatsNewHint(p: { host: WhatsNewHost; onShow: () => void }) {
  return p.host.pending.length ? (
    <WhatsNewBanner version={p.host.version} onShow={p.onShow} onDismiss={p.host.onSeen} />
  ) : null;
}

/** The unobtrusive line at the top of the overview. */
export function WhatsNewBanner(p: { version: string; onShow: () => void; onDismiss: () => void }) {
  return (
    <p class="rz-hinweis rz-hinweis-ok rz-neu" role="status">
      <Icon n="funken" large={16} />
      <span class="rz-neu-text">{tr("whatsNewBanner", { version: p.version })}</span>
      <button type="button" class="rz-knopf rz-knopf-klein" onClick={p.onShow}>
        {tr("whatsNewShow")}
      </button>
      <button type="button" class="rz-symbol rz-neu-zu" aria-label={tr("whatsNewDismiss")} onClick={p.onDismiss}>
        <Icon n="x" large={16} />
      </button>
    </p>
  );
}

/** The page: the lines of each release, newest first, and the link to the full changelog. */
export function WhatsNewModal(p: { releases: Release[]; onCloseView: () => void }) {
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
