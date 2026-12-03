// Self-written item names by the category they belong to (tests/aisles.test.ts), German and English; "|" separates names.
import type { AisleId } from "../src/aisles";

const list = (text: string) => text.split("|");

export const CASES: Record<AisleId, string[]> = {
  produce: list(
    `Kirschtomaten|Tomaten|Strauchtomaten|tomatoes|cherry tomatoes|Zwiebeln|rote Zwiebel|Frühlingszwiebeln|` +
      `onions|Knoblauch|Knoblauchzehen|garlic|Kartoffeln|festkochende Kartoffeln|Süßkartoffel|sweet potatoes|` +
      `Karotten|Möhren|carrots|Gurke|Salatgurke|cucumber|Zucchini|courgette|Paprikaschote|Paprika|` +
      `red bell pepper|Brokkoli|broccoli|Blumenkohl|Rotkohl|Spinat|spinach|Rucola|Eisbergsalat|lettuce|Lauch|` +
      `Porree|leek|Sellerie|Staudensellerie|Fenchel|Kürbis|Rote Bete|beetroot|Spargel|Ingwer|ginger|` +
      `Champignons|mushrooms|Steinpilze|Äpfel|Apfel|apples|Birnen|Bananen|banana|Zitrone|Zitronen|lemons|` +
      `Limetten|limes|Orangen|Trauben|Weintrauben|Erdbeeren|strawberries|Himbeeren|Heidelbeeren|blueberries|` +
      `Avocado|Mango|Ananas|Melone|Petersilie|parsley|Schnittlauch|Basilikum|basil|Koriander|cilantro|` +
      `Thymian|Rosmarin|Dill|Minze|grüne Bohnen|green beans|Zuckerschoten|Suppengrün|Zitronenschale|` +
      `Süßkartoffeln, in Würfeln|Radieschen|Kohlrabi|Pastinake`,
  ),
  bakery: list(
    `Brot|Roggenbrot|Vollkornbrot|Toastbrot|Baguette|Brötchen|Semmeln|Croissants|Ciabatta|bread|` +
      `bread rolls|Fladenbrot|Knäckebrot|Tortillas|Wraps|Brezeln|Bagels|Pita|naan|Zwieback|Kuchen|` +
      `Burgerbrötchen|Pumpernickel|Tortenboden|Käsekuchen`,
  ),
  dairy: list(
    `Milch|Vollmilch|Milch 3,5 %|Buttermilch|milk|whole milk|Butter|butter|Margarine|Sahne|Schlagsahne|` +
      `Kaffeesahne|saure Sahne|Sauerrahm|Schmand|Crème fraîche|sour cream|heavy cream|Käse|Frischkäse|` +
      `cream cheese|Hartkäse|Mozzarella|Parmesan|Gouda|Feta|Halloumi|Mascarpone|Ricotta|cheddar|Joghurt|` +
      `Naturjoghurt|yogurt|Quark|Magerquark|Skyr|Eier|Ei|eggs|Eigelb|Eiweiß|Wachteleier|Tofu|Räuchertofu|` +
      `Hummus|Blätterteig|Pizzateig|Frischhefe|fresh yeast|Hafermilch|Haferdrink|Eier (Größe M)`,
  ),
  meat: list(
    `Hähnchenbrust|Hähnchen|Hühnerbrust|Hühnchen|chicken breast|chicken thighs|Putenbrust|Putenschnitzel|` +
      `Putenstreifen|turkey|Hackfleisch|Rinderhack|Rindfleisch|Rinderfilet|beef|ground beef|Schweinefilet|` +
      `Schweinebauch|Schweineschulter|pork|Lamm|Lammkeule|lamb|Kalbsschnitzel|Bratwurst|Würstchen|Salami|` +
      `Leberwurst|Schinken|Kochschinken|Bacon|bacon|Speck|Frühstücksspeck|ham|Lachs|Räucherlachs|Lachsfilet|` +
      `salmon|Forelle|Kabeljau|Garnelen|shrimp|Fisch|Fischfilet|Hering|Entenbrust|Gulasch|Steak|sausages|` +
      `minced meat`,
  ),
  dry: list(
    `Weizenmehl|Dinkelmehl|Mehl|Mehl, Type 405|Vollkornmehl|flour|all-purpose flour|Paniermehl|` +
      `Semmelbrösel|breadcrumbs|Nudeln|Spaghetti|Penne|pasta|Eiernudeln|Reisnudeln|rice noodles|Reis|` +
      `Basmatireis|Milchreis|rice|Couscous|Bulgur|Quinoa|Hirse|Polenta|Grieß|Zucker|Puderzucker|` +
      `brauner Zucker|Vanillezucker|sugar|brown sugar|icing sugar|Backpulver|baking powder|Natron|` +
      `baking soda|Trockenhefe|yeast|Speisestärke|Maisstärke|cornstarch|Kakaopulver|cocoa|Haferflocken|` +
      `rolled oats|oats|Müsli|Walnüsse|Haselnüsse|gemahlene Mandeln|Mandeln|almonds|Cashewkerne|Pinienkerne|` +
      `Sonnenblumenkerne|Sesam|Leinsamen|sesame seeds|Rosinen|raisins|Datteln|Linsen|rote Linsen|lentils|` +
      `Gelatine|Schokotropfen|chocolate chips|Kokosraspeln|Reispapier|Vanilleextrakt|Backaroma|` +
      `Kartoffelpüree|Rosenwasser`,
  ),
  cans: list(
    `Dosentomaten|Tomaten (Dose)|Tomaten, aus der Dose|canned tomatoes|gehackte Tomaten|passierte Tomaten|` +
      `Tomaten, gehackt|crushed tomatoes|diced tomatoes|Tomatenmark|tomato paste|Passata|Tomatensauce|` +
      `Kokosmilch|Kokosnussmilch|coconut milk|Kokosmilch (Dose)|Gemüsebrühe|Hühnerbrühe|chicken stock|beef broth|Brühe|Senf|` +
      `Dijonsenf|mustard|Ketchup|Mayonnaise|Pesto|Sojasauce|soy sauce|Worcestersauce|Salsa|Honig|honey|` +
      `Ahornsirup|maple syrup|Marmelade|Erdnussbutter|peanut butter|Nutella|Oliven|olives|Kapern|` +
      `Gewürzgurken|Mais|Mais (Dose)|Kidneybohnen|kidney beans|weiße Bohnen|black beans|Kichererbsen|` +
      `chickpeas|Thunfisch|tuna|Sardellen|Sauerkraut|Apfelmus|Currypaste|curry paste|Ananas (Dose)|` +
      `Pfirsiche, Dose|Spargel (Glas)|Gurken im Glas|Tomatensuppe|Sambal Oelek|Tahini`,
  ),
  spices: list(
    `Salz|Meersalz|salt|sea salt|Pfeffer|schwarzer Pfeffer|Pfeffer, schwarz|black pepper|Cayennepfeffer|` +
      `Paprikapulver|Paprika edelsüß|smoked paprika|Zimt|Zimtstange|cinnamon|Kurkuma|turmeric|Kreuzkümmel|` +
      `cumin|Currypulver|curry powder|Muskatnuss|nutmeg|Kardamom|Nelken|Lorbeerblätter|bay leaves|Oregano|` +
      `Majoran|Vanilleschote|vanilla bean|Chiliflocken|chili flakes|Knoblauchpulver|garlic powder|` +
      `Gewürzmischung|Kräuter der Provence|Olivenöl|Sonnenblumenöl|Rapsöl|Sesamöl|olive oil|oil|` +
      `vegetable oil|Kokosöl|Essig|Balsamicoessig|Apfelessig|balsamic vinegar|Zitronensaft|lemon juice|` +
      `Senfkörner|Wacholderbeeren|Kokosfett`,
  ),
  sweets: list(
    `Schokolade|Zartbitterschokolade|dark chocolate|Vollmilchschokolade|Kekse|Butterkekse|cookies|` +
      `Müsliriegel|Chips|Kartoffelchips|tortilla chips|Salzstangen|Cracker|Popcorn|Gummibärchen|Lakritz|` +
      `Lebkuchen|Erdnussflips|Marshmallows|Pralinen`,
  ),
  frozen: list(
    `TK-Erbsen|Erbsen (TK)|Erbsen|frozen peas|tiefgekühlter Spinat|Rahmspinat|TK-Spinat|Tiefkühlpizza|` +
      `Pizza|Pommes|Pommes frites|Kroketten|Fischstäbchen|Eiscreme|Vanilleeis|ice cream|Speiseeis|Eiswürfel|` +
      `frozen berries|TK-Beeren|tiefgefrorene Garnelen|Garnelen (TK)|Brötchen, tiefgekühlt`,
  ),
  drinks: list(
    `Mineralwasser|Sprudel|sparkling water|Orangensaft|Apfelsaft|orange juice|Tomatensaft|Apfelschorle|` +
      `Cola|Limonade|lemonade|Tonic Water|Bier|beer|Rotwein|Weißwein|red wine|white wine|Sekt|Prosecco|Rum|` +
      `Wodka|Whisky|Eierlikör|Kaffee|coffee|coffee beans|Espresso|Tee|Kräutertee|Pfefferminztee|Grüntee|` +
      `Eistee|Teebeutel|Weinbrand|Kirschwasser`,
  ),
  household: list(
    `Spülmittel|dish soap|Spülmaschinentabs|Spülmaschinensalz|Spülschwamm|Allzweckreiniger|Waschmittel|` +
      `Waschpulver|Seife|Handseife|Shampoo|Duschgel|Zahnpasta|toothpaste|Toilettenpapier|Küchenpapier|` +
      `Küchenrolle|kitchen paper|paper towels|Küchentücher|Taschentücher|Servietten|napkins|Alufolie|` +
      `Frischhaltefolie|aluminum foil|cling film|Backpapier|Gefrierbeutel|Müllbeutel|Batterien|Kerzen|` +
      `Katzenfutter`,
  ),
  other: list(`xyzzy|Wasabi-Dingens||   |1|Quuxmix|Sonstiges Zeug|Quuxbaz`),
};
