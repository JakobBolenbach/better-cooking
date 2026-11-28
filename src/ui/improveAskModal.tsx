// The short question before "Improve with …" for a note without a link (#171): the recipe's text goes to the processor,
// and the user is told so before it is sent. With a link nothing is asked (the link is what goes). Part of the UI from
// src/ui/App.tsx (Preact).
import { useState } from "preact/hooks";
import { Modal } from "./shared";
import { Icon } from "./icons";
import { Warning } from "./changeList";
import { tr } from "../i18n";
import { processorName } from "../processor";

export function ImproveAskModal(p: {
  processor: "claude" | "github";
  /** Sends the job; the answer is the message if it was refused. */
  onSend: () => Promise<{ ok: boolean; message?: string }>;
  onCloseView: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const name = processorName(p.processor);
  const send = async () => {
    if (busy) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const r = await p.onSend();
      if (r.ok) return p.onCloseView();
      setMessage(r.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={tr("improveNowMenu", { processor: name })}
      onCloseView={p.onCloseView}
      id="rz-verbessern-titel"
      footer={
        <>
          <button type="button" class="rz-knopf" onClick={p.onCloseView}>
            {tr("cancel")}
          </button>
          <button type="button" class="rz-knopf rz-knopf-haupt" disabled={busy} onClick={() => void send()}>
            {busy ? <Icon n="lader" large={16} className="rz-dreht" /> : <Icon n="rechts" large={16} />}
            {tr("feedbackSend", { name })}
          </button>
        </>
      }
    >
      <p>{tr("improveAskText", { processor: name })}</p>
      {p.processor === "github" && <p class="rz-leise">{tr("improveAskGithub")}</p>}
      {message && <Warning text={message} />}
    </Modal>
  );
}
