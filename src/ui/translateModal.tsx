// "Translate recipe" (issue #10): the own AI writes a translation as a new note linked to the original.
import { useState } from "preact/hooks";
import { Modal } from "./shared";
import { Icon } from "./icons";
import { AiPicker, describedBy, pickHint, useAiPick, type AiChoiceApi } from "./aiPicker";
import { tr } from "../i18n";
import { failedText } from "../failedText";
import type { RecipeView } from "../types";

const SUGGESTIONS = ["English", "Deutsch", "Español", "Français", "Italiano", "Português", "Nederlands", "Polski"];

export function TranslateModal(p: {
  r: RecipeView;
  /** Translates into `language` with the AI the user chose (`aiId`, read at the click). */
  onTranslate: (language: string, aiId?: string) => Promise<{ ok: boolean; message?: string }>;
  aiChoice?: AiChoiceApi;
  onCloseView: () => void;
}) {
  const [language, setLanguage] = useState("");
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string>();
  const ai = useAiPick(p.aiChoice);
  return (
    <Modal
      title={tr("translateTitle")}
      onCloseView={p.onCloseView}
      id="rz-uebersetzen-titel"
      footer={
        <>
          <AiPicker pick={ai.pick} choose={ai.choose} id="rz-uebersetzen-ki" name={tr("aiPickTranslate")} />
          <button type="button" class="rz-knopf" onClick={p.onCloseView}>
            {tr("cancel")}
          </button>
          <button
            type="button"
            class="rz-knopf rz-knopf-haupt"
            disabled={running || !language.trim()}
            aria-describedby={describedBy(pickHint(ai.pick, "rz-uebersetzen-ki"))}
            onClick={() => {
              // The choice is read at the click; a stale one (another open view changed it) is drawn again and nothing is sent.
              const aiNow = ai.now();
              if (aiNow === null) return;
              void (async () => {
                setRunning(true);
                setMessage(undefined);
                let r: { ok: boolean; message?: string };
                try {
                  r = await p.onTranslate(language.trim(), aiNow);
                } catch (e) {
                  r = { ok: false, message: failedText(e) };
                } finally {
                  setRunning(false);
                }
                if (!r.ok) setMessage(r.message);
              })();
            }}
          >
            {running ? <Icon n="lader" large={16} /> : <Icon n="funken" large={16} />}
            {running ? tr("translateRunning") : tr("translateRun")}
          </button>
        </>
      }
    >
      <p class="rz-leise">{tr("translateIntro", { title: p.r.title })}</p>
      {p.r.improving && <p class="rz-hinweis rz-hinweis-warn">{tr("translateFirstVersion")}</p>}
      <label class="rz-feld">
        <span class="rz-feld-name">{tr("translateLanguage")}</span>
        <input
          type="text"
          list="rz-sprachen"
          value={language}
          placeholder={tr("translatePlaceholder")}
          onInput={(ev) => setLanguage((ev.target as HTMLInputElement).value)}
        />
        <datalist id="rz-sprachen">
          {SUGGESTIONS.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </label>
      {message && (
        <p class="rz-hinweis rz-hinweis-warn">
          <Icon n="warnung" large={16} />
          {message}
        </p>
      )}
    </Modal>
  );
}
