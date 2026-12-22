// The shared set-up of the Lidl service tests: a fake vault that records every call, a fake transport, a fake binary transport and a fake PDF reader.
// The test file that imports it mocks "obsidian" (the mock must be in the test file itself).
import { PriceFetcher, type FetchHost } from "../src/fetchPricesService";
import { PriceCatalogs } from "../src/priceCatalogService";
import type { BinaryTransport, Transport } from "../src/priceFetch";
import type { BinaryResponse, TextItem } from "../src/chains/types";
import { normalWeek } from "./chains/aldiNordFixtures";
import { header, sideTile } from "./chains/lidlFixtures";
import { flyerJson, overview, WEEK1 } from "./chains/lidlFlyerFixtures";
import { ledgerOver } from "../src/largeBudget";
import { todayIso } from "../src/parse";
import { fakeVault } from "./vaultFake";

export const FLYER_SLUG = "aktionsprospekt-30-11-2026-05-12-2026-reg901";
export const NATIONAL_SLUG = "aktionsprospekt-30-11-2026-05-12-2026-nat001";
/** One Lidl store; the normal run reads its flyer like any chain's offers (#676). */
export const STORES =
  "# Stores\n\n## Lidl Musterstadt\n- Chain: lidl\n- Market: DE90001 · Lidl, Beispielstr. 20, 12345 Musterstadt\n- Region: 901\n";
/** The same with an Aldi Nord row: a run reads both chains. */
export const WITH_ALDI = STORES.replace(
  "# Stores\n\n",
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n\n",
);
/** The id of the chain Lidl (the run and the progress are per chain). */
export const LIDL_ID = "lidl";
export const TODAY = new Date(2026, 11, 2, 9, 30);
export const MARK = 0x5a;
/** A page with six fresh-produce tiles (a first fetch needs at least five rows). */
const page = (): TextItem[] => [
  header(),
  ...Array.from({ length: 6 }, (_, i) =>
    sideTile(14 + (i % 3) * 150, 100 + Math.floor(i / 3) * 150, {
      name: [`Beispiel Obst ${"abcdef"[i]}`],
      small: ["Ursprung: Spanien", "Klasse I", "Je 1 kg"],
      price: `${i + 1}.99*`,
      priceDx: 60,
    }),
  ).flat(),
];

export function setup(
  opts: {
    stores?: string;
    shopping?: string;
    host?: Partial<FetchHost>;
    hang?: boolean;
    /** What the binary transport does: the default gives the PDF; a function gives a later answer (a delayed body, a refusal, a lost connection). */
    download?: () => Promise<BinaryResponse>;
    pages?: () => TextItem[][];
    /** The `fileSize` the flyer JSON states (null: none); a function gives it per flyer slug. */
    flyerSize?: number | null | ((slug: string) => number | null);
    notes?: Record<string, string>;
    /** Makes the page requests slow (real milliseconds), so that a chain that is still asking when another one starts shows. */
    slow?: number;
  } = {},
) {
  const v = fakeVault({ "Stores.md": opts.stores ?? STORES, ...opts.notes });
  // every call into the vault or its adapter is recorded with its arguments
  const calls: { name: string; args: unknown[] }[] = [];
  type Fn = (...a: unknown[]) => unknown;
  const wrap =
    (name: string, fn: Fn): Fn =>
    (...args) => {
      calls.push({ name, args });
      return fn(...args);
    };
  const vault = new Proxy(v.vault, {
    get: (t, k) => {
      const member: unknown = Reflect.get(t, k);
      return typeof member === "function" ? wrap(String(k), member as Fn) : member;
    },
  });
  const adapter = new Proxy(
    {},
    {
      get:
        (_, k) =>
        (...args: unknown[]) =>
          void calls.push({ name: `adapter.${String(k)}`, args }),
    },
  );
  const lists = { settle: async () => undefined, storesPath: () => "Stores.md" };
  const catalogs = new PriceCatalogs({
    app: { vault: Object.assign(vault, { adapter }) } as never,
    noteLang: () => "en",
    lists,
  });
  const asked: string[] = [];
  const downloads: string[] = [];
  const reads: ArrayBuffer[] = [];
  const transport: Transport = async (url) => {
    asked.push(url);
    if (opts.slow && url.includes("aldi")) await new Promise((r) => setTimeout(r, opts.slow));
    const path = url.replace("https://endpoints.leaflets.schwarz", "");
    const text = path.startsWith("/v4/overview")
      ? overview(WEEK1)
      : path.startsWith("/v4/flyer")
        ? (() => {
            const slug = path.includes("region_id=901") ? FLYER_SLUG : NATIONAL_SLUG;
            return flyerJson(slug, typeof opts.flyerSize === "function" ? opts.flyerSize(slug) : opts.flyerSize);
          })()
        : url.endsWith("/angebote.html")
          ? normalWeek()
          : "";
    return { status: text ? 200 : 404, text, headers: {}, bytes: text.length };
  };
  const binaryTransport: BinaryTransport = async (url) => {
    downloads.push(url);
    if (opts.hang) return new Promise(() => undefined);
    if (opts.download) return opts.download();
    const data = new ArrayBuffer(64);
    new Uint8Array(data).fill(MARK);
    new Uint8Array(data).set(new TextEncoder().encode("%PDF-1.7"));
    return { status: 200, headers: { "content-type": "application/pdf" }, data, bytes: data.byteLength };
  };
  const pdf = async (data: ArrayBuffer): Promise<TextItem[][]> => {
    reads.push(data);
    return opts.pages ? opts.pages() : [page()];
  };
  const states: { step: string; since?: number }[] = [];
  let now = TODAY;
  // The budget of the day, kept the way the device keeps it (a value that survives the run).
  let tries: unknown;
  // The files whose last transfer was left unfinished, kept the way the device keeps them.
  let held: unknown;
  const fetcher = new PriceFetcher({
    shoppingText: async () => opts.shopping ?? "# List\n",
    enabled: () => true,
    storesText: async () => v.texts.get("Stores.md") ?? "",
    catalogs,
    confirmation: { load: () => true, save: () => undefined },
    now: () => now,
    largeTries: { load: () => tries, save: (v) => void (tries = v) },
    largeHold: { load: () => held, save: (v) => void (held = v) },
    transport,
    binaryTransport,
    pdf,
    ...opts.host,
  });
  fetcher.subscribe(() => {
    for (const s of fetcher.state().stores) if (s.name === "Lidl") states.push({ step: s.step, since: s.since });
  });
  return {
    ...v,
    fetcher,
    asked,
    downloads,
    reads,
    calls,
    states,
    /** Moves the clock of the service (a later day, to read a flyer anew). */
    setNow: (d: Date) => void (now = d),
    tries: () => tries,
    /** The two device values of the budget, to hand to a second `setup` (a restart of Obsidian on the same device). */
    device: () => ({
      largeTries: { load: () => tries, save: (v: unknown) => void (tries = v) },
      largeHold: { load: () => held, save: (v: unknown) => void (held = v) },
    }),
    held: () => held,
    /** A transfer ended without a body today: the next download is the second of the day (the one repeat). */
    repeat: (): boolean => {
      const day = todayIso(now);
      const record = ledgerOver(
        opts.host?.largeTries ?? { load: () => tries, save: (x) => void (tries = x) },
        day,
      ).read();
      return Object.values(record).some((t) => t.transfers === 1 && t.ended === "none");
    },
  };
}

/**
 * A stand-in for `window` timers: the pause per host fires at once; the long timers (30 s, 180 s, 600 s) are kept and fired only by a test, never by the
 * clock. `fire(ms)` fires the live timer of that length.
 */
export function makeTimers() {
  const long: { ms: number; fn: () => void; live: boolean }[] = [];
  return {
    window: {
      setTimeout: (fn: () => void, ms?: number) => {
        if ((ms ?? 0) < 10_000) return setTimeout(fn, 0);
        long.push({ ms: ms ?? 0, fn, live: true });
        return long.length;
      },
      clearTimeout: (id: unknown) => {
        if (typeof id === "number" && long[id - 1]) long[id - 1].live = false;
        else clearTimeout(id as never);
      },
    },
    fire: (ms: number): void => long.find((x) => x.live && x.ms === ms)?.fn(),
    live: (): number[] => long.filter((x) => x.live).map((x) => x.ms),
    reset: (): void => void (long.length = 0),
  };
}
