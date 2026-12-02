// English strings of the summary of a price fetch (#238, ADR 0012); added to src/strings/en.ts by src/i18n.ts.
import type { fetchDe } from "./fetchDe";

export const fetchEn: Record<keyof typeof fetchDe, string> = {
  fetchOfferN: "{n} offers",
  fetchOffer1: "1 offer",
  fetchRegularN: "{n} regular prices",
  fetchRegular1: "1 regular price",
  fetchNothingNew: "nothing new",
  fetchOk: "{name}: {parts} ✓",
  fetchPartial: "{name}: {parts}, but not everything was read",
  fetchBlocked: "{name} refused the request (the site blocks automated requests). The earlier prices are kept.",
  fetchBlockedKept: "{name} refused the request (the site blocks automated requests). Prices of {day} are kept.",
  fetchChanged: "The page of {name} changed; Better Cooking needs an update.",
  fetchOffline: "{name}: no connection. The earlier prices are kept.",
  fetchError: "{name}: something went wrong. The earlier prices are kept.",
};
