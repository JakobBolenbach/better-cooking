// Fetching recipes: import modal, running jobs as cards and their buttons.
// Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import { useEffect, useMemo, useState } from "preact/hooks";
import { detectSource, findDuplicate, type Kind } from "../source";
import type { SocialRoute } from "../socialFlow";
import type { Job, RecipeView, ImportResult } from "../types";
import { missText } from "../socialOutcome";
import { jobError, processorName, jobFailed, jobState, SLOW_MIN, type ActiveProcessor } from "../processor";
import { Image, Modal, useTick } from "./shared";
import { Icon, type IconName } from "./icons";
import { locale, tr } from "../i18n";
import { failedText } from "../failedText";
import { syncButtonJob, syncHintDue, type SyncRun } from "../importSync";
import { NoGitHint, type SyncProp } from "./syncButton";
import { JobButtons } from "./jobButtons";
import { AiPicker, describedBy, pickHint, useAiPick, type AiChoiceApi } from "./aiPicker";
import { removable, type JobActions } from "./jobActions";

/** "Pull now" for a card: the hint on every card, the button only on the first running one (issue #82). */
export const syncProp = (jobs: Job[], a: Job, run?: SyncRun): SyncProp | undefined =>
  run ? { run, button: syncButtonJob(jobs, Date.now()) === a.id } : undefined;

export function JobCard(p: { a: Job; actions: JobActions; sync?: SyncProp }) {
  const { a, actions, sync } = p;
  const kind = detectSource(a.input);
  const now = useTick();
  const state = jobState(a, now);
  const title = state === "fehler" ? tr("jobFailed") : state === "langsam" ? tr("jobSlow") : tr("jobRunning");
  return (
    <div
      class={`rz-karte rz-karte-auftrag${state === "fehler" ? " fehler" : ""}${state === "langsam" ? " langsam" : ""}`}
      role="status"
    >
      <span class="rz-karte-bild rz-auftrag-bild">
        {state === "fehler" ? <Icon n="warnung" large={28} /> : <Icon n="lader" large={28} className="rz-dreht" />}
      </span>
      <span class="rz-karte-text">
        <span class="rz-karte-titel">{title}</span>
        <span class="rz-karte-meta">
          <span>{kind.label}</span>
          <span>{a.processor === "claude" ? "Claude" : "GitHub"}</span>
          <span>
            {tr("since", {
              time: new Date(a.since).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }),
            })}
          </span>
        </span>
        {state === "fehler" && <span class="rz-karte-grund">{jobError(a)}</span>}
        {state === "laeuft" && a.local && <span class="rz-karte-grund">{missText(a.local, a.processor)}</span>}
        {state === "langsam" && <span class="rz-karte-grund">{tr("slowHint", { n: SLOW_MIN })}</span>}
        {state === "laeuft" &&
          syncHintDue(a, now) &&
          (sync ? (
            <span class="rz-karte-grund">
              {tr(sync.button ? "waitingForSync" : "waitingForSyncPlain", { processor: processorName(a.processor) })}
            </span>
          ) : (
            <NoGitHint />
          ))}
        <JobButtons a={a} actions={actions} sync={sync} />
      </span>
      {!removable(a, actions) && (
        <button type="button" class="rz-karte-weg" aria-label={tr("removeJob")} onClick={() => actions.onJobGone(a.id)}>
          <Icon n="x" large={14} />
        </button>
      )}
    </div>
  );
}

/** The kinds of link whose video a processor may watch. */
const VIDEO_KINDS: readonly string[] = ["instagram", "tiktok", "youtube"];

export function ImportModal(p: {
  recipes: RecipeView[];
  jobs: Job[];
  processor: ActiveProcessor | null;
  status?: { short: string; long: string; notReady?: string };
  /** The way for a social media link; without it social media counts as needing the processor. */
  route?: (kind: Kind) => SocialRoute | null;
  /** `aiId`: the AI the user chose for reading with the own AI (read at the click); undefined: none was offered. */
  onImport: (input: string, aiId?: string) => Promise<ImportResult>;
  /** The choice of the AI for this action (ADR 0022, kind `import`); unset without a plugin. */
  aiChoice?: AiChoiceApi;
  /** A send went through (the first-start guide waits for it, #225). */
  onImported?: (r: ImportResult) => void;
  onCloseView: () => void;
  onOpenNote: (path: string) => void;
  /** Opens the explanation "How video reading works" (ADR 0011); shown for a video post when a processor is set up. */
  onVideoHelp?: () => void;
  actions: JobActions;
  /** Reports whether the user has typed something (the page does not change over it without a word). */
  onDirty?: (dirty: boolean) => void;
}) {
  const [input, setInput] = useState("");
  useEffect(() => {
    p.onDirty?.(!!input.trim());
  }, [input]);
  useEffect(() => () => p.onDirty?.(false), []);
  const [anyway, setAnyway] = useState(false);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; warning?: boolean; text: string; job?: string } | null>(null);
  const e = useMemo(() => detectSource(input), [input]);
  const duplicate = useMemo(() => findDuplicate(e, p.recipes), [e, p.recipes]);
  const openEquals = p.jobs.find((a) => !jobFailed(a) && a.key && a.key === e.key);
  // Recipe websites and social media posts are read in the plugin; pasted text too when no processor is set up
  // (offline rules, #15). Only Claude or GitHub chosen on purpose take a social media link as a job.
  const route = p.route?.(e.kind) ?? null;
  const via = route ? (route.via === "processor" ? route.processor : null) : p.processor;
  const local = route?.via === "local" ? route : null;
  const facebook = route?.via === "facebook";
  const offlineText = e.kind === "text" && !via;
  const direct = e.kind === "webseite" || offlineText || !!local;
  const locked = e.kind === "leer" || running || (!via && !direct) || (!!duplicate && !anyway) || !!openEquals;
  // The own AI reads on this route (the picker stands beside the button); on any other route it is not used and not shown.
  const ownAi = e.kind !== "leer" && (via === "ai" || !!local?.ai);
  const ai = useAiPick(p.aiChoice);
  const NEEDS: Record<string, string> = { schema: tr("needSchema"), apify: tr("needApify"), ki: tr("needAi") };
  const ICON: Record<string, IconName> = {
    instagram: "bild",
    tiktok: "bild",
    youtube: "play",
    facebook: "bild",
    pinterest: "bild",
    webseite: "link",
    text: "notiz",
  };
  const submit = async () => {
    if (locked) return;
    // The choice is read at the click; a stale one (another open view changed it) is drawn again and nothing is sent.
    const aiNow = ai.now(ownAi);
    if (aiNow === null) return;
    setRunning(true);
    setMessage(null);
    let r: ImportResult;
    try {
      r = await p.onImport(input.trim(), aiNow);
    } catch (err) {
      r = { ok: false, message: failedText(err) };
    } finally {
      setRunning(false);
    }
    if (r.ok) {
      setMessage({
        ok: true,
        warning: r.warning,
        job: r.job,
        text: r.message ?? tr("jobOnItsWay"),
      });
      setInput("");
      setAnyway(false);
      p.onImported?.(r);
    } else setMessage({ ok: false, text: r.message ?? tr("failed") });
  };
  return (
    <Modal
      title={tr("fetchRecipe")}
      onCloseView={p.onCloseView}
      id="rz-import-titel"
      footer={
        <>
          <button type="button" class="rz-knopf" onClick={p.onCloseView}>
            {tr("close")}
          </button>
          {ownAi && <AiPicker pick={ai.pick} choose={ai.choose} id="rz-import-ki" name={tr("aiPickRead")} />}
          <button
            type="button"
            class="rz-knopf rz-knopf-haupt"
            disabled={locked}
            aria-describedby={describedBy(ownAi ? pickHint(ai.pick, "rz-import-ki") : "")}
            onClick={() => void submit()}
          >
            {running ? <Icon n="lader" large={16} className="rz-dreht" /> : <Icon n="funken" large={16} />}
            {tr("fetch")}
          </button>
        </>
      }
    >
      <label class="rz-feld">
        <span class="rz-feld-name">{tr("linkOrText")}</span>
        <textarea
          rows={input.includes("\n") ? 6 : 2}
          placeholder={tr("importPlaceholder")}
          value={input}
          onInput={(ev) => {
            setInput((ev.target as HTMLTextAreaElement).value);
            setAnyway(false);
            setMessage(null);
          }}
          onKeyDown={(ev) => {
            if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) void submit();
          }}
        />
      </label>

      {e.kind !== "leer" && (
        <div class="rz-erkennung" aria-live="polite">
          <span class="rz-erkennung-icon">
            <Icon n={ICON[e.kind] ?? "link"} />
          </span>
          <div>
            <p class="rz-erkennung-art">{tr("detected", { label: e.label })}</p>
            <p class="rz-leise">
              {offlineText
                ? [tr("procTextOffline"), p.status?.notReady].filter(Boolean).join(" ")
                : facebook
                  ? tr("socialFacebook")
                  : local && e.kind !== "pinterest"
                    ? [tr(local.ai ? "procSocialLocalAi" : "procSocialLocal"), p.status?.notReady]
                        .filter(Boolean)
                        .join(" ")
                    : e.processor}
            </p>
            {p.onVideoHelp && p.processor === "claude" && VIDEO_KINDS.includes(e.kind) && (
              <p class="rz-leise">
                {tr("videoHelpImportLine")}{" "}
                <button type="button" class="rz-link" onClick={p.onVideoHelp}>
                  {tr("videoHelpImportLink")}
                </button>
              </p>
            )}
            {local?.run && local.fallback && (
              <p class="rz-leise">{tr("procRunAlways", { processor: processorName(local.fallback) })}</p>
            )}
            <p class="rz-erkennung-braucht">
              {(offlineText || local || facebook ? [] : e.needs).map((b) => (
                <span key={b} class="rz-pille">
                  {b === "ki" && <Icon n="funken" large={12} />}
                  {NEEDS[b]}
                </span>
              ))}
              <span class="rz-pille rz-pille-weg">
                {direct
                  ? `${local?.ai ? tr("viaPluginAi") : tr("viaPlugin")}${local?.fallback ? tr("viaThen", { processor: processorName(local.fallback) }) : ""}`
                  : via === "claude"
                    ? tr("viaClaude")
                    : via === "github"
                      ? tr("viaGithub")
                      : via === "ai"
                        ? tr("viaAi")
                        : (p.status?.short ?? tr("viaNone"))}
              </span>
            </p>
          </div>
        </div>
      )}

      {duplicate && (
        <div class="rz-dublette" role="alert">
          <Image src={duplicate.imageSrc} alt="" className="rz-dublette-bild" />
          <div>
            <p class="rz-erkennung-art">{tr("alreadySaved", { title: duplicate.title })}</p>
            <p class="rz-leise">{tr("sameSource")}</p>
            <div class="rz-zeile">
              <button type="button" class="rz-knopf rz-knopf-klein" onClick={() => p.onOpenNote(duplicate.path)}>
                {tr("open")}
              </button>
              <label class="rz-haken-zeile">
                <input
                  type="checkbox"
                  checked={anyway}
                  onChange={(ev) => setAnyway((ev.target as HTMLInputElement).checked)}
                />
                {tr("fetchAnyway")}
              </label>
            </div>
          </div>
        </div>
      )}
      {openEquals && <p class="rz-hinweis">{tr("alreadyFetching")}</p>}
      {!via && e.kind !== "leer" && !direct && !facebook && (
        <p class="rz-hinweis rz-hinweis-warn">
          <Icon n="warnung" large={16} />
          {p.status?.long ?? tr("noProcessorHint")}
        </p>
      )}
      {message && (
        <p class={`rz-hinweis${message.ok && !message.warning ? " rz-hinweis-ok" : " rz-hinweis-warn"}`}>
          {message.text}
        </p>
      )}

      {p.jobs.length > 0 && (
        <div class="rz-auftraege">
          <h3 class="rz-gruppe-titel">{tr("jobs")}</h3>
          <ul>
            {p.jobs.map((a) => (
              <li key={a.id} class={jobFailed(a) ? "fehler" : ""}>
                {jobFailed(a) ? <Icon n="warnung" large={16} /> : <Icon n="lader" large={16} className="rz-dreht" />}
                <span class="rz-auftrag-text">
                  <span>
                    {detectSource(a.input).label} · {a.processor === "claude" ? "Claude" : "GitHub"} ·{" "}
                    {tr("since", {
                      time: new Date(a.since).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }),
                    })}
                  </span>
                  {jobFailed(a) && <span class="rz-leise">{jobError(a)}</span>}
                  {jobState(a, Date.now()) === "laeuft" && a.local && a.id !== message?.job && (
                    <span class="rz-leise">{missText(a.local, a.processor)}</span>
                  )}
                  <JobButtons a={a} actions={p.actions} sync={syncProp(p.jobs, a, p.actions.onSyncNow)} />
                </span>
                {!removable(a, p.actions) && (
                  <button
                    type="button"
                    class="rz-symbol"
                    aria-label={tr("removeJob")}
                    onClick={() => p.actions.onJobGone(a.id)}
                  >
                    <Icon n="x" large={14} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
