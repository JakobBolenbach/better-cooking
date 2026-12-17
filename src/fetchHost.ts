// What the price fetch needs from the plugin (split out of src/fetchPricesService.ts, no logic): the texts of the notes, the device's local stores, the transports and the
// switches. Types only.

import type { PdfReader } from "./chains/types";
import type { LocalStore } from "./localStore";
import type { PriceCatalogs } from "./priceCatalogService";
import type { BinaryTransport, Transport } from "./priceFetch";
import type { RegionConfirmations } from "./regionConfirmed";
import type { RequestGate } from "./requestGate";
import type { ShopSettings } from "./shopPrices";

/** What the service needs from the plugin. */
export interface FetchHost {
  shoppingText: () => Promise<string>;
  storesText: () => Promise<string>;
  catalogs: Pick<PriceCatalogs, "readTexts" | "readOld" | "update">;
  /** Where "the first-run notice was confirmed" is kept: this device and vault, not synchronised. */
  confirmation: LocalStore;
  /** The switch "fetch automatically when I open the plan" of this device (a stored `true` is on), and the day of the last automatic try per chain id. Unset: no automatic fetch. */
  autoSwitch?: LocalStore;
  /** Where "the box for reference prices was ticked" is kept: this device and vault, not synchronised (ADR 0012 D9). Unset: never asked, no reference request. */
  referenceConfirmation?: LocalStore;
  /** Where the version of the confirmed notice is kept (src/fetchDevice.ts, NOTICE_VERSION). Unset: the confirmation alone counts. */
  hostsConfirmation?: LocalStore;
  autoTries?: LocalStore;
  /** The budget of the day for a big download per file (src/largeBudget.ts), kept on this device only. */
  largeTries?: LocalStore;
  /** The big files whose last transfer was left unfinished (src/largeBudget.ts `holdOver`): the automatic fetch does not try them again, a tap does. Kept on this device only. */
  largeHold?: LocalStore;
  /** Where "the first-run notice with the paragraph about the big Lidl flyer was confirmed" is kept (a stored `true`): not synchronised. Unset: counts as confirmed. */
  largeConfirmation?: LocalStore;
  now?: () => Date;
  /** Markets whose region a search read from the chain's list in this session: no second download before the first fetch. */
  confirmedRegions?: RegionConfirmations;
  /** The transport of the requests; the real one (`requestUrl`) when absent. */
  transport?: Transport;
  /** The transport of the one big binary download (Lidl's flyer); `requestUrl` when absent. */
  binaryTransport?: BinaryTransport;
  /** Reads the text of a PDF (Lidl's flyer); Obsidian's pdf.js (src/pdfText.ts) when absent. */
  pdf?: PdfReader;
  /** The price comparison is on (ADR 0020, `priceComparisonOn`): while it is not, nothing is fetched and nothing is asked, whoever calls. */
  enabled: () => boolean;
  /** Shared with the store search: only one of the two sends requests at a time. */
  gate?: RequestGate;
  /** The setting "Fetch reference prices" (ADR 0012 D9): also read Aldi Nord's regular prices for the items no chain of the plan prices, without an Aldi Nord store. Unset: off. */
  reference?: () => boolean;
  /** The plan's settings (maximum of stores, cost, app prices): the set of items without a price is the one the plan page shows. Unset: the defaults. */
  shopSettings?: () => ShopSettings;
  /** The record of the last store searches kept on this device (src/searchState.ts): the items asked for as reference are those the plan page lacks with the same candidates. Unset: none. */
  searchRecord?: () => unknown;
  /** Follows the writes of that record (src/localStore.ts `watched`), so a bar drawn earlier is worked out again when a search changes the answers. Unset: no following. */
  searchWatch?: { version(): number; subscribe(fn: () => void): () => void };
  /** The device is a phone or tablet (Platform.isMobile): the first-run notice adds a word about memory for the Lidl flyer. */
  mobile?: boolean;
  /** A move of the notes is unfinished (ADR 0015, the Stores note and the prices folder are split): no fetch starts. `say` tells the user once, on their own tap. */
  moveOpen?: () => boolean;
  say?: () => void;
}
