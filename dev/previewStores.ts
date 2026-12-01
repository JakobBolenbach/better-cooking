// The Stores note of the preview (?laeden=1 opens the page "Stores & prices"; laeden=leer: empty note). The example is
// tests/fixtures/lists/Stores.md or Läden.md, the same files `pnpm e2e` puts into its vault. The page changes it with the
// same function the plugin uses (src/storesEdit.ts).
import fixture from "bc-fixture";
import type { NoteLang } from "../src/noteFormat";
import { editStoresNote, type StoresEdit } from "../src/storesEdit";
import type { StoresResult } from "../src/ui/storesUi";

/** `noKm`: the example without distances (the plan then ranks by prices and per-store cost). */
export function previewStores(lang: NoteLang, empty: boolean, render: () => void, noKm = false) {
  const example = lang === "de" ? fixture.stores : fixture.storesEn;
  let text = empty ? "" : noKm ? example.replace(/^- (Distance|Entfernung):.*\n/gm, "") : example;
  return {
    text: () => text,
    edit: (e: StoresEdit): Promise<StoresResult> => {
      const heading = lang === "de" ? "# Läden\n" : "# Stores\n";
      const r = editStoresNote(text || heading, e, lang);
      if (r.reason === "written") text = r.text;
      render();
      return Promise.resolve(r.reason);
    },
  };
}
