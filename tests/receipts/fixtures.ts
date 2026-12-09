// Invented receipts for the tests of ADR 0014 (no real receipt, not even a redacted one; the products, prices, numbers and the store are made up). The layout
// follows what the ADR records of the REWE and Penny eBon: item lines with a tax class, a quantity or weight line under the item, `SUMME EUR`, payments
// after it, a tax table, the date and time near the end. The numbers in the card and TSE lines are obviously fake and must never reach a note.

/** A REWE bon with a quantity, a weight, a discount under an item, a deposit, a returned deposit and an employee discount summed per tax class. */
export const REWE_BON = `REWE Markt GmbH
Beispielweg 1
12345 Musterstadt

EUR
KIWI GOLD                     3,16 B
  4 Stk x                     0,79
HAFERDRINK                    2,58 B
  2 Stk x                     1,29
Preisvorteil                 -0,40 B
BANANEN                       1,97 B
  0,792 kg x   2,49 EUR/kg
PFAND EINWEG                  0,25 A
LEERGUTBON                   -0,25 A
BROT DUNKEL                   2,49 B
Mitarbeiterrabatt 5%         -0,45 B
-------------------------------------
SUMME            EUR          9,35
Geg. VISA        EUR          9,35

Steuer %        Netto    Steuer   Brutto
B =  7,0%       8,74     0,61     9,35
A = 19,0%       0,00     0,00     0,00

Datum:   04.12.2026
Uhrzeit: 12:34:56 Uhr
Bon-Nr.  0000
Markt:   0000 Kasse: 0 Bed.: 000000
Kartennummer: ************0000
TSE-Signatur: ABCDEFGHIJKLMNOPQRSTUVWXYZ000000
TSE-Seriennummer: 0000000000000000
TSE-Transaktion: 000000
Vielen Dank fuer Ihren Einkauf
`;

/** A Penny bon in the same layout, paid in cash, without a time line of seconds. */
export const PENNY_BON = `PENNY Markt GmbH
Musterstr. 2
54321 Beispielstadt
EUR
VOLLMILCH 3,5%                1,15 B
TOMATEN                       2,29 B
SUMME            EUR          3,44
Geg. BAR         EUR         10,00
Rueckgeld        EUR          6,56
Datum:   05.12.2026   Uhrzeit: 08:15 Uhr
`;

/** The same bon as REWE_BON but with one line missing: the lines do not add up to the printed total. */
export const REWE_BON_MISSING_LINE = REWE_BON.replace("BROT DUNKEL                   2,49 B\n", "");

/** A bon of a chain this part does not read. */
export const OTHER_BON = `Beispielmarkt AG
Hauptstr. 3
SUMME            EUR          1,00
`;

/** An invented Kaufland bon (built from the ADR's layout description, not from a real bon): quantity and weight lines, a `Mengenrabatt` under an item, a deposit, a returned deposit, the total as `Summe`, a two-digit year, a Kaufland Card line and TSE data that must never be read. */
export const KAUFLAND_BON = `Kaufland
Musterweg 5
12345 Beispielstadt
Tel.: 000 000000
Haferdrink                    2,58 B
  2 x  1,29
Mengenrabatt                 -0,40
Bananen                       1,97 B
  0,792 kg x 2,49 EUR/kg
Pfand                         0,25 A
Leergutbon                   -0,25 A
Bio Butter                    2,19 B
-------------------------------------
Summe                  EUR    6,34
Kartenzahlung          EUR    6,34

Steuer %        Netto    Steuer   Brutto
B =  7,0%       5,92     0,42     6,34
A = 19,0%       0,00     0,00     0,00

Kaufland Card: 0000000000000
04.12.26 12:34 Bon-Nr 0000
Markt 0000 Kasse 00
TSE-Signatur: ABCDEFGHIJKLMNOPQRSTUVWXYZ000000
TSE-Transaktion: 000000
Vielen Dank fuer Ihren Einkauf
`;

/** The same bon with the total as `SUMME EUR`, a four-digit year with the label `Datum`, cash and no tax class letters. */
export const KAUFLAND_BON_PLAIN = `KAUFLAND
Musterweg 5
Milch 1,5%   1,09
Brot   2,49
SUMME EUR   3,58
Bar   EUR   5,00
Rückgeld   EUR   1,42
Datum: 05.12.2026  Uhrzeit: 08:15:10
`;

/** A Kaufland bon with one line missing: the lines do not add up. */
export const KAUFLAND_BON_MISSING_LINE = KAUFLAND_BON.replace("Bio Butter                    2,19 B\n", "");

/** An invented Aldi-like bon: the chain in the head, an address, a phone line and a VAT id with amounts nowhere near them, plain items with a tax class letter, a quantity line, a deposit, cash payment with change, a tax table, and a card number and TSE block that must never be read. */
export const ALDI_LIKE_BON = `ALDI SÜD
Musterstr. 7
12345 Beispielstadt
Tel. 0123 456789
USt-IdNr. DE123456789
Joghurt Natur                 0,69 B
Bio Haferflocken              1,29 B
Mineralwasser                 0,35 A
  6 x  0,35
Pfand                         1,50 A
Butter 250 g                  1,99 B
-------------------------------------
Summe                         5,82
Bar                          10,00
Rückgeld                      4,18
A=19%   1,85   0,35   1,85
B= 7%   3,97   0,28   3,97
04.12.2026 17:45
Kartennummer ************1234
TSE-Signatur: ABCDEFGHIJKLMNOPQRSTUVWXYZ000000
Vielen Dank für Ihren Einkauf
`;

/** An invented dm-like bon: the tax class is a digit after the amount, `SUMME EUR`, a discount below an item, a bonus card line with a zero amount, a tax table with digit classes, the date in a `Datum` line after the payments. */
export const DM_LIKE_BON = `dm-drogerie markt
Beispielallee 9
54321 Musterdorf
Handcreme                     2,95 1
Zahnpasta Minze               1,45 1
Rabatt                       -0,30
Duschgel Test                 1,95 1
Kundenkarte 0000000000000     0,00
Zwischensumme                 6,05
SUMME EUR                     6,05
Girocard EUR                  6,05
1   19%   5,08   0,97   6,05
Datum: 05.12.2026
Uhrzeit: 09:12 Uhr
Terminal-ID 00000000
`;

/** An invented Lidl-like plain text paste: the chain on the first line, `Zu zahlen` as the total, an item with a quantity in the line (`2 * 1,49`). */
export const LIDL_LIKE_BON = `Lidl sagt Danke
Beispielgasse 2
01234 Probenstadt
Apfelsaft 2 * 1,49            2,98 B
Brot Dinkel                   2,19 B
Käse Gouda 200 g              1,89 B
Zu zahlen                     7,06
Kartenzahlung                 7,06
Datum 06.12.2026 Uhrzeit 18:03
`;

/** An invented bon of a store no list knows: the review asks for the chain. */
export const UNKNOWN_STORE_BON = `Frischemarkt Beispiel
Dorfstr. 1
Brötchen                      0,45 B
Kaffee                        4,99 B
Total                         5,44
Bar                           5,44
07.12.2026 08:00
`;
