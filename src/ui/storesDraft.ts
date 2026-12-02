// From a store form to the change it asks for (issue #238): only the fields the user changed, each with the value the form was opened on,
// so the write happens only if the note still says that (src/storesEdit.ts). Pure. Tested in tests/storesDraft.test.ts.
import { parseKm } from "../storesCells";
import type { StoresEdit } from "../storesEdit";
import { storeId, type StoreInfo, type StoresNote } from "../storesNote";
import type { Draft, StoreValues } from "./storesUi";

/** The values a form for a store starts with: an unreadable distance starts empty. */
export const startValues = (s: StoreInfo | null): StoreValues => ({
  name: s?.name ?? "",
  place: s?.place ?? "",
  km: s?.km === undefined ? "" : String(s.km),
  chain: s?.chain ?? "",
});

/** The change for a store form; null when nothing changes (the form is only closed). */
export function storeEditOf(target: StoreInfo | null, v: StoreValues): StoresEdit | null {
  const name = v.name.trim();
  const place = v.place.trim();
  const km = v.km.trim() === "" ? undefined : parseKm(v.km);
  const placeChanged = place !== (target?.place ?? "");
  const kmChanged = km !== target?.km;
  const chainChanged = v.chain !== (target?.chain ?? "");
  if (target && name === target.name && !placeChanged && !kmChanged && !chainChanged) return null;
  return {
    kind: "saveStore",
    name,
    was: target?.name,
    ...(placeChanged ? { place: { from: target?.place ?? "", to: place } } : {}),
    ...(kmChanged ? { km: { from: target?.km, to: km } } : {}),
    ...(chainChanged ? { chain: { from: target?.chain ?? "", to: v.chain } } : {}),
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The form values for a store as it is now: fields the user did not touch (still what the form started with) take it over. */
function follow(d: Extract<Draft, { kind: "store" }>, now: StoreInfo): StoreValues {
  const fresh = startValues(now);
  const keep = (k: keyof StoreValues) => (d.values[k] === d.initial[k] ? fresh[k] : d.values[k]);
  return { name: keep("name"), place: keep("place"), km: keep("km"), chain: keep("chain") };
}

/**
 * After the note moved on: the form is pointed at the note as it is now. Fields the user did not change show the new state (and the form's
 * starting point moves along with it), only what was typed stays. A store is taken by its name; a store that is gone, or a row that is gone
 * or changed, is `lost`: the next save adds it as a new one, which is then a deliberate choice. A new store whose name now exists becomes the
 * edit of that store (`existing`). Returns the draft itself when nothing changes.
 */
export function retarget(d: Draft, note: StoresNote): Draft {
  if (d.kind === "store") {
    const now = note.stores.find((s) => s.id === (d.target ? d.target.id : storeId(d.values.name.trim())));
    if (!now) return d.target ? { ...d, target: null, lost: true } : d;
    if (same(now, d.target) && !d.lost) return d;
    return {
      ...d,
      target: now,
      lost: false,
      existing: d.target ? d.existing : true,
      values: follow(d, now),
      initial: startValues(now),
    };
  }
  if (!d.target) return d;
  const row = note.prices.find((e) => e.raw === d.target!.raw && e.nth === d.target!.nth);
  return row ? d : { ...d, target: null, lost: true };
}
