// The page "How video reading works" (ADR 0011): a plain page in the category "AI and import" of the settings, with the
// statements the ADR requires (src/videoHelp.ts). Short sentences, readable on a phone.
import { VIDEO_HELP } from "../videoHelp";
import { tr } from "../i18n";
import { PageTitle } from "./pageTitle";

export function VideoHelpPage(p: { onBack: () => void; backLabel?: string }) {
  return (
    <div class="rz-uebersicht rz-seite-schmal rz-setup rz-setup-aendern rz-video-hilfe">
      <PageTitle title={tr("videoHelpTitle")} onBack={p.onBack} backAlways backLabel={p.backLabel} />
      <p class="rz-ue-info">{tr("videoHelpIntro")}</p>
      {VIDEO_HELP.map((s) => (
        <section key={s.heading} aria-labelledby={`rz-vh-${s.heading}`}>
          <h2 id={`rz-vh-${s.heading}`} class="rz-setup-unter">
            {tr(s.heading)}
          </h2>
          {s.text && <p>{tr(s.text)}</p>}
          {s.items && (
            <ul>
              {s.items.map((k) => (
                <li key={k}>{tr(k)}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
