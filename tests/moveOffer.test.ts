import { describe, expect, it } from "vitest";
import { offerOf } from "../src/moveOffer";

describe("offerOf: when the plugin tells about the move command", () => {
  const f = { layout: "old" as const, treeHasNotes: false, offered: false, hasMoves: true };
  it("once per device when there is something to move, in the old layout", () => {
    expect(offerOf(f)).toBe("offer");
    expect(offerOf({ ...f, offered: true })).toBeNull();
    expect(offerOf({ ...f, hasMoves: false })).toBeNull();
  });
  it("every session when the old layout is used and the tree holds notes too", () => {
    expect(offerOf({ ...f, treeHasNotes: true, offered: true })).toBe("twoPlaces");
  });
  it("never in the tree", () => {
    expect(offerOf({ ...f, layout: "tree", treeHasNotes: true })).toBeNull();
  });
});
