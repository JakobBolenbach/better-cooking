// The dialog to add, change or delete a card (issue #238, ADR 0012): name, number, type and an optional photo. The photo
// is saved in the vault only when the card is saved. Written with compare and set: if the card changed in the note while the
// dialog was open, nothing is overwritten, the card is loaded again and the user tries once more. Deleting names the lines of
// the user's own in the section that go with it. State and actions are in src/ui/cardForm.ts. Part of the UI from
// src/ui/cardsPage.tsx, without Obsidian.
import type { CardEntry } from "../cardsNote";
import { tr } from "../i18n";
import { CardFields } from "./cardFields";
import { useCardForm, type CardForm } from "./cardForm";
import type { CardDialog, CardsApi } from "./cardsUi";
import { Icon } from "./icons";
import { Modal } from "./shared";

/** The question before a card is deleted: its name and the lines of the user's that go with it. */
function removeQuestion(c: CardEntry): string {
  if (c.extra === 0) return tr("cardsRemoveAsk", { name: c.name });
  return c.extra === 1
    ? tr("cardsRemoveAskOne", { name: c.name })
    : tr("cardsRemoveAskMany", { name: c.name, n: c.extra });
}

function Footer(p: { form: CardForm; onClose: () => void }) {
  const { form } = p;
  if (form.asking)
    return (
      <>
        <button type="button" class="rz-knopf" disabled={form.busy} onClick={() => form.setAsking(false)}>
          {tr("cancel")}
        </button>
        <button type="button" class="rz-knopf rz-knopf-haupt" disabled={form.busy} onClick={() => void form.remove()}>
          {tr("cardsRemoveYes")}
        </button>
      </>
    );
  return (
    <>
      {form.before && (
        <button
          type="button"
          class="rz-knopf rz-kk-loeschen"
          disabled={form.busy || form.gone}
          onClick={() => form.setAsking(true)}
        >
          <Icon n="papierkorb" large={14} />
          {tr("cardsRemove")}
        </button>
      )}
      <button type="button" class="rz-knopf" onClick={p.onClose}>
        {tr("cancel")}
      </button>
      <button type="button" class="rz-knopf rz-knopf-haupt" disabled={form.blocked} onClick={() => void form.save()}>
        {tr("cardSave")}
      </button>
    </>
  );
}

export function CardDialogModal(p: {
  dialog: CardDialog;
  api: CardsApi;
  cards: CardEntry[];
  current: (c: CardEntry) => CardEntry | undefined;
  onClose: () => void;
}) {
  const form = useCardForm(p);
  const onEnter = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || e.isComposing || form.blocked) return;
    e.preventDefault();
    void form.save();
  };
  const title = form.before ? tr("cardsEditTitle") : tr("cardsAddTitle");
  return (
    <Modal title={title} onCloseView={p.onClose} id="rz-kk-titel" footer={<Footer form={form} onClose={p.onClose} />}>
      {form.asking && form.before ? (
        <p class="rz-hinweis rz-hinweis-warn">{removeQuestion(form.before)}</p>
      ) : (
        <CardFields form={form} api={p.api} onEnter={onEnter} />
      )}
      {form.message && (
        <p class="rz-hinweis rz-hinweis-warn" role="alert">
          <Icon n="warnung" large={16} />
          {form.message}
        </p>
      )}
    </Modal>
  );
}
