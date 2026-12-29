// @vitest-environment jsdom
// The portrait photo of a card that is turned where the screen is in landscape (#731).
import { describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { headerBeside, photoContent, turnDegrees } from "../src/cardSize";
import { Photo } from "../src/ui/cardCode";
import { useGuide } from "./setupHarness";

const g = useGuide();
const q = <T extends Element = HTMLElement>(sel: string) => g.root.querySelector<T>(sel);
const PORTRAIT = { width: 600, height: 900 };

describe("photoContent", () => {
  it("swaps width and height of a turned picture for the place of the header", () => {
    expect(photoContent(PORTRAIT, true)).toEqual({ kind: "photo", width: 900, height: 600 });
    expect(photoContent(PORTRAIT, false)).toEqual({ kind: "photo", width: 600, height: 900 });
  });

  it("expects the shape of a card while the picture is still loading, so that the header does not move twice", () => {
    const screen = { width: 744, height: 320, footer: true };
    expect(headerBeside(screen, photoContent(null, false))).toBe(true);
  });
});

describe("the picture of a card", () => {
  it("keeps the same picture element when a portrait photo is turned", async () => {
    const show = (picture: { width: number; height: number } | null) =>
      act(() => {
        const box = { width: 700, height: 300 };
        render(
          h(Photo, { src: "p.png", alt: "Shop", picture, box, landscape: true, turn: -90, onSize: () => 0 }),
          g.root,
        );
      });
    await show(null);
    const img = q("img")!;
    expect(img.style.visibility).toBe("hidden");
    await show({ width: 600, height: 900 });
    expect(q("img")).toBe(img);
    expect(q(".rz-kk-voll-gedreht.rz-kk-voll-zoom")).not.toBeNull();
    expect(img.style.transform).toBe("translate(-50%, -50%) rotate(-90deg)");
    expect(img.style.visibility).toBe("");
  });
});

describe("turnDegrees", () => {
  it("turns to the left after the usual turn, to the right when the phone is turned the other way", () => {
    expect(turnDegrees(90)).toBe(-90);
    expect(turnDegrees(270)).toBe(90);
  });

  it("turns to the left where the angle is unknown or names no sideways phone", () => {
    for (const angle of [undefined, 0, 180]) expect(turnDegrees(angle)).toBe(-90);
  });
});
