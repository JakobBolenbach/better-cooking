# When two ingredients are the same on the shopping list

The shopping list adds up amounts of the same ingredient from different recipes ("200 g Mehl" in recipe A and "300 g Mehl, gesiebt" in recipe B become `- [ ] 500 g Mehl · A, B`). Which names count as the same ingredient is decided by `ingredientKey` in `src/ingredientKey.ts`: two names are the same if their keys are equal. The rules are tested in `tests/ingredientKey.test.ts` with more than thirty pairs that are the same and as many that are not.

The rule of thumb: different products must never fall together. When in doubt, the list shows two lines rather than one wrong line.

## What is ignored

- Case, extra spaces, the order of words ("Type 405 Weizenmehl" equals "Weizenmehl Type 405", "Pfeffer schwarz" equals "schwarzer Pfeffer").
- State without a product of its own, anywhere in the name: gesiebt, zimmerwarm, Zimmertemperatur, weich, geschmolzen, zerlassen, flüssig, kalt, warm, klein, groß, reif, bio ("Bio-Eier" are "Eier"), gestr., geh., ca., optional, sifted, softened, melted, room temperature, large, small, ripe, organic and similar (`NOISE_WORDS` in the source).
- Written plurals and endings (also declined kinds and participles: "rote Zwiebel" = "Zwiebel, rot", "gemahlener Zimt" = "Zimt, gemahlen"; but gemahlen is not ganz): "Ei(er)", Tomate/Tomaten, Zwiebel/Zwiebeln, Ei/Eier, Haselnuss/Haselnüsse, egg/eggs, tomato/tomatoes; umlauts and "ß" are folded.
- Hyphens inside a word: "Dinkel-Vollkornmehl" is "Dinkelvollkornmehl".
- The spelling of fat levels ("3,5 %", "3.5%") and the word "Fett" next to it, and of flour types: "Type 405", "Typ 405", "T405", "Mehl 405".
- A use after "zum", "zur", "für", "nach", "pro", "per", "je", "to", "for", "as", "plus" ("je" only in front of an amount with a unit, "nach" or "Portion": "Salz je 100 g" is "Salz", but "2 Paprikaschoten (je 1 rote und 1 gelbe)" keeps its kinds): "Salz nach Geschmack" is "Salz", "Wasser pro Nudeln" is "Wasser". "von", "vom" and "aus" are not a use but part of the ingredient ("Saft von Zitronen", "Hackfleisch vom Rind", "Mehl aus Dinkel").

## What is no kind of the ingredient

A comma part or a bracket can say something that is not part of what is bought. These never become part of the name or the key (`split` and `countedTail` in `src/ingredientKey.ts`):

- **Where it comes from, for things sold packaged anyway:** after a noun that ends in fond, brühe, bouillon, stock, broth, sauce, soße, senf, mustard, ketchup, essig or vinegar (also as the end of a compound: "Gemüsebrühe", "Bratensoße", "Kräuteressig"; "Stockfisch", "Fondant" and "Senfkörner" are none of them) a preposition with an article (or alone, when the container word fell away as a unit) and everything behind it goes: "Geflügelfond, aus dem Glas" is "Geflügelfond", "stock, from a jar" is "stock". For every other thing the container tells another product apart and stays part of the name: "Tomaten (aus der Dose)", "Kichererbsen (aus der Dose)" and "Gurken, im Glas" are not "Tomaten", "Kichererbsen" and "Gurken", so a can and fresh goods are never added up. A tail that is a thing and no container ("Sardinen, in einer Tomatensauce", "Saft, von einer Limette") stays as well. "Hackfleisch, vom Rind" and "Mehl, aus Dinkel" stay kinds (no article).
- **An example:** "z. B.", "z.B.", "zB", "e.g.", "such as", "zum Beispiel", "for example", "statt", "anstatt", "instead of": "Nudeln (z. B. Pappardelle)" is "Nudeln". A marker may be followed by a comma, colon or semicolon ("(e.g., penne)", "z. B.: Penne"), and it holds for the comma parts behind it: "Nudeln, z. B. Penne, Fusilli" is "Nudeln" (the same for an alternative: every part behind "ersatzweise" is one). A part that names a kind or product word does not belong to the marker: "Nudeln, z. B. Penne, Vollkorn" are wholemeal noodles and "Tomaten, z. B. Cherry, getrocknet" are dried, so they are other things than "Nudeln" and "Tomaten". Preparation behind an alternative ("Mehl, ersatzweise Dinkelmehl, gesiebt") is dropped, not made part of it, and two markers in one bracket ("(ersatzweise X; wahlweise Y)") are two alternatives.
- **A temperature:** "ca. 37 °C", "35 Grad", "110 degrees F" is a note on the water, never a kind ("lauwarmes Wasser (ca. 37 °C)" is water and stays off the list).
- **An alternative:** "ersatzweise", "alternativ", "wahlweise", "alternatively": "schwarze Walnusskerne, ersatzweise normale Walnusskerne" is "schwarze Walnusskerne" for the identity. The alternative stays on the list line in brackets, `- [ ] 50 g schwarze Walnusskerne (ersatzweise normale Walnusskerne)`, so the shopper sees it and the price search can try it after the main name (src/buyName.ts). When lines merge, the alternatives of both lines stay (each once), and a line is sorted into a store by its main name only, never by its alternative. A part with "oder"/"or" is dropped as before.
- **A ratio:** "pro", "per" and "je" are use words, see above.

What changes for lines already on the list: nothing is rewritten. A line the plugin wrote before containers were kept ends in "Tomaten, aus der" (the container word fell away); it is read as the container its article says ("der" a Dose, "dem" and "im" a Glas), so it is the same ingredient as "Tomaten, aus der Dose" and a recipe can still be taken off it. The plan reads every line with today's rules, so "200 ml Geflügelfond, aus dem" (written before) and a new "300 ml Geflügelfond" have the same key and are priced as one need of 500 ml; on the list itself a new line merges into the old one by the same key, adds the amounts and keeps the old text of the name. A line whose key changed and that no new line meets stays as it is.

## Water is not bought

Water (Wasser, Leitungswasser, Trinkwasser, heißes/kaltes/lauwarmes/kochendes Wasser, Salzwasser, water, hot/cold/tap water) from a recipe never goes onto the shopping list when the recipe is added. On a list written before, a recipe line of water (it has a recipe behind it and no container unit) is not part of the plan, the line stays on the list. A line the shopper wrote himself ("Leitungswasser", "6 Flaschen Wasser", a line without a recipe) is meant to be bought and is planned. Mineral water, coconut water and tonic water are products and stay, and so do salt, pepper and oil (`src/water.ts`). The brine "Salzwasser" is cooking water; its salt has a line of its own in a recipe.

## Kitchen work and product words

Two kinds of words describe how an ingredient is prepared.

- **Kitchen work** that does not change what is bought: gehackt, gewürfelt, geschnitten, gerieben, geraspelt, verquirlt, geputzt, zerkleinert, gepresst, zerdrückt, halbiert, chopped, diced, minced, beaten, grated, trimmed, divided, juiced, zested, cubed, halved, quartered, entsaftet, abgerieben (`KITCHEN_WORDS` in `src/ingredientWords.ts`). In front of the noun it counts ("gehackte Tomaten" and "Tomaten" are two lines; exception: the list below), after a comma or in brackets it is ignored ("Zwiebeln, gehackt" is "Zwiebeln"). "fein", "grob", "dünn", "thinly" and similar directly in front of such a word are adverbs and fall away with it: "Zwiebeln, fein gehackt" is the same as "Zwiebeln, gehackt".
- **Product words** make another product and count everywhere: TK, tiefgekühlt, frozen, gekocht, cooked, geschält, peeled, grob, fein, coarse, fine, leicht, gehobelt, sliced, crushed, geräuchert, smoked, püriert, entkernt, frisch, fresh. So "gehackte", "geschälte" and plain "Tomaten" are three lines (except for the ingredients in the next section), as are TK-Spinat and Spinat, gekochter Schinken and Schinken, grobes and feines Meersalz, "almonds, sliced" and "almonds", "fresh yeast" and "yeast", "Ananas in Stücken" and "Ananas". As a prefix of a hyphenated word a product word is a word of its own: "TK-Erbsen" = "TK Erbsen" = "Erbsen (TK)", not "Erbsen".

## Ingredients where preparation is only kitchen work

For a short list of ingredients the same thing is bought whichever way it is prepared, so kitchen work in front of the noun is ignored there too (`WORK_NOUNS` in `src/ingredientWords.ts`): "gehackte Zwiebeln", "geschälte Zwiebeln", "Zwiebeln in Würfeln" and "Zwiebeln" are one line, as are "fein gehackte Petersilie" and "Petersilie", "finely chopped onion" and "onions". The noun is the last word (or last two, "bell pepper") of the name; synonyms of a listed name count ("Mohrrübe", "Küchenzwiebel"). The words after a comma follow the same rule ("Zwiebeln, geschält"). There are two kinds:

- **Produce** (vegetables, fruit and herbs that are bought fresh anyway): Zwiebel, Schalotte, Frühlingszwiebel, Lauchzwiebel, Petersilie, Schnittlauch, Koriandergrün, Karotte, Möhre, Sellerie, Lauch, Paprikaschote, Zucchini, Kartoffel, Apfel; onion, shallot, scallion, parsley, chives, cilantro, carrot, celery, leek, bell pepper, zucchini, courgette, potato, apple. Ignored: the kitchen words above, plus sliced, geschält, gepellt, peeled and "frisch"/"fresh". "frisch" is ignored here on purpose: nobody buys dried parsley or chives under the plain name, and "frische Petersilie" means "Petersilie". Everywhere else "frisch" stays a product word ("fresh yeast").
- **Garlic** (Knoblauch, Knoblauchzehe, garlic): like produce, and zerstoßen/crushed is kitchen work too.

Spices and herbs with two meanings are deliberately not on the list: Ingwer, Koriander, Thymian, Rosmarin, Minze, Dill, Basilikum, Paprika and their English names. They are also sold dried, ground or as seed, so "frisch", "gerieben" or "gehackt" in front of the noun may tell two products apart. They behave as every other ingredient (see above): "gehackter Koriander" is not "Koriander", but "Koriander, gehackt" is. Better two lines than one wrong line.

What still counts everywhere: variety and product words ("rote Zwiebeln" and "Zwiebeln" are two lines, "getrocknete Petersilie" and "Petersilie" are two lines, and so are TK, tiefgekühlt, eingelegt, gemahlen, gekocht, geröstet and geräuchert). Compounds are other words and stay apart: Frühlingszwiebeln, Knoblauchpulver, Zwiebelpulver, Röstzwiebeln, Bratkartoffeln, Kartoffelpüree, Apfelmus, Staudensellerie, Petersilienwurzel, sweet potato, green onion. Zitronen are not on the list (zest and juice are other products), nor are Tomaten (gehackte Tomaten are a tin), Mandeln, Käse or Pilze; "geriebener Käse" and "Parmesan, gerieben" behave as before.

Ready-made goods in a jar ("minced garlic", "crushed garlic", "sliced apples") are taken for the fresh thing: the list does not tell them apart unless the recipe says "TK", "eingelegt" or the like, which then counts. "2 Knoblauchzehen, gepresst" and "1 Zehe Knoblauch" add up to "3 Zehen Knoblauch".

The name written for a merged line is the plainest form: "Zwiebeln", not "gehackte Zwiebeln". This also holds for a line already on the list: "2 gehackte Zwiebeln" and a new "1 Zwiebel" become "3 Zwiebeln". Only kitchen work in front of a listed noun counts as extra words for this; a name edited by hand in any other way stays as written.

## What stays part of the identity

Variety and kind words are never dropped, so these are different ingredients: Dinkelmehl, Weizenmehl, Roggenmehl, Weizenvollkornmehl; Type 405, 550 and 1050; brauner and weißer Zucker, Puderzucker, Vanillezucker; Eigelb and Eiweiß; rote Zwiebel and Zwiebel; Meersalz and Salz; getrocknetes and frisches Basilikum (frisch is a product word); gemahlene Mandeln and Mandeln; Thunfisch in Öl and in Wasser; Kräuter and Kraut.

Fat levels stay apart: Milch, Vollmilch (also "Milch 3,5 %"), fettarme Milch (also "Milch 1,5 %") and Milch 1,5 % are different lines.

A plain "Mehl" is not "Weizenmehl": the list does not guess which flour is meant. Compound words are different words, so "Weizenmehl" is also not "Mehl" (stores still match compounds by their last word, see "Stores" above, after a prefix of three letters or more: "Reis" is not "Eis").

## Cans and jars with a size

A can, jar or pack comes with a size, and cans of different sizes are not one more can (`src/containerSize.ts`). This holds for the units can(s), Dose(n), Glas/Gläser, package(s) and Packung(en). A number with a unit in brackets next to such a unit is the size: "1 (14 oz) can crushed tomatoes", "1 can (14 oz) crushed tomatoes" and "1 can crushed tomatoes (14 oz)" are all written on the list as `1 can crushed tomatoes (14 oz)`; the size is the last part of the name. Lead words in the bracket ("à", "je", "each", "ca.", `SIZE_LEAD_WORDS`) are dropped, spaces and letter case do not count ("14oz" is "14 oz"), and a bracket without a number ("(kleine)") is no size. For identity the size is not read as a kind (it does not change the ingredient key) but it is compared when lines are merged:

- Equal sizes are added up: two cans of 14 oz are `2 cans`.
- Different sizes stay on two lines. "No size" is a size of its own: a can without size joins only cans without size, so the result does not depend on which line was on the list first.
- "14 oz" and "14-ounce" are written differently and stay two lines (two lines are better than one wrong line).

Other units keep their bracket as before ("1 stick (113 g) butter" is `1 stick butter`; the bracket does not hide the unit). Lines that were on the list before this rule ("1 crushed tomatoes", "2 Dosen Tomaten, à") are not rewritten; adding the recipe again can give a second line next to them.

## The name to buy by

The list name is the identity; a store sells things under plainer names. For the price search and the product match the list name is turned into a buy name (`src/buyName.ts`):

- **Preparation is optional only for a spice:** gemahlen, ground, gerieben and the other kitchen words are no word a product must have for pepper, nutmeg, cinnamon, cumin, cardamom, cloves, allspice and turmeric ("frisch gemahlener Pfeffer", "geriebene Muskatnuss"; `optionalAllowed` in `src/buyName.ts`). A product with the word scores a little higher ("Pfeffer gemahlen" before "Schwarzer Pfeffer"), a product without it still meets the item. The identity does not change: "geriebene Muskatnuss" and "Muskatnuss" are still two list lines. For everything else the word stays required, because it makes another product: "gehackte Tomaten" are a can, "geriebener Käse", "gehackte Mandeln", "gemahlene Mandeln" and "gehackter Koriander" are not "Käse", "Mandeln" and "Koriander", and "Gehacktes" is mince, not a word to drop. Words that make another product stay required everywhere: getrocknet, geschält, TK, crushed, sliced ("getrocknete Petersilie" is not "Petersilie").
- **Alternatives are tried in order:** the main name first, then "ersatzweise ..." and "X oder Y". The alternative is searched only when the main name found no product with a price. Water is never a buy name: it is dropped from the names, so "Wasser oder Brühe" buys "Brühe" (the alternative moves up). A name has at most two buy names (the main one and one alternative), so a store is asked at most twice per item.
- **"oder" cuts only between two nouns (`src/buyOr.ts`):** "Butter oder Margarine" are two names. "rote oder gelbe Paprika" are "rote Paprika" and "gelbe Paprika" (the adjectives get the noun behind them), "Schweine- oder Rinderhack" are "Schweinehack" and "Rinderhack" (a hyphen part gets the head of the compound behind it; with a head the plugin does not know it is left out). A single word in front of a longer right side is the modifier of its head and nothing is cut, unless it is a German noun the plugin knows: "chicken or vegetable stock", "milk or dark chocolate", "rice or white wine vinegar", "red or yellow bell pepper" and "fresh or frozen peas" stay one name (an English word in front of an open compound is a modifier, so "chicken" is never searched alone), "Honig oder brauner Zucker" are two. Where it cannot tell ("Pilze oder frische Kräuter") the text stays one name that no product meets by chance: a wrong price is worse than none.
- **A container is a hint, not a word:** "Kichererbsen, aus der Dose" and "Kichererbsen (aus der Dose)" are searched as "Kichererbsen"; the container ("Dose", "Glas") goes along as the hint for the aisle, like the unit of "1 Dose", and is part of the key of the wanted item, so tinned and fresh goods stay two needs. The container is read from the list name as the line holds it (also a line from an older version, "Tomaten, aus der", is "Dose"), and the plan matches an item by the same buy names as the fetch. A pack the thing comes from ("aus der Packung", "aus dem Becher", "aus dem Würfel") is no can: it is left out and nothing is guessed. The identity on the list keeps the container.
- **Misses are remembered per buy name:** a "not found" of the last 30 days is stored under the key of the buy name and its alternatives, so a miss recorded for the name the list wrote does not block the plainer name. A key longer than 60 characters (the limit of a stored miss) is cut and ends in a short fingerprint, so it is kept and two long keys stay two.

## Synonyms

A small table (`SYNONYMS` in the source) joins names for the same thing, for example Zucker = Kristallzucker = weißer Zucker, Ei = Hühnerei, Möhre = Karotte, Salz = Speisesalz = Kochsalz, Pfeffer = schwarzer Pfeffer, sugar = granulated sugar, powdered sugar = icing sugar, zucchini = courgette. Words are never translated: "Mehl" and "flour" stay two lines.

## Merged lines

Amounts are added up only for units that add up: g with kg, ml with l, EL with EL, TL with TL, Päckchen with Pck. and Pkg, pieces and amounts without a unit. Spoons are never added to weights; such an ingredient stays on two lines. A German noun ending in a unit word is split: "2 Knoblauchzehen" is "2 Zehen Knoblauch" (also Scheibe, Zweig, Dose).

The name of the line already on the list stays as it is, also when you edited it by hand. It changes only to the main spelling of a synonym group ("Zucker" instead of "Kristallzucker", written without state words) and to the plural for counted things when the amount is above 1 ("1 Zwiebel" and "1 Zwiebel" are "2 Zwiebeln", "1 Apfel" and "2 Äpfel" are "3 Äpfel"; English adds -s; words the rules do not know stay). A new line is written without state and use words ("weiche Butter" is "Butter").

## Amount per recipe

The note only holds `- [ ] 500 g Mehl · A, B`. Amounts per recipe are not stored and not calculated by the plugin yet (follow-up issue): they depend on the servings each recipe was added with and on the ingredients skipped as already there, which the note does not keep.
