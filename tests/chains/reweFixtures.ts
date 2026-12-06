// Answers of the two REWE services as the tests build them: the structure (field names) of the services, invented markets, products and prices (ADR 0018).

export interface FxMarket {
  wwIdent?: unknown;
  displayName?: string;
  companyName?: string;
  street?: string;
  houseNumber?: unknown;
  zipCode?: string;
  city?: string;
  latitude?: unknown;
  longitude?: unknown;
}

const market = (n: number, over: FxMarket = {}) => ({
  wwIdent: `430010${n}`,
  displayName: "REWE Markt",
  distance: 100 * n,
  latitude: `50.9${n}000`,
  longitude: `6.9${n}000`,
  companyName: "REWE Beispiel oHG",
  zipCode: "50667",
  street: `Musterweg ${n}`,
  city: "Beispielstadt / Mitte",
  houseNumber: null,
  signedMapsUrl: `/api/markets/430010${n}/map`,
  isPickupStation: false,
  pickupVariant: "Abholservice",
  pickupStation: false,
  ...over,
});

/** The market selection's answer: a list of three invented pickup markets, or the given entries. */
export const marketsAnswer = (entries?: FxMarket[]): string =>
  JSON.stringify(entries ?? [market(1), market(2), market(3)]);
export const oneMarket = (over: FxMarket = {}): FxMarket => market(4, over);

export interface FxProduct {
  id?: unknown;
  title?: unknown;
  current?: unknown;
  regular?: unknown;
  refund?: unknown;
  grammage?: unknown;
  base?: unknown;
}

/** One product of the stationary search, prices in cents; the image address and brand are in the answer and never read. */
export const product = (p: FxProduct) => ({
  id: p.id,
  title: p.title,
  image: "https://img.example.invalid/pic.png",
  pricing: {
    grammage: p.grammage ?? "250g (1 kg = 7,16 €)",
    base: p.base ?? { value: 716, quantity: 1, unit: "KG" },
    current: p.current,
    regular: p.regular ?? p.current,
    refund: p.refund ?? 0,
  },
  isBiocide: false,
  brand: "beispielmarke",
  commodityGroup: 2011,
  availableInOnlineShop: true,
});

export const searchAnswer = (products: FxProduct[], term = "x"): string =>
  JSON.stringify({ products: products.map(product), state: "eyJ4IjoxfQ", term });

export const BUTTER: FxProduct[] = [
  { id: "1000001", title: "Beispiel Butter 250g", current: 179 },
  { id: "1000002", title: "Probe Butter mild gesäuert 250g", current: 111, regular: 299 },
  {
    id: "1000003",
    title: "Muster Butterkeks 200g",
    current: 129,
    grammage: "200g (1 kg = 6,45 €)",
    base: { value: 645, quantity: 1, unit: "KG" },
  },
];
export const ZWIEBELN: FxProduct[] = [
  {
    id: "2000001",
    title: "Zwiebeln 1,5kg",
    current: 149,
    grammage: "1,50kg (1 kg = 0,99 €)",
    base: { value: 99, quantity: 1, unit: "KG" },
  },
  {
    id: "2000002",
    title: "Zwiebel gelb ca. 120g",
    current: 15,
    grammage: "1 Stück ca. 120 g (1 kg = 1,29 €)",
    base: { value: 129, quantity: 1, unit: "KG" },
  },
];
export const MILCH: FxProduct[] = [
  {
    id: "3000001",
    title: "Beispiel H-Milch 3,5% 1l",
    current: 109,
    grammage: "1l",
    base: { value: 0, quantity: 0, unit: "" },
  },
  {
    id: "3000002",
    title: "Probe H-Milch 1,5% 1l Mehrweg",
    current: 95,
    refund: 15,
    grammage: "1l",
    base: { value: 0, quantity: 0, unit: "" },
  },
];
