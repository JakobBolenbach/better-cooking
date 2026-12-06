// Preview of "Fetch prices" (#238): ?holen=1 shows the bar as it is at rest (the first-run notice already confirmed), ?holen=referenz the question about the reference host alone (Aldi Nord, own box), ?holen=abgelehnt a device that said no to the reference box (the menu has the way back), ?holen=frage with the
// notice still to confirm (tap the button), ?holen=sucht a store search that holds the request gate (the buttons wait and the bar says why, #300), ?holen=lauf a run frozen half-way, ?holen=zaehlt (and zaehlt2) the same with the requests, seconds and time left of each chain, ?holen=fertig the summary of a finished run, ?holen=lidlzu the line of a flyer that gave nothing usable (with ?lidl=gelesen the button "Read the flyer again"), ?holen=lidlwechsel the line when Lidl lists another flyer than the one asked about, ?lidl=heute a Lidl store whose day is closed after a refusal (the line "for today done", no button), ?holen=lidlspaet the same download after 180 s, ?holen=lidl the download of the Lidl flyer half-way (with ?lidl=1 the Stores note has a Lidl store and its button runs a pretend download). ?veraltet=1 (with
// ?preise=1) makes the note of Aldi a week old. A tap on the button runs a pretend fetch (no network): offers, then regular prices.
import { chainOf } from "../src/chains";
import type { ChainInUse, FetchState, PricesApi } from "../src/fetchProgress";
import type { RunEntry } from "../src/fetchStatus";
import { RequestGate } from "../src/requestGate";
import { parseStoresNote } from "../src/storesNote";

const ok = (name: string, offers: number, regular: number): RunEntry => ({
  name,
  outcome: { status: "ok", products: [], urls: [] },
  offers,
  regular,
});

/** The summary entry of a Lidl run that gave no rows, as a real run writes it (the chain's name, the status of the merge). */
const lidlEntry = (flyer: NonNullable<RunEntry["flyer"]>, status: "changed" | "partial"): RunEntry => ({
  name: "Lidl",
  outcome: { status, products: [], urls: [] },
  offers: 0,
  regular: 0,
  flyer,
});

const DONE: RunEntry[] = [
  ok("Aldi Nord", 306, 14),
  { ...ok("Penny", 0, 0), outcome: { status: "blocked", products: [], urls: [] }, keptDay: "2026-11-30" },
  { name: "Rewe", outcome: { status: "error", products: [], urls: [] }, offers: 0, regular: 0, skipped: "unavailable" },
];

export function previewFetch(mode: string | null, render: () => void): PricesApi {
  // ?holen=referenz: a device that confirmed the first-run notice before is asked about Aldi Nord (reference prices) alone; ?holen=frage also names it.
  let confirmed = mode !== "frage";
  let auto = mode !== "frage";
  let referenceTicked = mode !== "referenz" && mode !== "frage" && mode !== "abgelehnt";
  let answered = mode === "abgelehnt";
  let state: FetchState = { running: false, stores: [], entries: mode === "fertig" ? DONE : null };
  if (mode === "lidl")
    state = {
      running: true,
      stores: [{ id: "lidl", name: "Lidl Musterstadt", step: "flyer", since: Date.now() - 23_000 }],
      entries: null,
    };
  // ?holen=lidlspaet: the download has run for 200 s ("takes longer than 180 s and keeps running").
  if (mode === "lidlspaet")
    state = {
      running: true,
      stores: [{ id: "lidl", name: "Lidl Musterstadt", step: "late", since: Date.now() - 200_000 }],
      entries: null,
    };
  if (mode === "lidlzu") state = { running: false, stores: [], entries: [lidlEntry("unusable", "changed")] };
  // ?holen=lidlwechsel: Lidl lists another flyer now than the one the question named (nothing was downloaded; the entry a real run writes).
  if (mode === "lidlwechsel") state = { running: false, stores: [], entries: [lidlEntry("flyerChanged", "partial")] };
  if (mode === "lauf")
    state = {
      running: true,
      stores: [
        { id: "aldi", name: "Aldi", step: "regular" },
        { id: "penny", name: "Penny", step: "waiting" },
      ],
      entries: null,
    };
  // ?holen=zaehlt: three chains side by side, one done (Kaufland, two requests of two) and two running (Penny and Aldi Süd, both in their last part with an exact total, so the time left is given; only states a run can reach); ?holen=zaehlt2: the same with a chain that knows no total (the regular prices of Aldi Süd), so no time left; ?holen=zaehlt3: Aldi Süd in its offers with the regular prices still to follow, so only the count and no time left.
  if (mode === "zaehlt" || mode === "zaehlt2" || mode === "zaehlt3") {
    const began = Date.now() - 9_000;
    // A running chain has one request out (sent = done + 1), a chain that is done has none.
    const count = (done: number, total: number | undefined, answers = done, running = true) => ({
      sent: done + (running ? 1 : 0),
      done,
      ...(total !== undefined ? { total } : {}),
      answers,
      answerMs: answers * 800,
    });
    state = {
      running: true,
      stores: [
        {
          id: "kaufland",
          name: "Kaufland",
          step: "done",
          began,
          until: began + 3_000,
          requests: count(2, 2, 2, false),
        },
        { id: "penny", name: "Penny", step: "offers", began, since: began, later: false, requests: count(7, 18) },
        mode !== "zaehlt2"
          ? {
              id: "aldi-sued",
              name: "Aldi Süd",
              step: "offers",
              began,
              since: began,
              later: mode === "zaehlt3",
              requests: count(12, 26),
            }
          : {
              id: "aldi-sued",
              name: "Aldi Süd",
              step: "regular",
              began,
              since: Date.now() - 2_000,
              later: false,
              requests: count(12, undefined),
            },
      ],
      entries: null,
    };
  }
  const listeners = new Set<() => void>();
  const set = (next: FetchState) => {
    state = next;
    listeners.forEach((l) => l());
    render();
  };
  // ?holen=sucht: a store search holds the gate (as one started on a panel that is gone would).
  const gate = new RequestGate();
  if (mode === "sucht") gate.acquire("search");
  return {
    requests: gate,
    mobile: new URLSearchParams(window.location.search).has("mobil"),
    largeSize: (store) => Promise.resolve({ kind: "size" as const, mb: 83, second: false, store, slug: "preview" }),
    state: () => state,
    subscribe: (l) => (listeners.add(l), () => void listeners.delete(l)),
    run: (request) => {
      if (request?.large) {
        const lidl = { id: "lidl", name: "Lidl Musterstadt" };
        set({ running: true, stores: [{ ...lidl, step: "flyer", since: Date.now() }], entries: state.entries });
        window.setTimeout(
          () => set({ running: true, stores: [{ ...lidl, step: "reading", since: Date.now() }], entries: null }),
          4000,
        );
        window.setTimeout(
          () => set({ running: false, stores: [], entries: [{ ...ok("Lidl Musterstadt", 159, 0), dropped: 280 }] }),
          5500,
        );
        return Promise.resolve();
      }
      const stores = [{ id: "aldi", name: "Aldi", step: "offers" as const }];
      set({ running: true, stores, entries: state.entries });
      window.setTimeout(() => set({ running: true, stores: [{ ...stores[0], step: "regular" }], entries: null }), 800);
      window.setTimeout(() => set({ running: false, stores: [], entries: [ok("Aldi", 306, 14)] }), 1600);
      return Promise.resolve();
    },
    cancel: () => set({ ...state, running: false }),
    confirmed: () => confirmed,
    confirm: (on, reference) =>
      void (
        (confirmed = true),
        (auto = on === true),
        (referenceTicked = reference === true),
        (answered = answered || reference !== undefined)
      ),
    referenceAsk: () => !referenceTicked && !answered,
    referenceDeclined: () => answered && !referenceTicked,
    confirmReference: (on) => void ((referenceTicked = on), (answered = true)),
    autoOn: () => confirmed && auto,
    autoStored: () => undefined,
    setAuto: (on) => void (auto = on),
    auto: () => Promise.resolve(),
    chainsInUse: (text): ChainInUse[] => {
      const own: ChainInUse[] = parseStoresNote(text)
        .stores.flatMap((s) => {
          const c = chainOf(s.chain);
          return c ? [{ name: c.name, hosts: [...c.hosts] }] : [];
        })
        .filter((c, i, all) => all.findIndex((x) => x.name === c.name) === i);
      const ref: ChainInUse[] =
        mode === "frage" || mode === "referenz" || mode === "abgelehnt"
          ? [{ name: "Aldi Nord", hosts: ["www.aldi-nord.de"], reference: true }]
          : [];
      return [...own, ...ref];
    },
  };
}
