// Word lists for the shopping list's categories (src/aisles.ts), self-written, German and English. One list per aisle,
// entries separated by commas or line breaks, spelled as people write them (umlauts, ß): src/aisles.ts folds them like
// ingredient names. How an entry matches:
//   "mehl"    a word that ends in it, so German compounds follow their last part ("Weizenmehl"), with the usual plural
//             endings behind it ("Tomate", "Tomaten"); entries shorter than four letters match a whole word only
//   "+ol"     like "mehl" although it is short (compounds: "Olivenöl")
//   "=ente"   a whole word only, no compounds ("Ente", but not every word that ends in "ente")
//   "bell pepper"  words next to each other, in this order
// The longest ending of a word wins ("Tomatenmark" is Konserven, "Kirschtomaten" are Gemüse); the rest is in aisles.ts.

import type { AisleId } from "./aisles";

export const AISLE_WORDS: Record<Exclude<AisleId, "other">, string> = {
  produce: `
    apfel, apple, birne, pear, banane, banana, orange, zitrone, lemon, limette, =lime, =limes, mandarine, clementine, klementine,
    grapefruit, pampelmuse, traube, grape, erdbeere, strawberry, strawberries, himbeere, raspberry, raspberries,
    blaubeere, heidelbeere, blueberry, blueberries, brombeere, blackberry, blackberries, beere, berry, berries,
    kirsche, cherry, cherries, pflaume, zwetschge, plum, pfirsich, peach, nektarine, nectarine, aprikose, apricot,
    mango, papaya, ananas, pineapple, melone, melon, kiwi, avocado, feige, =fig, =figs, granatapfel, pomegranate,
    rhabarber, rhubarb, litschi, lychee, physalis, frucht, fruit, obst, zitronenschale, zitronenabrieb, orangenschale,
    orangenabrieb, limettenschale, lemon zest, orange zest,
    kartoffel, potato, susskartoffel, zwiebel, onion, schalotte, shallot, scallion, knoblauch, garlic, zehe, ingwer,
    ginger, lauch, porree, leek, suppengrun, suppengemuse, mohre, karotte, mohrrube, carrot, sellerie, celery,
    fenchel, fennel, zucchini, courgette, aubergine, eggplant, kurbis, pumpkin, squash, paprikaschote, schote,
    bell pepper, red pepper, green pepper, yellow pepper, =peppers, chili, chilli, chilischote, brokkoli, broccoli,
    kohl, cabbage, blumenkohl, cauliflower, kohlrabi, wirsing, spinat, spinach, salat, salad, lettuce, rucola,
    arugula, feldsalat, romana, romaine, endivie, chicoree, radicchio, mangold, chard, pak choi, bok choy, okra,
    radieschen, radish, radishes, rettich, spargel, asparagus, rube, beet, beets, beetroot, bete, pastinake, parsnip,
    steckrube, turnip, topinambur, gurke, cucumber, tomate, tomato, strauchtomate, maiskolben, corn on the cob,
    grune bohnen, grune bohne, prinzessbohnen, brechbohnen, buschbohnen, stangenbohnen, green beans, string beans,
    zuckerschote, paprika, snow peas, sugar snap peas, pilz, champignon, mushroom, shiitake, pfifferling, steinpilz, sprossen,
    keimlinge, sprouts, gemuse, vegetable, vegetables, veggies, wurzel, kraut, krauter, herbs, fresh herbs, greens,
    petersilie, parsley, schnittlauch, chives, basilikum, basil, dill, koriander, coriander, cilantro, koriandergrun,
    thymian, thyme, rosmarin, rosemary, salbei, sage, minze, mint, estragon, tarragon, zitronengras, lemongrass,
    kresse, cress, kerbel, wildkrauter,
  `,
  bakery: `
    brot, bread, brotchen, semmel, baguette, ciabatta, toast, toastbrot, brioche, croissant, hornchen, brezel, pretzel,
    bagel, pita, pitabrot, naan, fladenbrot, tortilla, =wrap, =wraps, =bun, =buns, bread rolls, pumpernickel, zwieback,
    kuchen, torte, kastenbrot, vollkornbrot, laugenstange, laugenbrezel, mischbrot, burgerbrotchen, hamburgerbrot,
    hotdogbrotchen, tortillafladen, taco shells, taco shell, tacoschalen, pizzaboden, tortenboden, biskuitboden,
  `,
  dairy: `
    milch, milk, buttermilch, buttermilk, kondensmilch, butter, margarine, butterschmalz, schmalz, sahne, rahm, schmand,
    creme fraiche, saure sahne, sour cream, =cream, heavy cream, whipping cream, double cream, single cream,
    whipped cream, kase, cheese, frischkase, cream cheese, mascarpone, ricotta, mozzarella, burrata, parmesan, gouda,
    emmentaler, gruyere, feta, halloumi, hirtenkase, schafskase, ziegenkase, gorgonzola, camembert, brie, cheddar,
    pecorino, raclette, grana padano, reibekase, joghurt, yoghurt, jogurt, yogurt, skyr, quark, kefir, paneer,
    ei, eier, =egg, =eggs, eigelb, eiweiss, huhnerei, wachtelei, tofu, tempeh, seitan, hummus, teig, blatterteig,
    pizzateig, hefeteig, murbeteig, frischhefe, fresh yeast, haferdrink, sojadrink, mandeldrink, reisdrink,
    hafermilch, sojamilch, mandelmilch, pudding, griechischer joghurt,
  `,
  meat: `
    fleisch, meat, meatballs, hack, hackfleisch, mince, minced meat, ground meat, ground beef, ground pork,
    ground turkey, gehacktes, beef, pork, chicken, turkey, lamb, veal, duck, goose, =ente, =gans, =hase, =wild,
    =pute, =puten, =hahnchen, huhn, huhnchen, suppenhuhn, schwein, =rind, =rinder, =kalb, =lamm, brust, breast,
    schenkel, thigh, drumstick, wings, keule, filet, fillet, schnitzel, steak, kotelett, cutlet, rippchen, ribs,
    bauch, braten, roast, gulasch, geschnetzeltes, nacken, schulter, wurst, wurstchen, wiener, bratwurst, salami,
    sausage, sausages, chorizo, schinken, ham, speck, bacon, prosciutto, pancetta, aufschnitt, mettwurst, leberwurst,
    leber, liver, fisch, fish, lachs, salmon, forelle, trout, kabeljau, cod, seelachs, dorade, zander, scholle,
    hering, herring, matjes, garnele, shrimp, shrimps, prawn, prawns, scampi, krabbe, crab, hummer, lobster, muschel,
    mussel, mussels, auster, oyster, calamari, tintenfisch, scallops, kaninchen, rabbit, reh, hirsch, venison,
    gyros, doner, hahnchenbrust, putenbrust,
  `,
  dry: `
    nudel, noodle, noodles, pasta, spaghetti, penne, fusilli, tagliatelle, farfalle, rigatoni, makkaroni, macaroni,
    lasagne, lasagna, vermicelli, couscous, bulgur, quinoa, hirse, millet, polenta, gries, semolina, reis, rice,
    basmati, risottoreis, arborio, milchreis, reismehl, mehl, flour, cornmeal, maismehl, starke, starch, tapioka,
    tapioca, arrowroot, backpulver, baking powder, natron, baking soda, bicarbonate, hirschhornsalz, pottasche,
    hefe, trockenhefe, yeast, gelatine, gelatin, agar, puddingpulver, tortenguss, zucker, sugar, vanillezucker,
    gelierzucker, zuckerguss, glasur, icing, kakao, kakaopulver, cocoa, cocoa powder, cacao, Kuvertüre, schokotropfen,
    schokodrops, chocolate chips, chocolate chunks, streusel, aroma, extrakt, extract, zitronat, orangeat,
    marzipan, rohmasse, backoblaten, haferflocken, hafer, oats, =oat, oatmeal, rolled oats, haferkleie, kleie, bran,
    musli, muesli, granola, cornflakes, nuss, nut, nuts, walnut, almond, hazelnut, cashew, cashews, pecan, pistachio,
    pistazie, mandel, erdnuss, peanut, peanuts, mandelstifte, mandelblatter, mandelsplitter, gehackte mandeln,
    kerne, pinienkerne, pine nuts, sesam, sesame, leinsamen, flaxseed, chiasamen, chia, mohn, poppy seeds, seed,
    seeds, samen, kokosraspeln, kokosflocken, raspeln, coconut, desiccated coconut, rosine, raisin, sultanine, sultana,
    dattel, trockenobst, trockenfruchte, dried fruit, cranberries, linse, lentil, lentils, spalterbse, split peas,
    gelbe erbsen, erbsen gelb, paniermehl, semmelbrosel, brosel, breadcrumbs, bread crumbs, panko, knodel, kloss,
    kartoffelpuree, saucenbinder, vanillepaste, rosenwasser, orangenblutenwasser, grieß, reispapier, rice paper, sojagranulat, rostzwiebel,
  `,
  cans: `
    dosentomate, passata, tomatenmark, tomato paste, tomato puree, tomatensauce, tomatensosse, tomato sauce, sugo,
    puree, sauce, sosse, gravy, ketchup, senf, mustard, mayonnaise, mayo, remoulade, dressing, pesto, salsa, relish,
    paste, sambal, harissa, sriracha, tabasco, teriyaki, miso, tahini, tahin, meerrettich, horseradish, curry paste,
    currypaste, marmelade, marmalade, konfiture, jam, gelee, honig, honey, sirup, syrup, ahornsirup, maple syrup,
    nutella, nougat, nussnougatcreme, erdnussbutter, peanut butter, mandelmus, +mus, dicksaft, agavensirup, bruhwurfel, kokosmilch, coconut milk,
    kokoscreme, coconut cream, bruhe, bouillon, broth, =stock, fond, suppe, soup, olive, oliven, kapern, kaper,
    capers, gewurzgurke, essiggurke, cornichon, pickle, pickles, sauerkraut, mais, sweetcorn, sweet corn,
    kichererbse, chickpea, chickpeas, garbanzo, bohne, bean, beans, kidneybohne, thunfisch, tuna, sardelle, sardellen,
    anchovy, anchovies, sardine, sardinen, artischockenherzen, artichoke hearts, chutney, apfelmus, applesauce,
    kondensmilch gezuckert, sweetened condensed milk, evaporated milk, passierte tomaten,
    ${[...tomatoes(["gehackt", "passiert", "stuckig", "geschalt", "gewurfelt", "stucken"], ["tomate", "tomaten"])].join(",")},
    ${[...tomatoes(["chopped", "diced", "crushed", "peeled", "strained", "canned", "whole peeled"], ["tomato", "tomatoes"])].join(",")},
  `,
  spices: `
    salz, salt, pfeffer, pepper, peppercorn, pfefferkorner, cayenne, chiliflocken, chilipulver, chili flakes,
    chilli flakes, chili powder, pepper flakes, paprikapulver, paprika edelsuss, paprika rosenscharf, edelsuss,
    rosenscharf, smoked paprika, geraucherter paprika, pulver, powder, kurkuma, turmeric, kummel, kreuzkummel, cumin,
    cumin seeds, fennel seeds, mustard seeds, coriander seeds, caraway seeds, celery seed, senfkorner, senfsaat,
    koriandersamen, korianderkorner, kummelsamen, senfsamen, anissamen, fenchelsamen, zimt, zimtstange, cinnamon, cinnamon stick, muskat, muskatnuss,
    nutmeg, kardamom, cardamom, anis, sternanis, star anise, nelke, allspice, piment, safran, saffron, sumach,
    zaatar, curry, garam masala, masala, ras el hanout, gewurz, gewurzmischung, krautermischung, spice, spices,
    seasoning, mixed spice, italian herbs, mixed herbs, dried herbs, krauter der provence,
    herbes de provence, italienische krauter, oregano, majoran, marjoram, lorbeer, lorbeerblatt, bay leaf, bay leaves,
    wacholderbeere, juniper, vanille, vanilla, vanilleschote, vanilla bean, vanilla pod, suppenwurze, maggi,
    essig, balsamicoessig, vinegar, balsamico, balsamic, aceto, +ol, =oil, olivenol, kokosfett, pflanzenfett, frittierfett, bratfett, palmin, zitronensaft,
    limettensaft, lemon juice, lime juice, kochsalz, meersalz, fleur de sel,
  `,
  sweets: `
    schokolade, chocolate, schoko, schokostreusel, praline, riegel, keks, cookie, cookies, biscuit, biscuits, kekse,
    geback, platzchen, spekulatius, lebkuchen, waffel, wafer, bonbon, candy, lakritz, licorice, liquorice,
    gummibarchen, gummi, fruchtgummi, marshmallow, marshmallows, chips, crisps, crackers, cracker, salzstange,
    salzbrezel, popcorn, flips, erdnussflips, tortilla chips, popcornmais,
  `,
  frozen: `
    tiefkuhlpizza, =pizza, pommes, pommes frites, fries, french fries, kroketten, krokette, fischstabchen, rahmspinat,
    edamame, =erbse, =erbsen, =pea, =peas, eiscreme, speiseeis, ice cream, eiswurfel, ice cubes, =ice, tiefkuhlkrauter,
    +eis, frozen, tk, backfisch, schlemmerfilet, gemusepfanne, beerenmischung,
  `,
  drinks: `
    wasser, water, mineralwasser, sprudel, sparkling water, saft, juice, fruchtsaft, tomatensaft, schorle, apfelschorle,
    limo, limonade, lemonade, cola, tonic, ginger ale, nektar, smoothie, bier, beer, wein, wine, sekt, prosecco,
    champagner, champagne, rum, wodka, vodka, whisky, whiskey, =gin, likor, amaretto, cognac, brandy, weinbrand,
    sherry, marsala, madeira, grappa, kirschwasser, kaffee, coffee, espresso, kaffeebohne, coffee beans, +tee, tea,
    teebeutel, eistee, alkohol, alcohol, energy drink, drink, getrank,
  `,
  household: `
    spulmittel, geschirrspulmittel, dish soap, detergent, spulmaschinentabs, tabs, spulmaschinensalz,
    dishwasher salt, spulschwamm, schwamm, sponge, putzmittel, reiniger, waschmittel, waschpulver, weichspuler,
    seife, soap, shampoo, duschgel, shower gel, zahnpasta, toothpaste, zahnburste, zahnseide, deo, deodorant,
    toilettenpapier, klopapier, toilet paper, kuchenpapier, kuchenrolle, kitchen paper, kitchen roll, paper towels,
    paper towel, papier, paper, taschentucher, tissues, feuchttucher, tuch, tucher, serviette, napkin, napkins,
    alufolie, aluminiumfolie, frischhaltefolie, folie, foil, tinfoil, cling film, clingfilm, plastic wrap,
    backpapier, parchment paper, baking paper, beutel, gefrierbeutel, mullbeutel, mullsack, freezer bags, trash bags,
    garbage bags, kerze, candles, batterie, batteries, streichholzer, windel, windeln, wattepads, pflaster,
    katzenfutter, hundefutter, futter,
  `,
};

/** The forms of "tomatoes" next to a word that makes them a tin ("gehackte Tomaten", "Tomaten, passiert", "diced tomatoes"). */
function* tomatoes(mods: string[], nouns: string[]): Generator<string> {
  for (const m of mods)
    for (const n of nouns)
      for (const end of ["", "e", "en", "er"]) {
        yield `${m}${end} ${n}`;
        yield `${n} ${m}${end}`;
      }
}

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

/** Words that make a thing frozen / from a tin or jar wherever they stand ("TK-Erbsen", "Tomaten (Dose)", "frozen peas"). */
export const FROZEN_WORDS = ["tk", "frozen"];
export const FROZEN_BEGINNINGS = ["tiefkuhl", "tiefgekuhl", "tiefgefroren", "gefroren"];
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
