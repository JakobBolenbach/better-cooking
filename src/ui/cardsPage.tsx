// The page "Cards" (issue #238, ADR 0012): the loyalty cards of the cards note as a list; tapping one shows it full
// screen at the till, the pencil changes it, "Add card" makes a new one. The note stays the storage.
// Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import { useEffect, useMemo } from "preact/hooks";
import { cardTypeLabel, readCards, type CardEntry } from "../cardsNote";
import { language, tr } from "../i18n";
import { CardDialogModal } from "./cardDialog";
import { CardScreen } from "./cardScreen";
import type { CardsApi, CardsUi } from "./cardsUi";
import { Icon } from "./icons";
import { ListConflict } from "./listConflict";
import { PageTitle } from "./pageTitle";

const subtitle = (c: CardEntry): string => {
  const parts = [c.type ? cardTypeLabel(c.type, language()) : "", c.photo ? tr("cardPhoto") : ""];
  return parts.filter(Boolean).join(" · ");
};

function Row(p: { c: CardEntry; ui: CardsUi }) {
  const { c, ui } = p;
  return (
    <li class="rz-kk-zeile">
      <button
        type="button"
        class="rz-kk-knopf"
        aria-label={tr("cardsOpenCard", { name: c.name })}
        onClick={() => ui.setShown({ index: c.index, name: c.name })}
      >
        <Icon n="karte" large={20} />
        <span class="rz-kk-text">
          <span class="rz-kk-name">{c.name}</span>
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
  );
}

export function CardsPage(p: { api: CardsApi; ui: CardsUi; onBack: () => void; backLabel?: string }) {
  const cards = useMemo(() => readCards(p.api.text), [p.api.text]);
  const { ui } = p;
  const shown = ui.shown && cards.find((c) => c.index === ui.shown!.index && c.name === ui.shown!.name);
  // A card that is gone (the note changed, e.g. by sync) is no longer shown.
  useEffect(() => {
    if (ui.shown && !shown) ui.setShown(null);
  }, [ui.shown, shown]);
  const current = (c: CardEntry) => readCards(p.api.text).find((x) => x.index === c.index && x.name === c.name);
  return (
    <div class="rz-uebersicht rz-seite-schmal rz-kk">
      <PageTitle
        title={tr("pageCards")}
        note={{ label: tr("cardsOpenNote"), onOpen: p.api.onOpenNote }}
        onBack={p.onBack}
        backLabel={p.backLabel}
      />
      {p.api.conflict && <ListConflict kind="cards" files={p.api.conflict} onChoose={(f) => p.api.onChooseNote?.(f)} />}
      <p class="rz-ue-info">{tr("cardsIntro")}</p>
      <p class="rz-hinweis rz-hinweis-warn">
        <Icon n="warnung" large={16} />
        {tr("cardsWarn")}
      </p>
      {cards.length === 0 ? (
        <p class="rz-leise">{tr("cardsEmpty")}</p>
      ) : (
        <ul class="rz-kk-liste">
          {cards.map((c) => (
            <Row key={`${c.index}-${c.name}`} c={c} ui={ui} />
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
          cards={cards}
          current={current}
          onClose={() => ui.setDialog(null)}
        />
      )}
    </div>
  );
}
