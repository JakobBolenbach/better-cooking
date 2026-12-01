// From a store form to the change it asks for (issue #238): only the fields the user changed, each with the value the form was opened on,
// so the write happens only if the note still says that (src/storesEdit.ts). Pure. Tested in tests/storesDraft.test.ts.
import { parseKm } from "../storesCells";
import type { StoresEdit } from "../storesEdit";
import type { StoreInfo } from "../storesNote";
import type { StoreValues } from "./storesUi";

/** The values a form for a store starts with: an unreadable distance starts empty. */
export const startValues = (s: StoreInfo | null): StoreValues => ({
  name: s?.name ?? "",
  place: s?.place ?? "",
  km: s?.km === undefined ? "" : String(s.km),
});

/** The change for a store form; null when nothing changes (the form is only closed). */
export function storeEditOf(target: StoreInfo | null, v: StoreValues): StoresEdit | null {
  const name = v.name.trim();
  const place = v.place.trim();
  const km = v.km.trim() === "" ? undefined : parseKm(v.km);
  const placeChanged = place !== (target?.place ?? "");
  const kmChanged = km !== target?.km;
  if (target && name === target.name && !placeChanged && !kmChanged) return null;
  return {
    kind: "saveStore",
    name,
    was: target?.name,
    ...(placeChanged ? { place: { from: target?.place ?? "", to: place } } : {}),
    ...(kmChanged ? { km: { from: target?.km, to: km } } : {}),
  };
}
