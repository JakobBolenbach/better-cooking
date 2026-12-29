// Preview without Obsidian: example recipes from tests/fixtures (or REZEPTE_ORDNER) plus examples without an image.
// Recipe editor: konflikt=1 (the first save answers "changed on another device"). "Fetch again" mock: keinedaten=1 (page without recipe data, AI button).
// ?einrichtung=1 (first-start guide; =welcome|recipes|imports|ai|first for a step, &bestehend=1 for an existing user), ?einstellungen=1 the page "Settings" (#219, #250; =ai|recipes|shopping|plan|cook|look|advanced opens a category; ?einrichtung=aendern is the old name).
// ?preisvergleich=aus (the price comparison off, as by default in the plugin: no Plan and Stores & prices button; the preview has it on otherwise).
// ?neu=1 (hint on what is new after an update), ?neu=modal (and its page), ?neu=viele (longer page).
// ?startfehler=1 (line of a failed improvement start), ?verbessern=1 ("Improve with Claude"), ?verwaist=abweichend|wartet (card, and with &rezept=Focaccia the page agrees with it, #221), ?quellenlos=1 (recipes without a link: the question before "Improve with …").
// URL parameters: ?lang=en&notizen=de&theme=dunkel&palette=obsidian|calm&rezept=<Name>&kochen=1&import=1&suche=…&versuch=1&leer=1&ordnerfehlt=1&auftrag=1&erstefassung=1
// Obsidian mobile: ?mobil=1 (header, navigation bar over the view; &nativ=1: native interface of 1.16), &sicher=47,34,0,0 (safe areas top, bottom, left, right),
// ?umstellen=1 shows the banner "Switch to prices per chain" and its dialog (stores and notes of an earlier beta; umstellen=fertig: switched).
// ?karte=1 shows the stores map (#320) with placeholder tiles (karte=zu: before the tap on "Show map", karte=gesperrt: the tile server blocks).
// ?nahe=1 opens the page "Stores & prices" with "Where do you shop?" (#330; nahe=leer: empty note with the hint, nahe=ort: place set, nahe=liste: place and stops, nahe=lidl: the stops with a Lidl store of unknown region, nahe=bestaetigt: the notice of the first search confirmed; combine with einkaufsplan=1&laeden=leer for the hint on the plan page). Place lookups: "50667 Köln", "Neustadt" (several), "Nirgendwo" (none), "Offline" (postcode fallback), "Fehler" (service failed).
// ?karten=1 opens the page "Cards" with example cards (karten=leer: none).
// ?bons=1 opens the page "Receipts" (bons=pruefen|abweichung|ki|ohnedatum|original|penny|allgemein|preisbuch: the review of an invented bon; bons=bild: the vault picker gives a picture and the page offers the AI route; bons=keineki: the same without an AI; bons=folge: a run of five files, with a picture for the AI and a file that cannot be read; bons=folgebilder: five files with four pictures for "Read all", one of them fails; with ?kis=1|2|3 the box offers the choice of the AI, &kibild=nein|unsicher|keine for models that take no or maybe no pictures; see dev/previewReceipts.ts and dev/previewAiChoice.ts).
// ?verlauf=1 opens the page "Purchase history" with a year of invented receipts (verlauf=leer|hinweise|lade|lesen|artikel: the view of one item is open, see dev/previewReceiptHistory.ts).
// ?einkauf=1 opens the shopping list page with an example list (einkauf=leer: empty list; add sort=az, sort=za or sort=store for the sorted list, "by store" with a plan to show; category is the default; with produkte=1 the plan buys from the fetched prices of Aldi), ?einkaufsplan=1 the page "Shopping plan" (einkaufsplan=ohneweg: stores without distances; with laeden=leer: empty Stores note; with preise=1: also a fetched-prices note of Aldi; with einheiten=1: spoons, a cup, herbs and mixed packs on the list; with varianten=3|2|ohneweg|luecke|ersatz|light|wahl|wahltot|wahlpreis|wahlkein|wahlmehr: the plan variants (1, 2, 3 stores; max 2; without a place, no km; some prices left out; the onions priced only by a substitute of a fourth store); with route=1: a place, three stops and hand prices, so the plan shows its route, the Google Maps button and the map, and with preise=1 the reference prices; mobil=1 is a phone), ?laeden=1 the page "Stores & prices" (laeden=leer: empty note; with markt=1: also a Penny market gone from the list, a second Penny market and a paused Aldi, see ?holen=1 for the bar), ?plan=1 the meal plan page (plan=leer: empty plan).
// ?zuhause=1 opens "What can I cook?" (#198); ?zuhause=1&ki=1 shows its button "Suggest recipes" with the ideas (#249, #593).
// &tastatur=1 (on-screen keyboard while a text field has focus); ?statusleiste=1 (status bar of the desktop).
import { previewAiChoice, previewReceiptAi } from "./previewAiChoice";
import { h, render } from "preact";
import fixture from "bc-fixture";
import { stepsAsData } from "../src/stepIngredients";
import { parseRecipe, insertAttempt, todayIso } from "../src/parse";
import { missText } from "../src/socialOutcome";
import type { Job, ColorMode, Palette, RecipeView, Status } from "../src/types";
import { App } from "../src/ui/App";
import { setLanguage } from "../src/i18n";
import { applyInsets } from "../src/insets";
import { allowNativeRoom } from "../src/nativeCover";
import { processorStatus } from "../src/processor";
import { socialRoute } from "../src/socialFlow";
import type { Kind } from "../src/source";
import { planRefetch } from "../src/refetch";
import { fingerprintKnown } from "../src/improve";
import { type Orphan } from "../src/improveProposal";
import { cardFor, markPage } from "../src/improveOffer";
import { reviewPreview } from "./previewReview";
import { renderMapPreview } from "./previewMap";
import type { ImproveHost } from "../src/ui/improveBanner";
import { fingerprints, formatHash, type Part } from "../src/fingerprint";
import { DEFAULT_FORMAT } from "../src/noteFormat";
import { confirmAssumptions } from "../src/assumptionWrite";
import { assumptionsOf } from "../src/recipeReader";
import type { SchemaRecipe } from "../src/schemaorg";
import { previewCards } from "./previewCards";
import { previewHistoryItem, previewReceiptHistory } from "./previewReceiptHistory";
import { previewReceiptFiles, previewReceiptStart, previewReceipts } from "./previewReceipts";
import { applyShoppingEdit, type ShoppingEdit } from "../src/shoppingEdit";
import { contributionsOf, recordAdds } from "../src/listRecipes";
import { applyPlanEdit, type PlanEdit } from "../src/planEdit";
import { previewMigration } from "./previewMigrate";
import { productsStores, routeStores } from "./previewRoute";
import { variantsPreview, variantsSettings } from "./previewVariants";
import { placeholderFetch } from "./previewMapTiles";
import { marketStateCatalogs, previewCatalogs, previewStores } from "./previewStores";
import { unitsList } from "./previewUnits";
import type { NearApi } from "../src/nearApi";
import { previewNear } from "./previewNear";
import { previewFetch } from "./previewFetch";
import { previewBox } from "./previewFetchBox";
import { addToPlan, dayHeading, days, entryLine } from "../src/mealPlan";
import { TimerStore } from "../src/timerStore";
import { Chime } from "../src/timerSound";
import { isRinging } from "../src/timers";
import { BUBBLE_KEY } from "../src/timerBubble";
import { createResume } from "../src/cookingResume";
import { previewIdeas } from "./previewIdeas";
import { previewDelete } from "./previewDelete";
import { previewEdit } from "./previewEdit";
import { previewFeedback } from "./previewFeedback";
import { previewNews } from "./previewNews";
import { previewSetup } from "./previewSetup";
import { previewCategory, previewSettings } from "./previewSettings";
import { installDomPolyfill } from "./domPolyfill";
import { toast } from "./previewToast";

// Obsidian's globals for popout windows; in the browser preview there is only one window.
Object.assign(window, { activeDocument: window.document, activeWindow: window });
installDomPolyfill();

const q = new URLSearchParams(location.search);

// Timers of the preview: the real store with the real gong, kept in memory (the plugin keeps them in Obsidian's local storage).
const chime = new Chime();
const timers: TimerStore = new TimerStore({
  now: () => Date.now(),
  load: () => undefined,
  save: () => undefined,
  setTimer: (run, ms) => window.setTimeout(run, ms),
  clearTimer: (h) => window.clearTimeout(h as number),
  onStart: () => chime.prepare(),
  onDue: () => chime.start("normal"),
});
// Where cooking mode stopped, kept in memory like the timers (the plugin uses Obsidian's local storage): it lasts
// while the preview page stays open, so closing cooking mode and starting it again shows the continued step.
let resumeStored: unknown;
const resume = createResume({
  now: () => Date.now(),
  load: () => resumeStored,
  save: (list) => {
    resumeStored = list;
  },
});
timers.subscribe(() => !timers.get().some(isRinging) && chime.stop());
// ?uhren=300,90,5400 starts timers with these seconds (for screenshots and trying out the bubble).
for (const s of (q.get("uhren") ?? "")
  .split(",")
  .map(Number)
  .filter((n) => n > 0))
  timers.start(`Timer ${s} s`, "Tomatensoße.md", s, "Schnelle Tomatensoße");
const proc = q.get("proc");
// Language like Obsidian would set it; the preview defaults to German (?lang=en for English).
setLanguage(q.get("lang") ?? "de");
const root = activeDocument.getElementById("root")!;
const imageUrl = (n?: string) =>
  n && fixture.images.includes(n) ? `${fixture.imagesUrl}/${encodeURIComponent(n)}` : undefined;
const examples = [
  [
    "Schnelle Tomatensoße",
    "Hauptgericht",
    "bewaehrt",
    35,
    4,
    "800 g Tomaten aus der Dose\n- 2 Zehen Knoblauch\n- 3 EL Olivenöl\n- 1 TL Salz",
    "4 Portionen",
  ],
  [
    "Hefezopf",
    "Kuchen",
    "ausprobieren",
    180,
    0,
    "500 g Dinkelmehl Type 630\n- 1 Würfel Hefe\n- 250 ml Milch\n- 80 g Butter\n- 2 Eier",
    "1 Zopf",
  ],
  [
    "Linsen-Dal",
    "Hauptgericht",
    "bewaehrt",
    40,
    5,
    "250 g rote Linsen\n- 400 ml Kokosmilch\n- 1 EL Currypulver",
    "für 4 Personen",
  ],
  [
    "Overnight Oats",
    "Frühstück",
    "ausprobieren",
    10,
    0,
    "50 g Haferflocken\n- 150 ml Milch\n- 1 TL Honig",
    "1 Portion",
  ],
] as const;
const exampleText = ([title, cat, status, time, rating, ingr, res]: (typeof examples)[number]) => `---
typ: rezept
status: ${status}
kategorie: ${cat}
ergebnis: ${res}
zeit_gesamt: ${time}
bewertung: ${rating || ""}
erstellt: 2026-11-0${(title.length % 9) + 1}
---
# ${title}

Beispielrezept nur für die Vorschau.

## Zutaten
- ${ingr}

## Schritte
1. **Vorbereiten:** Alles bereitstellen, 10 Min. ziehen lassen.
2. **Kochen:** Bei mittlerer Hitze 20 Minuten köcheln.
`;

// lang=en shows the English interface, notizen=de|en the language of the example notes (recipes, list, plan; default: like lang),
// so lang=en&notizen=de is an English interface over German notes. English notes use tests/fixtures/en, German ones add short examples.
const english = (q.get("notizen") ?? q.get("lang")) === "en" && fixture.recipesEn.length > 0;
const noteLang = english ? "en" : "de";
let texts = new Map<string, string>((english ? fixture.recipesEn : fixture.recipes).map((r) => [r.path, r.text]));
if (q.has("leer")) texts = new Map();
else if (!english) examples.forEach((b) => texts.set(`Recipes/${b[0]}.md`, exampleText(b)));
// ?bearbeitet=1 (and ?nurbearbeitet=1 for a page that differs only there): every note carries the fingerprint of its import and then one ingredient was changed by hand,
// so "Fetch again" shows the part as edited by the user.
if (q.has("bearbeitet"))
  for (const [path, text] of texts) {
    const hash = `import_hash: ${formatHash(fingerprints(text, DEFAULT_FORMAT.fields))}`;
    texts.set(
      path,
      text
        .replace(/^(import_fehler|import_error):.*$/m, (l) => `${l}\n${hash}`)
        .replace(/^- (.+)$/m, "- $1, nach eigenem Geschmack"),
    );
  }
// ?annahmen=1: the first recipe has assumed steps from a video, as it arrives from a processor (the note says "fertig"
// and is not written; badge, box and buttons come from the markers, #720). ?annahmen=3 marks three steps;
// ?andere=1 adds another reason for the partial import; ?bestaetigt=1 shows it confirmed.
if (q.has("annahmen")) {
  const [path, text] = [...texts.entries()][0] ?? [];
  if (path && text) {
    const word = noteLang === "en" ? "Assumption: oven temperature not shown" : "Annahme: Ofentemperatur nicht gezeigt";
    const assumed = Number(q.get("annahmen")) || 1;
    let n = 0;
    const marked = text.replace(/^(\d+\. .+)$/gm, (l) => {
      const i = n++;
      return i > assumed ? l : `${l} (${i === 0 ? "Video 0:12" : word})`;
    });
    const state = q.has("andere")
      ? `${noteLang === "en" ? "import: partial\nimport_error: Too long, cut: ingredients." : "import: teilweise\nimport_fehler: Zu lang, gekürzt: Zutaten."}`
      : noteLang === "en"
        ? "import: done"
        : "import: fertig";
    const bare = marked.replace(/^(import|import_fehler|import_error):.*\n/gm, "");
    texts.set(path, bare.replace(/^---\n/, `---\n${state}\n`));
    if (q.has("bestaetigt")) {
      const r = confirmAssumptions(
        texts.get(path)!,
        DEFAULT_FORMAT,
        fingerprints(texts.get(path)!, DEFAULT_FORMAT.fields).steps,
      );
      if (r.ok) texts.set(path, r.text);
    }
  }
}
// ?unbekannt=1: the notes carry no fingerprint, so no hand edit can be known (the review says so and chooses everything).
if (q.has("unbekannt")) for (const [path, text] of texts) texts.set(path, text.replace(/^import_hash:.*\n/m, ""));
// The shopping list note of the preview: the page changes it with the same function the plugin uses.
let shopping = q.get("einkauf") === "leer" ? "" : english ? fixture.shoppingEn : fixture.shopping;
// ?produkte=1: the Stores note holds Aldi Nord alone and the fetched-prices note of ?preise=1 is on (the list by store and the plan page show products and their choices).
// ?einheiten=1: spoons, a cup, herbs and mixed packs on the example list (the page "Shopping plan" with preise=1).
if (q.get("einheiten") === "1") shopping += unitsList(noteLang);
// How the example recipes were added to the example list (amount per recipe, #68): recipes on the list get a record,
// two of them for twice the servings, so the shared lines of the example list add up.
const demoFactor: Record<string, number> = { "Overnight Oats": 2, "Red Lentil Soup": 2 };
const listRecipes = () =>
  recordAdds(
    {},
    "list",
    views()
      .filter((r) => shopping.includes(`· ${r.title}`) || shopping.includes(`, ${r.title}`))
      .map((recipe) => ({ recipe, factor: demoFactor[recipe.title] ?? 1, skipped: [] })),
    0,
    new Set(),
  ).list;
// The meal plan note of the preview: day headings "+n" in the example file mean n days from today.
let plan = (q.get("plan") === "leer" ? "" : english ? fixture.planEn : fixture.plan).replace(
  /^## \+(\d+)$/gm,
  (_m, n: string) => dayHeading(days(todayIso(), 7)[Number(n)], noteLang),
);
const storesNote = previewStores(
  noteLang,
  q.get("laeden") === "leer",
  () => renderPreview(),
  q.get("einkaufsplan") === "ohneweg",
  q.get("lidl") === "1",
  q.get("markt") === "1",
  q.get("nahe"),
);
// ?route=1 (with ?einkaufsplan=1): a place, stops with positions and hand prices, so the plan shows its route; with ?preise=1 the reference prices too.
if (q.get("route") === "1") storesNote.set(routeStores(noteLang, todayIso()));
// ?varianten=3|2|ohneweg|luecke|ersatz|aus|wahl|wahltot|wahlpreis|wahlkein|wahlmehr (with ?einkaufsplan=1; aus: Aldi Süd set to yes without a position, so the plan marks it "not on the route" with its button): the plan variants with 1, 2 and 3 stores, only 1 and 2, without a place (no km), and with some prices left out ("davon nicht in diesem Plan"; ersatz: an item priced only by a substitute, "davon geschätzt"; light: the line "Light Feta" priced by a full-fat Feta), see dev/previewVariants.ts.
// ?produkte=1 (with ?einkauf=1&sort=store and ?preise=1, or on the plan page): the plan buys from the fetched-prices note of Aldi alone, so its lines name products.
if (q.get("produkte") === "1") storesNote.set(productsStores(noteLang));
// ?holen=kasten-… (with ?laeden=1): the Stores note and the prices notes behind the box of "Fetch prices".
const box = previewBox(q.get("holen"));
if (box) storesNote.set(box.stores);
const variantsDemo = variantsPreview(noteLang, todayIso(), q.get("varianten"));
if (variantsDemo) {
  shopping = variantsDemo.shopping;
  storesNote.set(variantsDemo.stores);
}
// ?viele=1 (with ?einkaufsplan=1 or ?einkauf=1&sort=store): five more stores in the note, so the price sheet folds the other stores under "More stores".
if (q.get("viele") === "1") {
  const more = ["Markt A", "Markt B", "Markt C", "Markt D", "Markt E"]
    .map((n) => `## ${n}\n- ${noteLang === "de" ? "Entfernung" : "Distance"}: 9 km\n`)
    .join("\n");
  storesNote.set(storesNote.text().replace(/^## (Prices|Preise)\b/m, (h) => `${more}\n${h}`));
}
// ?umstellen=1: stores and notes of an earlier beta, so the banner "Switch to prices per chain" and its dialog show (umstellen=fertig: switched).
const migration = previewMigration(
  q.get("umstellen"),
  noteLang,
  todayIso(),
  () => storesNote.text(),
  (t) => storesNote.set(t),
  () => renderPreview(),
);
if (migration.extra) storesNote.set(storesNote.text() + migration.extra);
let mode: ColorMode = q.get("theme") === "dunkel" ? "dunkel" : "hell";
/** What the pretend page gives for a recipe: its own data plus one ingredient and one step. */
function mockPage(path: string): SchemaRecipe {
  const r = parseRecipe(path, texts.get(path)!);
  return {
    title: r.title,
    description: r.description,
    result: r.result,
    timeActive: r.timeActive,
    timeTotal: r.timeTotal,
    ingredients: [...r.ingredients.flatMap((g) => g.ingredients), "1 Prise Salz"],
    // ?nurbearbeitet=1: the page differs only in the ingredients, which the note has edited (button locked).
    steps: q.has("nurbearbeitet")
      ? stepsAsData(r.steps)
      : [...stepsAsData(r.steps), { title: "Servieren", text: "Mit Puderzucker bestäuben." }],
    images: [],
  };
}

let jobs: Job[] = q.has("auftrag")
  ? [
      {
        id: "rz-1",
        input: "https://www.instagram.com/reel/ABC123/",
        kind: "instagram",
        key: "instagram:ABC123",
        since: Date.now() - 4 * 60_000,
        processor: "claude",
        session: "https://claude.ai/code/session_x",
        // ?lokal=1: the post could not be read in the plugin, so the card says why (#156).
        ...(q.has("lokal") ? { local: { why: "unreadable" as const, instant: true as const } } : {}),
      },
      {
        id: "rz-3",
        input: "https://vm.tiktok.com/ZGdXwHH9k/",
        kind: "tiktok",
        key: "tiktok:ZGdXwHH9k",
        since: Date.now() - 11 * 60_000,
        processor: "claude",
        session: "https://claude.ai/code/session_y",
      },
      {
        id: "rz-2",
        input: "https://www.chefkoch.de/rezepte/1/test.html",
        kind: "webseite",
        key: "chefkoch.de/rezepte/1/test.html",
        since: Date.now() - 30 * 60_000,
        processor: "github",
        errorKey: "noRecipeArrived",
      },
      {
        id: "rz-4",
        input: "https://www.instagram.com/reel/XYZ789/",
        kind: "instagram",
        key: "instagram:XYZ789",
        since: Date.now() - 6 * 60_000,
        processor: "claude",
        error: "Der Instagram-Beitrag enthält kein Rezept, sondern ein Finanzvideo",
        failedNote: "Recipes/Import gescheitert rz-4.md",
        retryOf: [{ job: "rz-3", note: "Recipes/Import gescheitert rz-3.md" }],
      },
    ]
  : [];

// A failure note without an open import (?auftrag): shown as a failed import, never in the recipe grid.
const failureNote = (id: string, reason: string) =>
  parseRecipe(
    `Recipes/Import gescheitert ${id}.md`,
    `---\nimport: fehler\nimport_fehler: ${reason}\nauftrag: ${id}\nquelle: https://www.instagram.com/reel/OLD111/\n---\n# Import gescheitert\n`,
    2000,
  );
let failures: RecipeView[] = q.has("auftrag")
  ? [{ ...failureNote("rz-old", "Die Seite war nicht mehr erreichbar"), imageSrcs: [] }]
  : [];

// ?verbesserung=1: the first recipe has an improvement proposal waiting (banner and review dialog; without a fingerprint the dialog says that edits cannot be detected, add ?bearbeitet=1 to
// see hand edits that would change). ?verwaist=1: a proposal without a recipe in the import area.
let proposalDone = false;
/** What the pretend proposal changes: a better title, one more step, import state "fertig". */
const mockProposal = (path: string): SchemaRecipe => ({
  ...mockPage(path),
  title: `${parseRecipe(path, texts.get(path)!).title} (verbessert)`,
  description: "Mit Mengen und Zeiten aus dem Video ergänzt, **ohne** Umwege.",
  timeActive: 55,
  timeTotal: 405,
  ingredientGroups: [
    { title: "Creme", ingredients: ["100 g Nutella", "50 g Sahne"] },
    { title: "Teig", ingredients: ["200 g Mehl", "1 Prise Salz"] },
  ],
  ingredients: ["100 g Nutella", "50 g Sahne", "200 g Mehl", "1 Prise Salz"],
  tips: ["Über Nacht ziehen lassen.", "Kalt servieren."],
});
const improveOptions = { state: "fertig" as const };
const improvePath = () => (q.has("verbesserung") && !proposalDone ? [...texts.keys()][0] : undefined);
// The note of the cards below: the Focaccia of the example notes, which carries the job ID "rz-alt" (see `views`).
const focaccia = () => [...texts.keys()].find((p) => /focaccia/i.test(p)) ?? "Recipes/Focaccia.md";
const orphans = (): Orphan[] =>
  q.has("verwaist")
    ? [
        {
          path: "Recipes/Verbesserungen/rz-9.md",
          job: "rz-9",
          title: "Focaccia mit Rosmarin",
          kind:
            q.get("verwaist") === "ungueltig"
              ? ("invalid" as const)
              : q.get("verwaist") === "wartet"
                ? ("waiting" as const)
                : q.get("verwaist") === "abweichend"
                  ? ("diverged" as const)
                  : ("orphan" as const),
          // ?verwaist=wartet: another device may still sync the note (#156); a note with the same source is linked.
          // ?verwaist=abweichend: the note carries another job ID, the proposal can be applied to it (#171).
          ...(q.get("verwaist") === "wartet"
            ? { note: { path: focaccia(), title: "Focaccia", job: "rz-alt" }, since: Date.now() - 12 * 60_000 }
            : {}),
          ...(q.get("verwaist") === "abweichend"
            ? { note: { path: focaccia(), title: "Focaccia", job: "rz-alt" } }
            : {}),
        },
      ]
    : [];
// ?erstefassung=1: the first recipe is a first version of a social media post that Claude still improves (badge on its card,
// line on its page; its job has no card). Add ?sync=found to see "Pull now" find the proposal.
const firstVersionJob: Job = {
  id: "rz-erste",
  input: "https://www.instagram.com/reel/ABC123/",
  kind: "instagram",
  since: Date.now() - 2 * 60_000,
  processor: "claude",
  improve: true,
  session: "https://claude.ai/code/session_z",
};
// What the service does for the page (src/improveOffer.ts): the real rules over the preview's cards (#221).
const markedViews = (): RecipeView[] =>
  markPage(
    views(),
    [],
    () => undefined,
    () => false,
    (path) => cardFor(orphans(), path),
  );
function views(): RecipeView[] {
  return [...texts.entries()].map(([path, text], i) => {
    const r = parseRecipe(path, text, 1000 + i);
    return {
      ...r,
      ...(q.has("erstefassung") && i === 0
        ? { importState: "offen", job: firstVersionJob.id, improving: { job: firstVersionJob } }
        : {}),
      // ?startfehler=1: the first recipe says that its improvement could not be started (#171).
      ...(q.has("startfehler")
        ? {
            improveFailed: {
              job: "rz-fehl",
              processor: "claude" as const,
              kind: "notStarted" as const,
              why: "Der Token wurde abgelehnt (401).",
            },
          }
        : {}),
      ...(path === improvePath() ? { improvement: q.has("wartend") ? ("waiting" as const) : ("ready" as const) } : {}),
      // ?verwaist=abweichend|wartet: the Focaccia carries the job ID "rz-alt" that the card's note carried (#221).
      ...(q.has("verwaist") && path === focaccia() ? { job: "rz-alt" } : {}),
      // ?bildnachweis=ki|foto: the line under the cover of a recipe saved from an AI idea (#267).
      ...(q.has("bildnachweis")
        ? {
            coverCredit:
              q.get("bildnachweis") === "foto"
                ? "Foto: „Tomatensuppe“ von Jane Doe, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/), [Quelle](https://www.flickr.com/photos/x/1) (Openverse)"
                : "Bild von deiner KI erzeugt (gpt-image-2), kein Foto des echten Gerichts.",
          }
        : {}),
      ...(q.has("quellenlos") ? { source: undefined } : {}),
      ...assumptionsOf(text, DEFAULT_FORMAT),
      // ?bildnachweis: a bright sample picture (light is the hard case for the line over it).
      imageSrc: q.has("bildnachweis")
        ? `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#f4ecd8"/><circle cx="600" cy="400" r="260" fill="#fff"/></svg>')}`
        : imageUrl(r.image),
      imageSrcs: r.images.map(imageUrl).filter((x): x is string => !!x),
      timelineSvg: r.timeline ? fixture.svg[r.timeline] : undefined,
    };
  });
}
const fm = (path: string, key: string, value: string | number | null) => {
  const t = texts.get(path)!;
  const re = new RegExp(`^${key}:.*$`, "m");
  const line = `${key}: ${value ?? ""}`;
  texts.set(path, re.test(t) ? t.replace(re, line) : t.replace(/^---\n/, `---\n${line}\n`));
  renderPreview();
};
const madeBefore = new Map<string, string>();
const start = (() => {
  const name = q.get("rezept");
  const path = name ? [...texts.keys()].find((p) => p.includes(name)) : undefined;
  return {
    recipe: path,
    cooking: q.has("kochen"),
    importRecipe: q.has("import"),
    search: q.get("suche") ?? undefined,
    attempt: q.has("versuch"),
    view: q.has("ansicht"),
    news: q.get("neu")?.startsWith("modal"),
    page: q.has("einkaufsplan")
      ? ("shopPlan" as const)
      : q.has("laeden") || q.has("nahe")
        ? ("stores" as const)
        : q.has("karten")
          ? ("cards" as const)
          : q.has("bons")
            ? ("receipts" as const)
            : q.has("verlauf")
              ? ("receiptHistory" as const)
              : q.has("einkauf")
                ? ("shopping" as const)
                : q.has("plan")
                  ? ("plan" as const)
                  : q.has("zuhause")
                    ? ("cook" as const)
                    : q.has("einstellungen") || q.get("einrichtung") === "aendern"
                      ? ("settings" as const)
                      : undefined,
  };
})();
let tapHintSeen = false;
// A language change at run time can be tried in the console: setPreviewLanguage("en").
Object.assign(window, {
  setPreviewLanguage: (code: string) => {
    setLanguage(code);
    renderPreview();
  },
});

const news = previewNews(q.get("neu"), () => renderPreview());
const setup = previewSetup({
  mode: q.get("einrichtung") ?? (q.has("einstellungen") ? "aendern" : null),
  existing: q.has("bestehend"),
  folderMissing: q.has("ordnerfehlt"),
  texts,
  noteLang,
  recipes: () => texts.size,
  render: () => renderPreview(),
});
const pricesApi = previewFetch(q.get("holen"), () => renderPreview());
const near: NearApi = previewNear({
  lang: noteLang,
  text: () => storesNote.text(),
  set: (t) => storesNote.set(t),
  render: () => renderPreview(),
  confirmed: q.get("nahe") === "bestaetigt" || q.get("bestaetigt") === "1",
  // ?eigen=1: REWE and EDEKA were ticked on this pretend device and left ticked; else they start unticked (#645, #661).
  own: q.get("eigen") === "1" ? { edeka: true, rewe: true } : {},
});
// The search buttons follow the same gate as the bar (?holen=sucht holds it, #300).
if (pricesApi.requests) Object.assign(near, { requests: pricesApi.requests });
// ?preisvergleich=aus: the experimental price comparison is off, as in a new install (ADR 0020). The preview has it on, so the pages of the plan stay reachable.
const priceOn = q.get("preisvergleich") !== "aus";
const receiptsApi = previewReceipts({
  mode: q.get("bons"),
  priceBook: priceOn,
  mobile: q.has("mobil"),
  ai: previewReceiptAi(Number(q.get("kis")) || 0, q.has("kinur"), q.get("kibild")),
});
const receiptHistoryApi = previewReceiptHistory({ mode: q.get("verlauf") });
const cardsApi = previewCards({
  mode: q.get("karten"),
  english,
  mobile: q.has("mobil"),
  render: () => renderPreview(),
});
const settings = previewSettings({
  existing: q.has("bestehend"),
  render: () => renderPreview(),
  ais: Number(q.get("kis")) || 0,
  patch: {
    shopExperimental: priceOn,
    ...(q.get("varianten") === "2" ? { shopMaxStores: 2 } : {}),
    ...variantsSettings(q.get("varianten")),
  },
});
function renderPreview() {
  const palette: Palette =
    q.get("palette") === "obsidian" ? "obsidian" : q.get("palette") === "calm" ? "calm" : "kitchen";
  const theme = mode === "dunkel" ? "dunkel" : "hell";
  root.setAttribute("data-rz-theme", theme);
  // ?palette=obsidian: the colors of the (imitated) Obsidian theme; it follows light or dark like the real view does.
  if (palette === "obsidian") {
    activeDocument.body.classList.toggle("theme-dark", theme === "dunkel");
  }
  if (palette !== "kitchen") root.setAttribute("data-rz-palette", palette);
  if (q.has("karte")) return renderMapPreview(root, q);
  // ?kis=1|2|3: the own AI is set up and chosen as the processor, so the import dialog shows the choice of the AI (ADR 0022).
  const ownAi = Number(q.get("kis")) > 0;
  const chosen = proc === "none" ? "none" : proc === "ai-nokey" || ownAi ? "ai" : "auto";
  const ready = { claude: proc === "ai-nokey", github: false, ai: ownAi };
  render(
    h(App, {
      recipes: q.has("verwaist") ? markedViews() : views(),
      theme,
      palette,
      mode: mode,
      jobs: jobs,
      failures,
      // ?proc=none (chosen "None"), ?proc=ai-nokey (own AI chosen without key, Claude set up), ?ohneverarbeiter (nothing set up)
      processor: q.has("ohneverarbeiter") || proc === "none" || proc === "ai-nokey" ? null : ownAi ? "ai" : "claude",
      status: processorStatus(chosen, ready),
      route: (kind: Kind) => socialRoute(kind, chosen, ready),
      folder: "Recipes",
      folderMissing: q.has("ordnerfehlt"),
      start,
      whatsNew: news,
      setup,
      settings,
      priceComparison: priceOn,
      settingsStart: previewCategory(q.get("einstellungen")),
      shopping,
      cards: cardsApi,
      receipts: receiptsApi,
      receiptHistory: receiptHistoryApi,
      receiptHistoryItem: previewHistoryItem(q.get("verlauf")),
      receiptsStart: previewReceiptStart(q.get("bons")),
      receiptsStartFiles: previewReceiptFiles(q.get("bons")),
      // ?sort=az|za|aisle: how the shopping list starts (it is remembered per device in Obsidian; category by default).
      aisleStore: q.has("sort") ? { load: () => q.get("sort"), save: () => undefined } : undefined,
      listRecipes: () => contributionsOf(listRecipes(), views()),
      onShoppingEdit: (e: ShoppingEdit) => {
        const before = shopping;
        shopping = applyShoppingEdit(shopping, e, english ? "Shopping list" : "Einkaufsliste", [], noteLang);
        renderPreview();
        return Promise.resolve(shopping !== before);
      },
      onOpenShoppingNote: () => toast("öffnen Einkaufsliste"),
      stores: storesNote.text(),
      // ?preise=1: the plan also reads a hand-written fetched-prices note of "Aldi" (the one of the e2e vault).
      catalogs: {
        ...previewCatalogs(
          noteLang,
          q.get("preise") === "1" || q.get("produkte") === "1",
          todayIso(),
          q.has("veraltet") ? 7 : 0,
          q.get("einheiten") === "1",
        ),
        ...(q.get("markt") === "1" ? marketStateCatalogs(todayIso()) : {}),
        // ?varianten=ersatz: the note of Globus with a substitute product for the onions.
        ...(variantsDemo?.catalogs ?? {}),
        ...(box?.catalogs ?? {}),
      },
      prices: pricesApi,
      // The map of the plan's route draws placeholder tiles (no request); `mobil=1` is a phone for the Google Maps link.
      routeKit: { version: "preview", fetchTile: placeholderFetch, mobile: q.has("mobil") },
      near,
      migration: migration.api,
      onStoresEdit: storesNote.edit,
      onOpenStoresNote: () => toast("öffnen Läden"),
      onOpenPlanNote: () => toast("öffnen Wochenplan"),
      plan,
      onPlanEdit: (e: PlanEdit) => {
        const before = plan;
        plan = applyPlanEdit(plan, e, english ? "Meal plan" : "Wochenplan", noteLang);
        renderPreview();
        return Promise.resolve(plan !== before);
      },
      onPlanShopping: (start: string) => toast(`Woche auf die Einkaufsliste: ${start}`),
      onPlanExport: () => toast("Kalenderdatei"),
      onList: () => {},
      onMode: (m: ColorMode) => {
        mode = m;
        renderPreview();
      },
      onOpenNote: (p: string) => toast(`öffnen ${p}`),
      onStatus: (p: string, s: Status) => fm(p, "status", s),
      onRating: (p: string, n: number | null) => fm(p, "bewertung", n),
      onMade: (p: string) => {
        madeBefore.set(p, /^zuletzt_gemacht:\s*(.*)$/m.exec(texts.get(p)!)?.[1] ?? "");
        fm(p, "zuletzt_gemacht", todayIso());
      },
      onUndoMade: (p: string) => fm(p, "zuletzt_gemacht", madeBefore.get(p) ?? null),
      canPrint: true,
      canTranslate: true,
      // ?kis=1|2|3 (&kinur=1): the choice of the own AI beside the buttons of the import (?import=1), "Fetch again" (&keinedaten=1), feedback, the translation and "What can I cook?" (ADR 0022).
      aiChoice: previewAiChoice(Number(q.get("kis")) || 0, q.has("kinur"), q.get("kibild")),
      // ?ki=1: "Suggest recipes" on "What can I cook?" (no AI in the preview: the ingredients are the offline reading plus an egg, fake ideas, three per click; "Save as recipe" adds a note; ?ki=fehler fails).
      cookIdeas: q.has("ki") ? previewIdeas(q.get("ki") === "fehler", () => texts, renderPreview) : undefined,
      // No AI in the preview: copy the recipe as a "translation" so the language switch can be tried.
      onTranslate: (path: string, language: string) => {
        const name = path.replace(/^.*\//, "").replace(/\.md$/, "");
        const copy = `Recipes/${name} (${language}).md`;
        texts.set(
          copy,
          texts.get(path)!.replace(/^---\n/, `---\nuebersetzung_von: "[[${name}]]"\nsprache: "${language}"\n`),
        );
        renderPreview();
        return Promise.resolve({ ok: true, path: copy });
      },
      onPlan: (p: string, date: string, factor: number) => {
        const r = views().find((v) => v.path === p);
        const count = r?.servings && Math.round(r.servings.count * factor * 100) / 100;
        plan = addToPlan(
          plan,
          date,
          entryLine(r?.name ?? p, count, r?.servings?.unit || undefined, noteLang),
          english ? "Meal plan" : "Wochenplan",
          noteLang,
        );
        renderPreview();
      },
      onShop: (p: string, factor: number) => toast(`einkaufen ${p} (x${factor})`),
      onAttempt: async (p: string, v: { date: string; modified: string; result: string; rating?: number }) => {
        texts.set(p, insertAttempt(texts.get(p)!, v));
        renderPreview();
        return true;
      },
      // "Fetch again" without a network: the "page" has one more ingredient and one more step; the merge is the real one.
      refetch: {
        cancel: () => undefined,
        preview: async (path: string, useAi?: boolean, aiId?: string) => {
          if (useAi && aiId) toast(`KI: ${aiId}`);
          // ?keinedaten=1: the pretend page has no recipe data, so the dialog offers the AI button.
          if (q.has("keinedaten") && !useAi)
            return { ok: false as const, message: "Die Seite enthält keine Rezeptdaten.", canUseAi: true };
          await new Promise((r) => window.setTimeout(r, 400));
          return reviewPreview(texts.get(path)!, mockPage(path), useAi ? "ai" : "page");
        },
        apply: async (path: string, replace: Part[], skip?: Part[]) => {
          const plan = planRefetch(texts.get(path)!, mockPage(path), {
            format: DEFAULT_FORMAT,
            today: todayIso(),
            replace,
            skip,
          });
          texts.set(path, plan.text);
          renderPreview();
          return { ok: true };
        },
      },
      feedback: previewFeedback({ texts, page: mockPage, mode: q.get("feedback"), improve: q.has("verbessern") }),
      improve: {
        api: {
          cancel: () => undefined,
          discard: async () => {
            proposalDone = true;
            renderPreview();
            return { ok: true };
          },
          preview: async (path: string) => {
            await new Promise((r) => window.setTimeout(r, 300));
            return reviewPreview(
              texts.get(path)!,
              mockProposal(path),
              "proposal",
              { improve: improveOptions },
              { processor: "claude" },
            );
          },
          apply: async (path: string, replace: Part[], _view?: unknown, skip?: Part[]) => {
            const plan = planRefetch(texts.get(path)!, mockProposal(path), {
              format: DEFAULT_FORMAT,
              today: todayIso(),
              replace,
              skip,
              unknownEdits: !fingerprintKnown(parseRecipe("", texts.get(path)!)),
              improve: improveOptions,
            });
            texts.set(path, plan.text);
            proposalDone = true;
            renderPreview();
            return { ok: true };
          },
        },
        orphans: orphans(),
        onOrphan: (path: string, what: string) => toast(`verwaist ${path}: ${what}`),
      } satisfies ImproveHost,
      onConfirmAssumptions: async (path: string, seen: string) => {
        const r = confirmAssumptions(texts.get(path)!, DEFAULT_FORMAT, seen);
        if (r.ok) texts.set(path, r.text);
        toast(r.ok ? "Ergänzte Schritte bestätigt" : "Nicht bestätigt");
        renderPreview();
        return r.ok;
      },
      deleteRecipe: previewDelete({
        texts,
        plan: () => plan,
        setPlan: (t) => (plan = t),
        versions: Number(q.get("versionen") ?? 2),
        lang: noteLang,
        done: renderPreview,
      }),
      edit: previewEdit({ texts, lang: noteLang, conflict: q.has("konflikt"), done: renderPreview }),
      // ?nichtlesbar=1: pretend that the post could not be read in the plugin (#156): dialog text and card line.
      onImport: async (e: string, aiId?: string) => {
        if (aiId) toast(`KI: ${aiId}`);
        const local = q.has("nichtlesbar") ? ({ why: "unreadable", instant: true } as const) : undefined;
        jobs = [...jobs, { id: "rz-x", input: e, kind: "webseite", since: Date.now(), processor: "claude", local }];
        renderPreview();
        return local ? { ok: true, warning: true, message: missText(local, "claude"), job: "rz-x" } : { ok: true };
      },
      jobActions: {
        onRemoveFailure: (path: string) => {
          failures = failures.filter((f) => f.path !== path);
          renderPreview();
        },
        onRemoveFailed: (id: string) => {
          jobs = jobs.filter((a) => a.id !== id);
          renderPreview();
        },
        onJobGone: (id: string) => {
          jobs = jobs.filter((a) => a.id !== id);
          renderPreview();
        },
        onRetry: async (id: string) => {
          await new Promise((r) => window.setTimeout(r, 300));
          jobs = jobs.map((a) =>
            a.id === id ? { ...a, id: id + "n", since: Date.now(), error: undefined, errorKey: undefined } : a,
          );
          renderPreview();
          return { ok: true };
        },
        // ?sync=found | notrun | lock (default: still waiting); ?nogit hides the button; takes a moment like the real wait
        onSyncNow: q.has("nogit")
          ? undefined
          : async (phase?: (p: "pulling" | "waiting") => void) => {
              const how = q.get("sync");
              phase?.("pulling");
              await new Promise((r) => window.setTimeout(r, 1500));
              phase?.("waiting");
              if (how !== "notrun" && how !== "lock") await new Promise((r) => window.setTimeout(r, 2500));
              const id =
                jobs.find((a) => !a.error && !a.errorKey)?.id ?? (q.has("erstefassung") ? firstVersionJob.id : "");
              return {
                ran: how !== "notrun" && how !== "lock",
                reason: how === "lock" ? ("lock" as const) : undefined,
                retryIn: how === "lock" ? 4 : undefined,
                found: how === "found" ? [id] : [],
              };
            },
      },
      onHint: (t: string) => toast(t),
      onKeepAwake: async () => true,
      timers,
      // The bubble's position stays in the browser, like the plugin keeps it on the device.
      timerBubble: {
        load: () => {
          try {
            return JSON.parse(window.localStorage.getItem(BUBBLE_KEY) ?? "null") as unknown;
          } catch {
            return undefined;
          }
        },
        save: (v: unknown) => {
          try {
            window.localStorage.setItem(BUBBLE_KEY, JSON.stringify(v));
          } catch {
            // no storage: the position is not kept
          }
        },
      },
      resume,
      tapHintSeen,
      onTapHintSeen: () => {
        tapHintSeen = true;
      },
    }),
    root,
  );
}
renderPreview();

// ?mobil=1: what Obsidian mobile puts around the view; ?statusleiste=1: the status bar of the desktop. Measured with the
// same code as the plugin (src/insets.ts).
if (q.has("mobil") || q.has("statusleiste")) {
  const [top, bottom, left, right] = (q.get("sicher") ?? "47,34,0,0").split(",").map((n) => Number(n) || 0);
  const mobile = q.has("mobil");
  if (mobile) {
    allowNativeRoom(true); // the preview stands for a checked version
    activeDocument.body.classList.add("mobil-nachbau", "is-mobile");
    for (const [k, v] of Object.entries({ top, bottom, left, right })) {
      activeDocument.body.style.setProperty(`--sim-${k}`, `${v}px`);
      activeDocument.body.style.setProperty(`--safe-area-inset-${k}`, `${v}px`); // as Obsidian names them
    }
    if (q.has("nativ")) {
      activeDocument.body.classList.add("has-native-chrome");
      activeDocument.body.style.setProperty("--native-toolbar-clearance", "84px");
    }
  }
  const frame = activeDocument.getElementById("mobil")!;
  render(
    h(
      "div",
      null,
      mobile && h("div", { class: "view-header" }, "Better Cooking"),
      mobile &&
        h(
          "div",
          { class: "mobile-navbar" },
          ["Zurück", "Vor", "Neu", "Suche", "Menü"].map((t) => h("span", null, t)),
        ),
      mobile && h("div", { class: "sim-sicher" }),
      mobile &&
        q.has("nativ") &&
        ["zurueck", "mehr", "leiste"].map((n) => h("div", { class: `sim-nativ sim-nativ-${n}` })),
      q.has("statusleiste") && h("div", { class: "status-bar" }, "Status bar"),
      h("div", { class: "sim-tastatur" }, "Tastatur"),
    ),
    frame,
  );
  const keys = frame.querySelector<HTMLElement>(".sim-tastatur")!;
  const typing = () => {
    const a = activeDocument.activeElement;
    return (
      q.has("tastatur") &&
      !!a &&
      (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && (a as HTMLInputElement).type !== "checkbox"))
    );
  };
  const measure = () => {
    keys.style.display = typing() ? "grid" : "none";
    applyInsets(root, {
      safe: mobile ? { top, bottom, left, right } : { bottom: 0, left: 0, right: 0 },
      visual: { top: 0, height: window.innerHeight - (typing() ? keys.offsetHeight : 0) },
    });
  };
  window.setInterval(measure, 150);
  window.addEventListener("resize", measure);
  measure();
}
