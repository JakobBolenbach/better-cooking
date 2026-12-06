// Word lists for the shopping list's categories (src/aisles.ts), self-written, German and English. One list per aisle,
// entries separated by commas or line breaks. Entries are folded like ingredient names (src/ingredientWords.ts: case,
// umlauts, ß), so "kase" and "Käse" are the same entry; most are written folded. How an entry matches:
//   "mehl"    a word that ends in it, so German compounds follow their last part ("Weizenmehl"), with the usual plural
//             endings behind it ("Tomate", "Tomaten"); entries shorter than four letters match a whole word only
//   "+ol"     like "mehl" although it is short (compounds: "Olivenöl")
//   "=ente"   a whole word only, no compounds ("Ente", but not every word that ends in "ente")
//   "bell pepper"  words next to each other, in this order
// The longest ending of a word wins ("Tomatenmark" is Konserven, "Kirschtomaten" are Gemüse); the rest is in aisles.ts.

import type { AisleId } from "./aisles";

export const AISLE_WORDS: Record<Exclude<AisleId, "other">, string> = {
  produce: `
    peperoni, zuckererbse, kale, fruchtfleisch,
    apfel, apple, birne, pear, banane, banana, orange, zitrone, lemon, limette, =lime, =limes, mandarine, clementine,
    klementine, pampelmuse, traube, grape, beere, berry, berries, kirsche, cherry, cherries, pflaume, zwetschge, plum,
    pfirsich, peach, nektarine, nectarine, aprikose, apricot, mango, papaya, ananas, melone, melon, kiwi, avocado,
    feige, =fig, =figs, pomegranate, rhabarber, rhubarb, litschi, lychee, physalis, frucht, fruit, obst,
    zitronenschale, zitronenabrieb, orangenschale, orangenabrieb, limettenschale, lemon zest, orange zest, kartoffel,
    potato, zwiebel, onion, schalotte, shallot, scallion, garlic, zehe, ingwer, ginger, lauch, porree, leek,
    suppengrun, mohre, karotte, carrot, sellerie, celery, fenchel, fennel, zucchini, courgette, aubergine, eggplant,
    kurbis, pumpkin, squash, schote, bell pepper, red pepper, green pepper, yellow pepper, =peppers, chili, chilli,
    brokkoli, broccoli, kohl, cabbage, cauliflower, kohlrabi, wirsing, spinat, spinach, salat, salad, lettuce, rucola,
    arugula, romana, romaine, endivie, chicoree, radicchio, mangold, chard, pak choi, bok choy, okra, radieschen,
    radish, radishes, rettich, spargel, asparagus, rube, beet, beets, beetroot, bete, pastinake, parsnip, turnip,
    topinambur, gurke, cucumber, tomate, tomato, maiskolben, corn on the cob, grune bohnen, grune bohne,
    prinzessbohnen, brechbohnen, buschbohnen, stangenbohnen, green beans, string beans, paprika, snow peas,
    sugar snap peas, pilz, champignon, mushroom, shiitake, pfifferling, sprossen, keimlinge, sprouts, gemuse,
    vegetable, vegetables, veggies, wurzel, kraut, krauter, herbs, fresh herbs, greens, petersilie, parsley, chives,
    basilikum, basil, dill, koriander, coriander, cilantro, koriandergrun, thymian, thyme, rosmarin, rosemary, salbei,
    sage, minze, mint, estragon, tarragon, zitronengras, lemongrass, kresse, cress, kerbel,
  `,
  bakery: `
    schweineohr,
    brot, bread, brotchen, semmel, baguette, ciabatta, toast, brioche, croissant, hornchen, brezel, pretzel, bagel,
    pita, naan, tortilla, =wrap, =wraps, =bun, =buns, bread rolls, pumpernickel, zwieback, kuchen, torte,
    laugenstange, tortillafladen, taco shells, taco shell, tacoschalen, pizzaboden, tortenboden, biskuitboden,
  `,
  dairy: `
    gnocchi, tortellini, ravioli, spatzle, creme double, kokosdrink, kartoffelsalat, nudelsalat, wurstsalat, fleischsalat, krautsalat, eiersalat, coleslaw,
    milch, milk, butter, margarine, schmalz, sahne, rahm, schmand, creme fraiche, saure sahne, sour cream, =cream,
    heavy cream, whipping cream, double cream, single cream, whipped cream, kase, cheese, cream cheese, mascarpone,
    ricotta, mozzarella, burrata, parmesan, gouda, emmentaler, gruyere, feta, halloumi, gorgonzola, camembert, brie,
    cheddar, pecorino, raclette, grana padano, joghurt, yoghurt, jogurt, yogurt, skyr, quark, kefir, paneer, ei, eier,
    =egg, =eggs, eigelb, eiweiss, huhnerei, wachtelei, tofu, tempeh, seitan, hummus, teig, frischhefe, fresh yeast,
    haferdrink, sojadrink, mandeldrink, reisdrink, pudding, griechischer joghurt,
  `,
  meat: `
    rucken, hirsch, =reh, =rehe, rehkeule,
    fleisch, meat, meatballs, hack, mince, minced meat, ground meat, ground beef, ground pork, ground turkey,
    gehacktes, beef, pork, chicken, turkey, lamb, veal, duck, goose, =ente, =gans, =hase, =wild, =pute, =puten,
    =hahnchen, huhn, huhnchen, schwein, =rind, =rinder, =kalb, =lamm, brust, breast, schenkel, thigh, drumstick,
    wings, keule, filet, fillet, schnitzel, steak, kotelett, cutlet, rippchen, ribs, bauch, braten, roast, gulasch,
    geschnetzeltes, nacken, schulter, wurst, wurstchen, wiener, salami, sausage, sausages, chorizo, schinken, ham,
    speck, bacon, prosciutto, pancetta, aufschnitt, leber, liver, fisch, fish, lachs, salmon, forelle, trout,
    kabeljau, cod, dorade, zander, scholle, hering, herring, matjes, garnele, shrimp, shrimps, prawn, prawns, scampi,
    krabbe, crab, hummer, lobster, muschel, mussel, mussels, auster, oyster, calamari, scallops, kaninchen, rabbit,
    reh, hirsch, venison, gyros, doner,
  `,
  dry: `
    weinstein, weinsteinbackpulver,
    hulsenfrucht, milchpulver, milk powder, trockenmilch, rose water, orange blossom water,
    nudel, noodle, noodles, pasta, spaghetti, penne, fusilli, tagliatelle, farfalle, rigatoni, makkaroni, macaroni,
    lasagne, lasagna, vermicelli, couscous, bulgur, quinoa, hirse, millet, polenta, gries, semolina, reis, rice,
    basmati, arborio, mehl, flour, cornmeal, starke, starch, tapioka, tapioca, arrowroot, backpulver, baking powder,
    natron, baking soda, bicarbonate, hirschhornsalz, pottasche, hefe, yeast, gelatine, gelatin, agar, puddingpulver,
    tortenguss, zucker, sugar, zuckerguss, glasur, icing, kakao, kakaopulver, cocoa, cocoa powder, cacao, Kuvertüre,
    schokotropfen, schokodrops, chocolate chips, chocolate chunks, streusel, aroma, extrakt, extract, zitronat,
    orangeat, marzipan, rohmasse, backoblaten, haferflocken, hafer, oats, =oat, oatmeal, rolled oats, kleie, bran,
    musli, muesli, granola, cornflakes, nuss, nut, nuts, walnut, almond, hazelnut, cashew, cashews, pecan, pistachio,
    pistazie, mandel, peanut, mandelstifte, mandelblatter, mandelsplitter, gehackte mandeln, kerne, pine nuts, sesam,
    sesame, chia, mohn, poppy seeds, seed, seeds, samen, kokosflocken, raspeln, coconut, desiccated coconut, rosine,
    raisin, sultanine, sultana, dattel, trockenobst, trockenfruchte, dried fruit, cranberries, linse, lentil, lentils,
    spalterbse, split peas, gelbe erbsen, erbsen gelb, brosel, breadcrumbs, bread crumbs, panko, knodel, kloss,
    kartoffelpuree, saucenbinder, vanillepaste, rosenwasser, orangenblutenwasser, grieß, reispapier, rice paper,
    sojagranulat, rostzwiebel,
  `,
  cans: `
    paprikamark, ajvar,
    =corn, jalapeno, kondensmilch, condensed milk, evaporated milk, bratensaft, almond butter, mandelbutter, erdnussmus,
    dosentomate, passata, tomatenmark, tomato paste, tomato puree, tomato sauce, sugo, puree, sauce, sosse, gravy,
    ketchup, senf, mustard, mayonnaise, mayo, remoulade, dressing, pesto, salsa, relish, paste, sambal, harissa,
    sriracha, tabasco, teriyaki, miso, tahini, tahin, meerrettich, horseradish, curry paste, marmelade, marmalade,
    konfiture, jam, gelee, honig, honey, sirup, syrup, maple syrup, nutella, nougat, nussnougatcreme, erdnussbutter,
    peanut butter, +mus, dicksaft, bruhwurfel, kokosmilch, kokosnussmilch, coconut milk, kokoscreme, coconut cream, bruhe, bouillon,
    broth, =stock, fond, suppe, soup, olive, oliven, kapern, kaper, capers, gewurzgurke, essiggurke, cornichon,
    pickle, pickles, sauerkraut, mais, sweetcorn, sweet corn, kichererbse, chickpea, chickpeas, garbanzo, bohne, bean,
    beans, thunfisch, tuna, sardelle, sardellen, anchovy, anchovies, sardine, sardinen, artischockenherzen,
    artichoke hearts, chutney,
  `,
  spices: `
    pimentkorner, nelkenpfeffer, wacholderkorner,
    ground ginger, gemahlener ingwer,
    salz, salt, pfeffer, pepper, peppercorn, pfefferkorner, cayenne, chiliflocken, chili flakes, chilli flakes,
    chili powder, pepper flakes, paprika edelsuss, paprika rosenscharf, rosenpaprika, edelsuss, rosenscharf, smoked paprika,
    geraucherter paprika, pulver, powder, kurkuma, turmeric, kummel, cumin, cumin seeds, fennel seeds, mustard seeds,
    coriander seeds, caraway seeds, celery seed, senfkorner, senfsaat, koriandersamen, korianderkorner, kummelsamen,
    senfsamen, anissamen, fenchelsamen, zimt, zimtstange, cinnamon, cinnamon stick, muskat, muskatnuss, nutmeg,
    kardamom, cardamom, anis, star anise, nelke, piment, safran, saffron, sumach, zaatar, curry, garam masala, masala,
    ras el hanout, gewurz, gewurzmischung, krautermischung, spice, spices, seasoning, mixed spice, italian herbs,
    mixed herbs, dried herbs, krauter der provence, herbes de provence, italienische krauter, oregano, majoran,
    marjoram, lorbeer, lorbeerblatt, bay leaf, bay leaves, wacholderbeere, juniper, vanille, vanilla, vanilleschote,
    vanilla bean, vanilla pod, suppenwurze, maggi, essig, balsamicoessig, vinegar, balsamico, balsamic, aceto, +ol,
    =oil, kokosfett, pflanzenfett, frittierfett, bratfett, palmin, zitronensaft, limettensaft, lemon juice,
    lime juice, fleur de sel,
  `,
  sweets: `
    schokolade, chocolate, schoko, schokostreusel, praline, riegel, keks, cookie, cookies, biscuit, biscuits, kekse,
    geback, platzchen, spekulatius, lebkuchen, waffel, wafer, bonbon, candy, lakritz, licorice, liquorice,
    gummibarchen, gummi, marshmallow, marshmallows, chips, crisps, crackers, cracker, salzstange, salzbrezel, popcorn,
    flips, tortilla chips, popcornmais,
  `,
  frozen: `
    tiefkuhlpizza, =pizza, pommes, pommes frites, fries, french fries, kroketten, krokette, fischstabchen, rahmspinat,
    edamame, =erbse, =erbsen, =pea, =peas, eiscreme, ice cream, eiswurfel, ice cubes, =ice, tiefkuhlkrauter, +eis,
    frozen, tk, backfisch, schlemmerfilet, gemusepfanne, beerenmischung,
  `,
  drinks: `
    wasser, water, sprudel, sparkling water, saft, juice, schorle, limo, limonade, lemonade, cola, tonic, ginger ale,
    nektar, smoothie, bier, =beer, =beers, wein, wine, sekt, prosecco, champagner, champagne, rum, wodka, vodka, whisky,
    whiskey, =gin, likor, amaretto, cognac, brandy, weinbrand, sherry, marsala, madeira, grappa, kaffee, coffee,
    espresso, kaffeebohne, coffee beans, +tee, tea, teebeutel, alkohol, alcohol, energy drink, drink, getrank,
  `,
  household: `
    grillkohle, holzkohle, =kohle, gluhbirne,
    spulmittel, dish soap, detergent, tabs, spulmaschinensalz, dishwasher salt, schwamm, sponge, putzmittel, reiniger,
    waschmittel, waschpulver, weichspuler, seife, soap, shampoo, duschgel, shower gel, zahnpasta, toothpaste,
    zahnburste, zahnseide, deo, deodorant, toilet paper, kuchenrolle, kitchen paper, kitchen roll, paper towels,
    paper towel, papier, paper, tissues, tuch, tucher, serviette, napkin, napkins, folie, foil, cling film, clingfilm,
    plastic wrap, parchment paper, baking paper, beutel, mullsack, freezer bags, trash bags, garbage bags, kerze,
    candles, batterie, batteries, streichholzer, windel, windeln, wattepads, pflaster, futter,
  `,
};

/** Tomatoes as a tin: a word that says so next to "tomatoes", in front (German adjectives with their endings) or behind. */
export const TOMATO_TIN_PHRASES: string[] = (() => {
  const german = ["gehackt", "passiert", "stuckig", "geschalt", "gewurfelt", "stucken"];
  const english = ["chopped", "diced", "crushed", "peeled", "strained", "canned", "whole peeled"];
  const out: string[] = [];
  for (const n of ["tomate", "tomaten"]) {
    for (const m of german) out.push(`${n} ${m}`, ...["e", "en"].map((e) => `${m}${e} ${n}`));
    out.push(`${n} passiert`);
  }
  for (const n of ["tomato", "tomatoes"]) for (const m of english) out.push(`${m} ${n}`, `${n} ${m}`);
  return out;
})();

/** Beginnings of animal words in a compound that has no known ending ("Putenstreifen", "Schweineschulter"): meat, as a last resort. */
export const MEAT_BEGINNINGS = [
  "pute",
  "hahnchen",
  "huhner",
  "huhn",
  "rind",
  "schwein",
  "kalb",
  "lamm",
  "lachs",
  "gans",
];

/** Words that make a thing frozen wherever they stand ("TK-Erbsen", "Erbsen (TK)", "frozen peas"). */
export const FROZEN_WORDS = ["tk", "frozen"];
export const FROZEN_BEGINNINGS = ["tiefkuhl", "tiefgekuhl", "tiefgefroren", "gefroren"];

/** Words that make a thing a tin or jar wherever they stand ("Tomaten (Dose)", "canned peas", "Dosenpfirsiche"). */
export const TIN_WORDS = [
  "dose",
  "dosen",
  "canned",
  "tinned",
  "tin",
  "konserve",
  "konserven",
  "glas",
  "glaser",
  "jar",
  "jarred",
];
export const TIN_BEGINNINGS = ["dosen"];
/** Units of a list line that make a tin or jar ("1 Dose Tomaten", "2 cans tomatoes", "1 Glas Rote Bete"); not in a name, where "can" is a verb. */
export const TIN_UNITS = ["dose", "dosen", "can", "cans", "glas", "glaser", "jar", "jars", "tin", "tins"];

/** Small spoon units: a herb or spice with one of them is the dried one ("1 TL Paprika", "1 tsp ginger"). */
export const SPOON_UNITS = [
  "tl",
  "tsp",
  "teelöffel",
  "teaspoon",
  "teaspoons",
  "prise",
  "prisen",
  "pinch",
  "msp",
  "messerspitze",
];
export const DRIED_WHEN_SPOONED = [
  "paprika",
  "ingwer",
  "ginger",
  "chili",
  "chilli",
  "thymian",
  "thyme",
  "rosmarin",
  "rosemary",
  "koriander",
  "coriander",
  "basilikum",
  "basil",
  "dill",
  "salbei",
  "sage",
];

/**
 * A spice paprika is told by a seasoning word anywhere in the title ("Paprika scharf", "Paprika extra scharf", "Gemahlene Paprika",
 * "Paprika ungarisch") and no sign of the fresh pod: a colour, a kind of pod, or a pack of 100 g or more ("Mini Paprika süß 250 g").
 */
export const PAPRIKA_SPICE_WORDS = [
  ...[
    "scharf",
    "suss",
    "süß",
    "edelsuss",
    "edelsüß",
    "mild",
    "delikatess",
    "ungarisch",
    "gemahlen",
    "gemahlene",
    "gemahlener",
  ],
  ...["rosenscharf", "geräuchert", "geraeuchert", "pulver"],
];
/** Beginnings of the words of a fresh pod ("rote", "Spitzpaprika", "Snack-Paprika", "Mini"). */
export const PAPRIKA_FRESH_BEGINNINGS = [
  "rot",
  "gelb",
  "grun",
  "grün",
  "orange",
  "mini",
  "snack",
  "spitz",
  "bunt",
  "mix",
  "frisch",
];
