// The page "Cards" (issue #238, ADR 0012): the loyalty cards of the cards note as a list; tapping one shows it full
// screen at the till, the pencil changes it, "Add card" makes a new one. The note stays the storage.
// Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import { useEffect, useMemo } from "preact/hooks";
import { cardTypeLabel, readCards, type Card } from "../cardsNote";
import { language, tr } from "../i18n";
import { CardDialogModal } from "./cardDialog";
import { CardScreen } from "./cardScreen";
import type { CardsApi, CardsUi } from "./cardsUi";
import { Icon } from "./icons";
import { PageTitle } from "./pageTitle";

const subtitle = (c: Card): string => {
  const parts = [c.type ? cardTypeLabel(c.type, language()) : "", c.photo ? tr("cardPhoto") : ""];
  return parts.filter(Boolean).join(" · ");
};

export function CardsPage(p: { api: CardsApi; ui: CardsUi; onBack: () => void }) {
  const cards = useMemo(() => readCards(p.api.text), [p.api.text]);
  const { ui } = p;
  const shown = cards.find((c) => c.name === ui.shown);
  // A card that is gone (the note changed, e.g. by sync) is no longer shown.
  useEffect(() => {
    if (ui.shown && !shown) ui.setShown(null);
  }, [ui.shown, shown]);
  return (
    <div class="rz-uebersicht rz-karten">
      <PageTitle
        title={tr("pageCards")}
        note={{ label: tr("cardsOpenNote"), onOpen: p.api.onOpenNote }}
        onBack={p.onBack}
      />
      <p class="rz-ue-info">{tr("cardsIntro")}</p>
      <p class="rz-hinweis rz-hinweis-warn">
        <Icon n="warnung" large={16} />
        {tr("cardsWarn")}
      </p>
      {cards.length === 0 ? (
        <p class="rz-leise">{tr("cardsEmpty")}</p>
      ) : (
        <ul class="rz-karten-liste">
          {cards.map((c) => (
            <li key={c.name} class="rz-karte-zeile">
              <button
                type="button"
                class="rz-karte-knopf"
                aria-label={tr("cardsOpenCard", { name: c.name })}
                onClick={() => ui.setShown(c.name)}
              >
                <Icon n="etikett" large={20} />
                <span class="rz-karte-text">
                  <span class="rz-karte-name">{c.name}</span>
                  <span class="rz-leise">{subtitle(c)}</span>
                </span>
              </button>
              <button
                type="button"
                class="rz-symbol"
                aria-label={tr("cardsEditCard", { name: c.name })}
                onClick={() => ui.setDialog({ kind: "edit", card: c })}
              >
                <Icon n="stift" large={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div>
        <button type="button" class="rz-knopf rz-knopf-haupt" onClick={() => ui.setDialog({ kind: "add" })}>
          <Icon n="plus" large={16} />
          {tr("cardsAdd")}
        </button>
      </div>
      {shown && <CardScreen card={shown} api={p.api} onClose={() => ui.setShown(null)} />}
      {ui.dialog && (
        <CardDialogModal
          dialog={ui.dialog}
          api={p.api}
          taken={cards.map((c) => c.name)}
          onClose={() => ui.setDialog(null)}
        />
      )}
    </div>
  );
}
