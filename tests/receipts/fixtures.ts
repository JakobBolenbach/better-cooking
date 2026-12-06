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

// The EDEKA layout is NOT verified against a real receipt: these two bons are built from the layout description of ADR 0014 and from what is
// publicly known (item lines with a tax class, `SUMME` with `EUR` or `€`, the payment as its own line, the date as dd.mm.yy, a tax table whose
// columns may start with the gross amount). Invented products, prices and numbers; the card and TSE numbers are obviously fake.

/** An EDEKA bon in the long form: labels for date and time, a quantity, a weight, a discount, a deposit, the tax table with the gross amount first. */
export const EDEKA_BON = `EDEKA Beispielmarkt
Teststrasse 7
12345 Musterstadt

EUR
BIO MILCH 1L                  2,58 B
  2 Stk x                     1,29
Aktionsrabatt                -0,40 B
BANANEN                       1,97 B
  0,792 kg x   2,49 EUR/kg
PFAND EINWEG                  0,25 A
SHAMPOO MILD                  3,99 A
BROT DUNKEL                   2,49 B
-------------------------------------
SUMME            EUR         10,88
Kartenzahlung    EUR         10,88

Steuer %    Brutto    Netto    Steuer
B =  7,0%     6,64     6,21      0,43
A = 19,0%     4,24     3,56      0,68

Datum:   05.12.2026
Uhrzeit: 14:32:10 Uhr
Bon-Nr.  0000
Deutschland Card: 9999999999999
Kartennummer: ************0000
TSE-Signatur: ABCDEFGHIJKLMNOPQRSTUVWXYZ000000
Vielen Dank fuer Ihren Einkauf
`;

/** An EDEKA bon in a short form: `E center` in the header, a two digit year without labels, the total with `€`, cash and change. */
export const EDEKA_BON_SHORT = `E center Beispielstadt
Musterweg 9
EUR
KAFFEE GEMAHLEN               4,99 B
TOMATEN                       2,29 B
SUMME             €           7,28
Bar               €          10,00
Rückgeld          €           2,72
05.12.26  09:05
`;

/** The long EDEKA bon with the bread line missing: the lines do not add up. */
export const EDEKA_BON_MISSING_LINE = EDEKA_BON.replace("BROT DUNKEL                   2,49 B\n", "");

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
