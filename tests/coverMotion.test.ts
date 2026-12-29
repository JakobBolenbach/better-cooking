// @vitest-environment jsdom
// A later change of the covered state moves the view and the foot of the layer, it does not jump (#730).
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { installDomPolyfill } from "../dev/domPolyfill";
import { glide } from "../src/coverMotion";

beforeAll(() => {
  installDomPolyfill();
});
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

/** A view with the footer of cooking mode: its box stays at the edge and its padding moves the button.
 *  `change` takes the view's margin away and moves the button down. */
function scene() {
  const view = document.body.appendChild(document.createElement("div"));
  const box = view.appendChild(document.createElement("div"));
  box.className = "rz-koch-fuss";
  const foot = box.appendChild(document.createElement("button"));
  let bottom = 752;
  view.style.marginTop = "99px";
  foot.getBoundingClientRect = () => ({ bottom }) as DOMRect;
  const animate = vi.fn(() => ({ cancel: vi.fn() }) as unknown as Animation);
  view.animate = animate;
  const footAnimate = vi.fn(() => ({ cancel: vi.fn() }) as unknown as Animation);
  foot.animate = footAnimate;
  const change = () => {
    view.style.marginTop = "0px";
    bottom = 810;
  };
  return { view, change, animate, footAnimate };
}

describe("glide", () => {
  it("animates the view from its old margin and the footer from its old place", () => {
    const { view, change, animate, footAnimate } = scene();
    glide(view, change);
    expect(view.style.marginTop).toBe("0px");
    expect(animate).toHaveBeenCalledWith([{ marginTop: "99px" }, { marginTop: "0px" }], expect.anything());
    expect(footAnimate).toHaveBeenCalledWith(
      [{ transform: "translateY(-58px)" }, { transform: "none" }],
      expect.anything(),
    );
  });

  it("only changes where the user wants less motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { view, change, animate, footAnimate } = scene();
    glide(view, change);
    expect(view.style.marginTop).toBe("0px");
    expect(animate).not.toHaveBeenCalled();
    expect(footAnimate).not.toHaveBeenCalled();
  });

  it("only changes where the browser cannot animate", () => {
    const { view, change } = scene();
    view.animate = undefined as unknown as typeof view.animate;
    glide(view, change);
    expect(view.style.marginTop).toBe("0px");
  });
});
