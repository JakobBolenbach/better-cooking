// The guarded fetch of Photon and Overpass (#325): exactly two hosts, https, public addresses, one at a time with the shared pause per host.
import { describe, expect, it } from "vitest";
import { createHostPace } from "../src/hostPace";
import { GEO_HOSTS, GEO_MAX_REQUESTS, createGeoGet } from "../src/geoGet";
import { instantClock, recorder } from "./radiusFixtures";

const run = (url: string, pace = createHostPace()) => {
  const r = recorder({ "https://photon.komoot.io/*": "{}", "https://overpass-api.de/*": "{}", "*": "x" });
  const get = createGeoGet(r.transport, pace, instantClock());
  return { r, get, pace, call: () => get.get(url) };
};

describe("createGeoGet", () => {
  it("allows exactly Photon and Overpass", () => {
    expect([...GEO_HOSTS]).toEqual(["photon.komoot.io", "overpass-api.de"]);
  });
  it("sends a request to either host", async () => {
    const a = run("https://photon.komoot.io/api/?q=x");
    expect((await a.call()).status).toBe(200);
    const b = run("https://overpass-api.de/api/interpreter?data=x");
    expect((await b.call()).status).toBe(200);
  });
  it("refuses every other host, http, a port, credentials and private addresses without sending", async () => {
    for (const url of [
      "https://nominatim.openstreetmap.org/search?q=x",
      "https://photon.komoot.io.evil.example/api/",
      "http://photon.komoot.io/api/",
      "https://photon.komoot.io:8443/api/",
      "https://user:pw@photon.komoot.io/api/",
      "https://127.0.0.1/api/",
      "https://localhost/api/",
      "not an address",
    ]) {
      const t = run(url);
      await expect(t.call()).rejects.toMatchObject({ kind: "refused" });
      expect(t.r.calls).toEqual([]);
    }
  });
  it("answers a refusal as blocked and never asks that host again in the run", async () => {
    const r = recorder({ "https://overpass-api.de/*": { status: 429, text: "", headers: {}, bytes: 0 } });
    const get = createGeoGet(r.transport, createHostPace(), instantClock());
    await expect(get.get("https://overpass-api.de/api/interpreter?data=a")).rejects.toMatchObject({ kind: "blocked" });
    await expect(get.get("https://overpass-api.de/api/interpreter?data=b")).rejects.toMatchObject({ kind: "blocked" });
    expect(r.calls).toHaveLength(1);
  });
  it("stops after its small request limit", async () => {
    const r = recorder({ "https://photon.komoot.io/*": "{}" });
    const get = createGeoGet(r.transport, createHostPace(), instantClock());
    for (let i = 0; i < GEO_MAX_REQUESTS; i++) await get.get(`https://photon.komoot.io/api/?q=${i}`);
    await expect(get.get("https://photon.komoot.io/api/?q=more")).rejects.toMatchObject({ kind: "limit" });
  });
  it("shares the pause per host with another guarded fetch through the gate's pace", async () => {
    const pace = createHostPace();
    const clock = instantClock();
    const r = recorder({ "https://photon.komoot.io/*": "{}" });
    const a = createGeoGet(r.transport, pace, clock);
    const b = createGeoGet(r.transport, pace, clock);
    await a.get("https://photon.komoot.io/api/?q=1");
    const before = clock.now();
    await b.get("https://photon.komoot.io/api/?q=2");
    expect(clock.now() - before).toBeGreaterThanOrEqual(1000);
  });
});
