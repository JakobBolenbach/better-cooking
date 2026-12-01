// What is open on the page "Stores & prices": the id of the one form that is open (a new store, a store, a new price, a price row).
// App because an open form is a layer for Esc (src/ui/keyboard.ts).
import { useState } from "preact/hooks";

export function useStoresUi() {
  const [form, setForm] = useState<string | null>(null);
  return { form, setForm };
}
export type StoresUi = ReturnType<typeof useStoresUi>;
