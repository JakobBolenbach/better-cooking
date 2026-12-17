// @vitest-environment jsdom
// The state of the stores outside the radius: shut when the block closes or the place changes (#672).
import { afterEach, describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { stopGroups } from "../src/nearView";
import { useHiddenStores, type HiddenStores } from "../src/ui/useHiddenStores";

const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const textOf = (use: string) =>
  `# Stores\n\n## Branches\n\n${HEAD}| Penny | Near | | 50.95000, 6.97000 | 1111 | auto |\n| Penny | Far | | 52.50000, 13.40000 | 2222 | ${use} |\n`;
const HOME = { lat: 50.94, lng: 6.96 };

let state: HiddenStores;
const Probe = (p: { home: { lat: number; lng: number }; radius: number; use?: string }) => {
  state = useHiddenStores(stopGroups(textOf(p.use ?? "auto"), p.home, p.radius), p.home, p.radius);
  return null;
};
const root = document.createElement("div");
afterEach(() => render(null, root));
const names = (g: readonly { items: readonly { name: string }[] }[]) => g.flatMap((x) => x.items.map((i) => i.name));

describe("useHiddenStores", () => {
  it("lets a row set to yes in the block go to its place when the block shuts", async () => {
    await act(() => render(h(Probe, { home: HOME, radius: 15 }), root));
    await act(() => state.setOpen(true));
    const far = state.behind[0].items[0];
    await act(() => state.edited(far));
    // The note now reads the row as yes: it stays in the open block ...
    await act(() => render(h(Probe, { home: HOME, radius: 15, use: "yes" }), root));
    expect(names(state.behind)).toEqual(["Far"]);
    // ... and goes to its place when the block shuts: used, so shown, and nothing hidden.
    await act(() => state.setOpen(false));
    expect(names(state.behind)).toEqual([]);
    expect(names(state.shown)).toEqual(["Near", "Far"]);
  });
  it("starts anew when the place or the radius changes", async () => {
    await act(() => render(h(Probe, { home: HOME, radius: 15 }), root));
    await act(() => state.setOpen(true));
    expect(state.open).toBe(true);
    await act(() => render(h(Probe, { home: { lat: 52.5, lng: 13.4 }, radius: 15 }), root));
    expect(state.open).toBe(false);
    expect(names(state.shown)).toEqual(["Far"]);
    expect(names(state.behind)).toEqual(["Near"]);
  });
});
