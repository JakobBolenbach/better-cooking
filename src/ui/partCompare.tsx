// A part of a recipe before and after a fresh reading (issue #176): readable, no Markdown source, no internal format.
// Texts come from a processor or an AI: shown as text (bold and links like on the recipe page), never run.
import { Disclosure } from "./disclosure";
import { Inline } from "./shared";
import { tr } from "../i18n";
import type { PartCompare, PartView } from "../changeView";

/** One version of a part: ingredient groups with their title, numbered steps, bullet tips, plain text. */
export function PartBody({ view }: { view?: PartView }) {
  if (!view) return <p class="rz-leise">{tr("reviewEmpty")}</p>;
  switch (view.kind) {
    case "text":
      return (
        <p>
          <Inline text={view.text} />
        </p>
      );
    case "ingredients":
      return (
        <>
          {view.groups.map((g, i) => (
            <div key={i}>
              {g.title && <h5 class="rz-teil-zwischen">{g.title}</h5>}
              <ul>
                {g.ingredients.map((x, k) => (
                  <li key={k}>
                    <Inline text={x} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      );
    case "steps":
      return (
        <ol>
          {view.steps.map((s, i) => (
            <li key={i}>
              {s.title && <strong>{s.title}: </strong>}
              <Inline text={s.text} />
            </li>
          ))}
        </ol>
      );
    case "tips":
      return (
        <ul>
          {view.items.map((t, i) => (
            <li key={i}>
              <Inline text={t} />
            </li>
          ))}
        </ul>
      );
  }
}

/** "Before and after" of a part: folded, the two versions one under the other (a phone has no room for two columns). */
export function PartCompareView({ compare, name }: { compare: PartCompare; name: string }) {
  // The two versions can scroll: they are reachable by keyboard and named for a screen reader.
  return (
    <Disclosure
      class="rz-vorher-nachher"
      closedLabel={tr("reviewLook", { part: name })}
      openLabel={tr("reviewLook", { part: name })}
    >
      <section class="rz-vn-vorher" tabIndex={0} role="region" aria-label={`${tr("reviewBefore")}: ${name}`}>
        <h4 class="rz-vn-titel">{tr("reviewBefore")}</h4>
        <PartBody view={compare.before} />
      </section>
      <section class="rz-vn-nachher" tabIndex={0} role="region" aria-label={`${tr("reviewAfter")}: ${name}`}>
        <h4 class="rz-vn-titel">{tr("reviewAfter")}</h4>
        <PartBody view={compare.after} />
      </section>
      {compare.stepItems && <p class="rz-leise">{tr("reviewStepItems")}</p>}
    </Disclosure>
  );
}
