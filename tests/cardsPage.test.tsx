// @vitest-environment jsdom
// The page "Cards" (#238): list, full screen at the till, the dialog with compare and set. Invented card numbers only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { CardsPage } from "../src/ui/cardsPage";
import { useCardsUi, type CardsApi } from "../src/ui/cardsUi";
import { applyCardEdit, type CardEdit } from "../src/cardsNote";
import { useGuide } from "./setupHarness";

const g = useGuide();

const NOTE =
  "# Cards\n\n## Shop\n- Number: 4006381333931\n- Type: EAN-13\n\n## Bad\n- Number: 4006381333932\n- Type: EAN-13\n";

function Page(p: { api: CardsApi }) {
  const ui = useCardsUi();
  return h(CardsPage, { api: p.api, ui, onBack: () => undefined });
}
const api = (text = NOTE): CardsApi & { text: string } => {
  const a = {
    text,
    onEdit: vi.fn((edit: CardEdit) => {
      const r = applyCardEdit(a.text, edit, "en", "Cards");
      a.text = r.text;
      return Promise.resolve(r.result);
    }),
    onPhoto: vi.fn(() => Promise.resolve("x.png")),
    photoUrl: () => null,
    onOpenNote: () => undefined,
  };
  return a;
};
const mount = (a: CardsApi) => act(() => render(h(Page, { api: a }), g.root));
const tap = (el: Element | null) =>
  act(async () => {
    (el as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 0));
  });

describe("page Cards", () => {
  it("lists the cards and the sync warning", async () => {
    await mount(api());
    expect([...g.root.querySelectorAll(".rz-karte-name")].map((e) => e.textContent)).toEqual(["Shop", "Bad"]);
    expect(g.root.textContent).toContain("sync like every note");
  });

  it("shows a card full screen with barcode and number, Esc is the app's, the cross closes", async () => {
    await mount(api());
    await tap(g.root.querySelector('button[aria-label="Show Shop at the till"]'));
    const full = g.root.querySelector(".rz-kartenvoll")!;
    expect(full.querySelector("svg path")).not.toBeNull();
    expect(full.textContent).toContain("4006381333931");
    await tap(full.querySelector(".rz-kartenvoll-zu"));
    expect(g.root.querySelector(".rz-kartenvoll")).toBeNull();
  });

  it("says why a number does not fit and offers the number only", async () => {
    await mount(api());
    await tap(g.root.querySelector('button[aria-label="Show Bad at the till"]'));
    expect(g.root.querySelector(".rz-kartenvoll")!.textContent).toContain("check digit");
    expect(g.root.querySelector(".rz-kartenvoll-code")).toBeNull();
    await tap(g.button("Show number only"));
    expect(g.root.querySelector(".rz-kartenvoll-nummer")!.textContent).toBe("4006381333932");
  });

  it("adds a card, and refuses a name that is taken", async () => {
    const a = api();
    await mount(a);
    await tap(g.button("Add card"));
    const name = g.root.ownerDocument
      .querySelector<HTMLInputElement>("#rz-karte-titel")!
      .closest("[role=dialog]")!
      .querySelector<HTMLInputElement>('input[type="text"]')!;
    await act(() => {
      name.value = "shop";
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(g.button("Save").hasAttribute("disabled")).toBe(true);
    await act(() => {
      name.value = "Fresh";
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await tap(g.button("Save"));
    expect(a.onEdit).toHaveBeenCalledTimes(1);
    expect(a.text).toContain("## Fresh");
  });

  it("tells when the card changed meanwhile and writes nothing", async () => {
    const a = api();
    await mount(a);
    await tap(g.root.querySelector('button[aria-label="Edit Shop"]'));
    a.text = a.text.replace("4006381333931", "4006381333948");
    const before = a.text;
    await tap(g.button("Save"));
    expect(a.text).toBe(before);
    expect(g.root.ownerDocument.body.textContent).toContain("changed in the note meanwhile");
  });
});
