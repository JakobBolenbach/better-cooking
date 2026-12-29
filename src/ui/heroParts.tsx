// The parts of the recipe page header that only show data of the note: image with credit, key facts, source line.
import { creditParts } from "../coverCredit";
import { tr } from "../i18n";
import { processorName } from "../processor";
import { scaledResult } from "../quantities";
import { readWayKey, wayOfNote } from "../readWay";
import { hostOf } from "../source";
import { timeShort } from "../timeShort";
import type { RecipeView } from "../types";
import { Icon } from "./icons";
import { Image } from "./shared";

export function HeroImage({ r }: { r: RecipeView }) {
  return (
    <div class="rz-held-bild">
      <Image src={r.imageSrc} alt={r.title} />
      {r.coverCredit && r.imageSrc && (
        <p class="rz-bildnachweis">
          {creditParts(r.coverCredit).map((c) =>
            c.href ? (
              <a href={c.href} target="_blank" rel="noopener">
                {c.text}
              </a>
            ) : (
              c.text
            ),
          )}
        </p>
      )}
    </div>
  );
}

export function HeroFacts({ r, faktor }: { r: RecipeView; faktor: number }) {
  return (
    <ul class="rz-fakten">
      {r.timeTotal && (
        <li>
          <Icon n="uhr" />
          <span>
            <b>{timeShort(r.timeTotal)}</b> {tr("total")}
          </span>
        </li>
      )}
      {r.timeActive && (
        <li>
          <Icon n="besteck" />
          <span>
            <b>{timeShort(r.timeActive)}</b> {tr("active")}
          </span>
        </li>
      )}
      {r.result && (
        <li>
          <Icon n="personen" />
          <span>
            <b>{scaledResult(r.result, r.servings, faktor)}</b>
          </span>
        </li>
      )}
    </ul>
  );
}

export function HeroSource({
  r,
  improveNow,
}: {
  r: RecipeView;
  improveNow?: { processor: "claude" | "github"; onClick: () => void };
}) {
  const host = r.source ? hostOf(r.source) : undefined;
  const way = wayOfNote(r);
  if (!r.author && !r.source && !way) return null;
  return (
    <p class="rz-quelle">
      {r.author && <span>{r.author}</span>}
      {r.source && (
        <a href={r.source} target="_blank" rel="noopener">
          <Icon n="extern" large={14} />
          {host ?? tr("source")}
        </a>
      )}
      {way && <span class="rz-weg">{tr(r.translationOf && way === "ai" ? "readTranslated" : readWayKey(way))}</span>}
      {way && improveNow && (
        <button type="button" class="rz-knopf rz-knopf-klein" onClick={improveNow.onClick}>
          <Icon n="funken" large={14} />
          {tr("improveNowMenu", { processor: processorName(improveNow.processor) })}
        </button>
      )}
    </p>
  );
}
