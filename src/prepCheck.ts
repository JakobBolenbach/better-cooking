// Does a recipe have a preparation at all? A caption that lists the ingredients and says "preheat the oven" has steps
// on paper, but the actual preparation is shown only in the video (#220). A step only sets the oven, lines a tray or
// serves; a recipe whose steps are all like this counts as having no preparation. When in doubt the recipe counts as
// complete: a step with any cooking action (mix, bake, add, rühren, backen …) is preparation, whatever else it says,
// and a step is never judged by whether it names an ingredient ("Mix everything, bake 20 minutes" names none).
// Pure function without Obsidian, tested in tests/prepCheck.test.ts.

/** A sentence starts like this (after a connecting word): setting the oven, preparing the tin, serving. */
const PERIPHERAL = new RegExp(
  `^(?:(?:then|now|first|finally|lastly|and|zuerst|dann|danach|zum schluss|am ende|und)\\s+)?(?:${[
    "pre-?heat",
    "(?:heat|set|turn on|switch on)\\s+(?:the|your)\\s+(?:oven|grill|broiler|air fryer)",
    "(?:the|your)?\\s*oven\\b",
    "(?:serve|garnish|decorate|plate|enjoy|dig in)\\b",
    "top (?:with|it)\\b",
    "(?:grease|line)\\b[^.]*\\b(?:tray|sheet|tin|pan|dish|mould|mold)\\b",
    "(?:den|dem|das)?\\s*(?:back)?ofen\\b",
    "(?:heißluft|umluft|ober-?/?unterhitze)",
    "(?:servieren|anrichten|garnieren|dekorieren|genießen|guten appetit)",
    "(?:das|ein|den|die|eine)\\s+(?:back)?(?:blech|form|backform)\\b[^.]*\\b(?:auslegen|einfetten|fetten)",
    "(?:backblech|form)\\b[^.]*\\b(?:auslegen|einfetten|fetten)",
    "(?:warm|heiß|kalt|sofort)\\s+(?:servieren|genießen)",
  ].join("|")})`,
  "iu",
);

/** Cooking actions: a sentence with one of them is preparation (explicit forms, so "baking tray" and "Backblech" stay out). */
const ACTION = new RegExp(
  `\\b(?:${[
    "(?:bake|cook|roast|mix|stir|fry|boil|simmer|knead|whisk|blend|chop|cut|slice|dice|add|pour|put|place|spread|fold",
    "combine|season|drain|marinate|rest|rise|leave|cool|mash|grate|peel|beat|toss|sprinkle|sauté|saute|steam|melt)(?:e|es|ed|d|s)?",
    "back(?:e|en|t)?|gebacken|koch(?:e|en|t)?|gekocht|brat(?:e|en|et)?|gebraten|röst(?:e|en|et)?|misch(?:e|en|t)?",
    "rühr(?:e|en|t)?|verrühr(?:e|en|t)?|knet(?:e|en|et)?|schneid(?:e|en|et)?|hack(?:e|en|t)?|geb(?:e|en|t)",
    "gieß(?:e|en|t)?|leg(?:e|en|t)?|stell(?:e|en|t)?|schieb(?:e|en|t)?|verteil(?:e|en|t)?|vermeng(?:e|en|t)?",
    "würz(?:e|en|t)?|abgieß(?:e|en|t)?|marinier(?:e|en|t)?|ruh(?:en|t)?|geh(?:en|t)|lass(?:e|en|t)?|schmelz(?:e|en|t)?",
    "hinein\\w+|(?:ein|rein)(?:schieb|leg|füll|geb|stell)(?:e|en|t)?|(?:in|into) (?:the|den|dem|das) (?:back)?(?:oven|ofen)",
    "dünst(?:e|en|et)?|köchel(?:n|e|t)?|vermisch(?:e|en|t)?|unterheb(?:e|en|t)?|streu(?:e|en|t)?|reib(?:e|en|t)?",
  ].join("|")})\\b`,
  "iu",
);

/** True for a sentence that only sets the oven, prepares the tin or serves. */
const peripheral = (sentence: string) => PERIPHERAL.test(sentence.trim()) && !ACTION.test(sentence);

/** A step without a cooking action in which every sentence is peripheral; an empty text counts as none. */
const peripheralStep = (text: string) => {
  const sentences = text
    .split(/[.!?;\n]+/u)
    .map((s) => s.replace(/^[\s\-–•*\d)]+/u, ""))
    .filter((s) => /\p{L}/u.test(s));
  return sentences.length > 0 && sentences.every(peripheral);
};

/**
 * True if the recipe has steps but all of them only set the oven, prepare the tin or serve: the preparation is
 * missing (#220). False for a recipe with no steps (that is another case) and for any step with real preparation.
 */
export function onlyPeripheralSteps(steps: { text: string }[]): boolean {
  const filled = steps.filter((s) => /\p{L}/u.test(s.text));
  return filled.length > 0 && filled.every((s) => peripheralStep(s.text));
}
