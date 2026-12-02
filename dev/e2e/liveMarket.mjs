// A real Penny market for the live checks, read from Penny's public market list at run time (no market id, address or region is kept in
// the repository). The first market with a postcode starting "50" and a valid selling region; the Stores note line is built from the
// list's own fields, so id, label and region always belong together. Local dev tool, not part of CI.
export async function pennyStoreLines(de) {
  const res = await fetch("https://www.penny.de/.rest/market", {
    headers: { "user-agent": "better-cooking-dev-check" },
  });
  if (!res.ok) throw new Error(`Penny market list: HTTP ${res.status}`);
  const list = await res.json();
  const m = list.find(
    (e) => /^50\d{3}$/.test(e.zipCode ?? "") && e.wwIdent && e.sellingRegion && e.streetWithHouseNumber,
  );
  if (!m) throw new Error("Penny market list: no market with a postcode starting 50");
  const label = `${m.marketName || "Penny"}, ${m.streetWithHouseNumber}, ${m.zipCode} ${m.city}`;
  return `- ${de ? "Kette" : "Chain"}: penny\n- ${de ? "Markt" : "Market"}: ${m.wwIdent} · ${label}\n- Region: ${m.sellingRegion}`;
}

/**
 * Two different real Penny markets for the live checks that need two stores of one chain (postcode starting "50", a valid selling region), read from
 * the public list at run time like `pennyStoreLines`; each is `{ id, region, label }`. Nothing of it is kept in the repository.
 */
export async function pennyMarketPair() {
  const res = await fetch("https://www.penny.de/.rest/market", {
    headers: { "user-agent": "better-cooking-dev-check" },
  });
  if (!res.ok) throw new Error(`Penny market list: HTTP ${res.status}`);
  const list = await res.json();
  const ok = list.filter(
    (e) => /^50\d{3}$/.test(e.zipCode ?? "") && e.wwIdent && e.sellingRegion && e.streetWithHouseNumber,
  );
  if (ok.length < 2) throw new Error("Penny market list: fewer than two markets with a postcode starting 50");
  const pick = (m) => ({
    id: String(m.wwIdent),
    region: String(m.sellingRegion),
    label: `${m.marketName || "Penny"}, ${m.streetWithHouseNumber}, ${m.zipCode} ${m.city}`,
  });
  return [pick(ok[0]), pick(ok.find((m) => m.wwIdent !== ok[0].wwIdent))];
}
