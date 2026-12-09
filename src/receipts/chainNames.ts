// The common German chains the general reader (src/receipts/genericLayout.ts) looks for among the first lines of a receipt, and that the review
// offers as suggestions for the store field (ADR 0014, owner decision of 09.12.2026). The first entry that matches wins, so a name that often
// stands next to another one (Marktkauf, Bio Company) comes before it. Bare "Aldi" is none of them: Aldi Nord and Aldi Süd are two stores, so the
// review asks. Pure, tested in tests/receipts/genericLayout.test.ts.

interface Known {
  name: string;
  /** How the name is printed. */
  match: RegExp;
}

const KNOWN: readonly Known[] = [
  { name: "Marktkauf", match: /\bmarktkauf\b/i },
  { name: "Bio Company", match: /\bbio\s+company\b/i },
  { name: "Alnatura", match: /\balnatura\b/i },
  { name: "Aldi Nord", match: /\baldi\s+nord\b/i },
  { name: "Aldi Süd", match: /\baldi\s+s(?:ü|ue|u)d\b/i },
  { name: "Lidl", match: /\blidl\b/i },
  { name: "Netto", match: /\bnetto\b/i },
  { name: "Norma", match: /\bnorma\b/i },
  { name: "Edeka", match: /\bedeka\b/i },
  { name: "Kaufland", match: /\bkaufland\b/i },
  { name: "REWE", match: /\brewe\b/i },
  { name: "Penny", match: /\bpenny\b/i },
  { name: "dm", match: /\bdm(?:-drogerie)?\b/i },
  { name: "Rossmann", match: /\brossmann\b/i },
  { name: "Müller", match: /\bm(?:ü|ue)ller\b/i },
  { name: "Globus", match: /\bglobus\b/i },
  { name: "Real", match: /\breal\b/i },
  { name: "Tegut", match: /\btegut\b/i },
  { name: "Hit", match: /\bhit\b/i },
  { name: "Famila", match: /\bfamila\b/i },
  { name: "Denns", match: /\bdenn'?s\b/i },
];

/** The names as suggestions for the store field of the review. */
export const COMMON_CHAINS: readonly string[] = KNOWN.map((k) => k.name).sort((a, b) => a.localeCompare(b, "de"));

/** The chain named in the head text, or undefined when none of the common chains is there. */
export const chainInHead = (head: string): string | undefined => KNOWN.find((k) => k.match.test(head))?.name;

/** Is this one of the common chains (by its name, in any case)? The review does not ask to confirm those. */
export const isCommonChain = (name: string): boolean => {
  const n = name.trim().toLowerCase();
  return KNOWN.some((k) => k.name.toLowerCase() === n);
};
