// A `get` for chain tests: answers from a table of paths, records the calls.
import { FetchFailure, type FetchResponse, type Get, type GetOptions } from "../../src/chains/types";

const ok = (text: string, status = 200): FetchResponse => ({ status, text, headers: {}, bytes: text.length });

/** A path that is not in the table answers 404; a FetchFailure value is thrown; a function answers by call number. */
export function fakeGet(
  table: Record<string, string | FetchFailure | FetchResponse>,
  origin = "https://www.aldi-nord.de",
) {
  const calls: { url: string; options?: GetOptions }[] = [];
  const get: Get = async (url, options) => {
    calls.push({ url, options });
    const hit = table[url.replace(origin, "")];
    if (hit instanceof FetchFailure) throw hit;
    if (hit === undefined) return ok("", 404);
    return typeof hit === "string" ? ok(hit) : hit;
  };
  return { get, calls };
}
