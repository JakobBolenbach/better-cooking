// Preact runs effects after a frame, with a 35 ms fallback timer (preact/hooks, since 10.29). A test file that unmounts
// outside act() can leave that timer pending; if the jsdom environment is torn down first, the timer calls the removed
// cancelAnimationFrame and Vitest reports an unhandled error. Wait for pending timers before a jsdom file ends.
import { afterAll } from "vitest";

afterAll(async () => {
  if (typeof window !== "undefined") await new Promise((r) => setTimeout(r, 50));
});
