// Words of processed goods; used by the piece weights and the "gr." reading. Pure, no Obsidian.
import { ingredientKey } from "./ingredientKey";

/** Processed goods weigh nothing like the fresh piece ("getrocknete Tomaten", "geröstete Paprika"): a word with one of these stems blocks the match. */
const PROCESSED = [
  "getrocknet",
  "eingelegt",
  "geröstet",
  "gegrillt",
  "kandiert",
  "gekocht",
  "geräuchert",
  "püriert",
  "passiert",
  "tiefgekühlt",
  "gefroren",
  "mariniert",
  "gefüllt",
  "konserviert",
  "dried",
  "pickled",
  "roasted",
  "grilled",
  "candied",
  "smoked",
  "frozen",
  "cooked",
  "canned",
  "stuffed",
  "marinated",
].map((w) => ingredientKey(w));
export const isProcessed = (word: string): boolean => PROCESSED.some((p) => word.includes(p));

/** Product forms that make a mass of the food, as opposed to cooking states: "5 gr getrocknete Tomaten" is grams, "2 gr gekochte Kartoffeln" are pieces. */
const PRODUCT_FORMS = [
  "getrocknet",
  "eingelegt",
  "kandiert",
  "geräuchert",
  "dried",
  "pickled",
  "candied",
  "smoked",
].map((w) => ingredientKey(w));
export const isProductForm = (word: string): boolean => PRODUCT_FORMS.some((p) => word.includes(p));
