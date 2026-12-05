// Preact runs effects after a frame: afterNextFrame in preact/hooks/src/index.js starts a requestAnimationFrame and a
// fallback timer (RAF_TIMEOUT: 100 ms in 10.24.3, 35 ms in 10.29.8). A render outside act() shortly before a jsdom file
// ends leaves both pending; if the environment is torn down first, the callback calls the removed cancelAnimationFrame
// and Vitest reports an unhandled error. Before a jsdom file ends, wait longer than RAF_TIMEOUT (check it again when
// preact is updated). Waiting for a frame instead does not work: files with fake timers leave jsdom's frame clock
// stalled. The real setTimeout is kept at import, so a file that leaves fake timers on cannot stall this hook.
import { afterAll } from "vitest";

const RAF_TIMEOUT_MS = 35;
const later = setTimeout;

afterAll(async () => {
  if (typeof window !== "undefined") await new Promise((done) => later(done, RAF_TIMEOUT_MS + 15));
});
