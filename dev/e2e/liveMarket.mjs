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
