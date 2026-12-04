// Wall-clock model of one "Fetch prices" run before and after the chains run side by side (issue #387, #388). Plain node, no plugin code, no network:
//   node dev/simulateFetchRun.mjs [latencyMs]
// It is a simulation with ASSUMED request counts, not a measurement. The counts are the ones of a full run, taken from the end-to-end run of 03.12.2026
// (ADR 0012, addendum Aldi Süd: 26 flyer files and 7 pages of the main site) and from the README ("Network use": Penny about 18, Kaufland 2 requests,
// the reference step one sitemap and one page per item, here 6 items). Change COUNTS to model another run. Time is virtual (no waiting).
//   before: one request at a time for the whole plugin, 1 s after the end of the last response of a host, the chains in the order of the Stores note;
//   after:  the chains side by side, one request at a time per host, 0.5 s per host, the reference step after all chains;
//   after, Aldi Süd's two hosts side by side: what the follow-up of #388 could save (not built).
const LATENCY = Number(process.argv[2] ?? 300);
const COUNTS = {
  "Aldi Süd": [
    ["prospekt.aldi-sued.de", 26],
    ["www.aldi-sued.de", 7],
  ], // steps in order: offers (flyer host), then regular prices (main site)
  Penny: [["www.penny.de", 18]],
  Kaufland: [["filiale.kaufland.de", 2]],
};
const REFERENCE = [["www.aldi-nord.de", 7]];
const ORDER_AFTER = ["Kaufland", "Penny", "Aldi Süd"];

const steps = (list) => list.flatMap(([host, n]) => Array.from({ length: n }, () => host));

/** Runs the chains `lists` (arrays of hosts, in order) from `t0`; serial: one request at a time overall. Returns when the last one ended. */
function simulate(lists, { gap, serial, t0 = 0, lastEnd = new Map() }) {
  let clock = t0;
  const ready = lists.map(() => t0);
  const next = lists.map(() => 0);
  for (;;) {
    // The chain whose next request could start first (the first in the list among equals).
    let best = -1;
    let bestStart = Infinity;
    lists.forEach((list, i) => {
      if (next[i] >= list.length) return;
      const host = list[next[i]];
      const s = Math.max(ready[i], (lastEnd.get(host) ?? -Infinity) + gap, serial ? clock : -Infinity);
      if (s < bestStart) [best, bestStart] = [i, s];
    });
    if (best < 0) break;
    const host = lists[best][next[best]++];
    const end = bestStart + LATENCY;
    lastEnd.set(host, end);
    ready[best] = end;
    clock = Math.max(clock, end);
  }
  return { end: Math.max(t0, ...ready), lastEnd };
}

const chains = (names) => names.map((n) => steps(COUNTS[n]));
const total = (names) => names.reduce((a, n) => a + steps(COUNTS[n]).length, 0) + steps(REFERENCE).length;

const before = simulate([Object.keys(COUNTS).flatMap((n) => steps(COUNTS[n]))], { gap: 1000, serial: true });
const beforeAll = simulate([steps(REFERENCE)], { gap: 1000, serial: true, t0: before.end, lastEnd: before.lastEnd });
const after = simulate(chains(ORDER_AFTER), { gap: 500, serial: false });
const afterAll = simulate([steps(REFERENCE)], { gap: 500, serial: false, t0: after.end, lastEnd: after.lastEnd });
// The two hosts of Aldi Süd side by side: the flyer and the main site as two chains (the main site would not wait for the offers).
const split = ORDER_AFTER.flatMap((n) => (n === "Aldi Süd" ? COUNTS[n].map((s) => steps([s])) : [steps(COUNTS[n])]));
const sp = simulate(split, { gap: 500, serial: false });
const spAll = simulate([steps(REFERENCE)], { gap: 500, serial: false, t0: sp.end, lastEnd: sp.lastEnd });

const s = (ms) => `${(ms / 1000).toFixed(1)} s`;
console.log(
  `Latency ${LATENCY} ms per request, ${total(Object.keys(COUNTS))} requests in all (assumed counts, see the top of this file).`,
);
console.log(`before (one at a time, 1 s):               ${s(beforeAll.end)}`);
console.log(
  `after (side by side, 0.5 s):               ${s(afterAll.end)}   (chains ${s(after.end)}, then the reference step)`,
);
console.log(`after, Aldi Süd's two hosts side by side:  ${s(spAll.end)}   (not built, see #388)`);
