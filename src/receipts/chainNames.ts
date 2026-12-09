// The common German chains the general reader (src/receipts/genericLayout.ts) looks for in the head of a receipt (the lines before the first item
// line, never an item, tax or total line) and that the review offers as suggestions for the store field (ADR 0014, owner decision of 09.12.2026).
// The name that stands first in the head wins, not the first entry of the list. A name that is also a brand of a product (Müller, Hit, Alnatura,
// Netto, Real, dm) counts only in the form a store prints it. Bare "Aldi" is none of them: Aldi Nord and Aldi Süd are two stores, so the review asks.
// The spelling is the registry's where the plugin has the chain (EDEKA), so the saved name matches. Pure, tested in tests/receipts/genericLayout.test.ts.
import { chainOf } from "../chains";

interface Known {
  name: string;
  /** How the name is printed in a head; the text is the head lines joined by line breaks (`^` and `$` mean a head line). */
  match: RegExp;
}

const KNOWN: readonly Known[] = [
  { name: "Marktkauf", match: /\bmarktkauf\b/i },
  { name: "Bio Company", match: /\bbio\s+company\b/i },
  { name: "Alnatura", match: /\balnatura\s+super\s+natur\s+markt\b|^\s*alnatura\s*$/im },
  { name: "Aldi Nord", match: /\baldi\s+nord\b/i },
  { name: "Aldi Süd", match: /\baldi\s+s(?:ü|ue|u)d\b/i },
  { name: "Lidl", match: /\blidl\b/i },
  { name: "Netto", match: /\bnetto\s+(?:marken-?discount|city)\b|^\s*netto\s*$/im },
  { name: "Norma", match: /\bnorma\b/i },
  { name: "Edeka", match: /\bedeka\b/i },
  { name: "Kaufland", match: /\bkaufland\b/i },
  { name: "REWE", match: /\brewe\b/i },
  { name: "Penny", match: /\bpenny\b/i },
  { name: "dm", match: /\bdm-(?:drogerie|markt)\b|^\s*dm\s*$/im },
  { name: "Rossmann", match: /\brossmann\b/i },
  { name: "Müller", match: /\bm(?:ü|ue)ller\s+(?:drogerie|handels)|\bdrogerie\s+m(?:ü|ue)ller\b/i },
  { name: "Globus", match: /\bglobus\b/i },
  { name: "Real", match: /\breal,-|^\s*real\s*$|\breal\s+(?:sb|markt)\b/im },
  { name: "Tegut", match: /\btegut\b/i },
  { name: "Hit", match: /\bhit\s+(?:markt|handelsgruppe)\b/i },
  { name: "Famila", match: /\bfamila\b/i },
  { name: "Denns", match: /\bdenn'?s\b/i },
];

const shown = (name: string): string => chainOf(name)?.name ?? name;

/** The names as suggestions for the store field of the review. */
export const COMMON_CHAINS: readonly string[] = KNOWN.map((k) => shown(k.name)).sort((a, b) =>
  a.localeCompare(b, "de"),
);

/** The chain named in the head text (head lines joined by line breaks), the one that stands first; undefined when none of the common chains is there. */
export function chainInHead(head: string): string | undefined {
  let best: { name: string; at: number } | undefined;
  for (const k of KNOWN) {
    const at = head.search(k.match);
    if (at >= 0 && (!best || at < best.at)) best = { name: k.name, at };
  }
  return best && shown(best.name);
}

/** Is this one of the common chains (by its name, in any case)? The review does not ask to confirm those. */
export const isCommonChain = (name: string): boolean => {
  const n = name.trim().toLowerCase();
  return COMMON_CHAINS.some((c) => c.toLowerCase() === n);
};
