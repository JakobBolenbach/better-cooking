// A time limit for a promise that cannot be cancelled (Obsidian's requestUrl): the value, or undefined after `ms`; the
// request is left to finish by itself and its late value is ignored. Used for the AI's requests (#589) and the picture
// steps of a saved idea (ADR 0013).

/** The promise's value, or undefined after `ms`. Without a window (only tests in Node) there is no timer. */
export async function within<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  if (typeof window === "undefined") return p;
  let timer: number | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = window.setTimeout(() => resolve(undefined), ms);
  });
  try {
    return await Promise.race([p, late]);
  } finally {
    window.clearTimeout(timer);
  }
}
