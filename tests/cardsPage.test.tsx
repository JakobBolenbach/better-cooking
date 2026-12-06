// @vitest-environment jsdom
// The page "Cards" (#238): list, full screen at the till, the dialog with compare and set. Invented card numbers only.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { h, render } from "preact";
import { CardsPage } from "../src/ui/cardsPage";
import { useCardsUi, type CardsApi } from "../src/ui/cardsUi";
import { mergeAfterConflict } from "../src/ui/cardForm";
import { applyCardEdit, type CardEdit } from "../src/cardsNote";
import type { QrRead } from "../src/qrRead";
import { useGuide } from "./setupHarness";

const g = useGuide();

const NOTE =
  "# Cards\n\n## Shop\n- Number: 4006381333931\n- Type: EAN-13\nMy own line.\n\n## Bad\n- Number: 4006381333932\n- Type: EAN-13\n";

function Page(p: { api: CardsApi }) {
  const ui = useCardsUi();
  return h(CardsPage, { api: p.api, ui, onBack: () => undefined });
}
const api = (text = NOTE) => {
  const a = {
    text,
    onEdit: vi.fn((edit: CardEdit) => {
      const r = applyCardEdit(a.text, edit, "en", "Cards");
      a.text = r.text;
      if (r.result === "ok") render(h(Page, { api: a }), g.root);
      return Promise.resolve(r.result);
    }),
    onPhoto: vi.fn((_card: string, _file: File) => Promise.resolve("x.png")),
    onPhotoDrop: vi.fn((_target: string) => undefined),
    photoUrl: () => null,
    onOpenNote: () => undefined,
  };
  return a satisfies CardsApi;
};
const mount = (a: CardsApi) => {
  g.root.classList.add("rz-app");
  return act(() => render(h(Page, { api: a }), g.root));
};
const tap = (el: Element | null) =>
  act(async () => {
    (el as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 0));
  });
const type = (input: HTMLInputElement, value: string) =>
  act(() => {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const dialog = () => g.root.querySelector<HTMLElement>('[role="dialog"]')!;
const field = (i: number) => dialog().querySelectorAll<HTMLInputElement>('input[type="text"]')[i];
const photoInput = () => dialog().querySelector<HTMLInputElement>('input[type="file"][accept^="image/png"]')!;
const qrInput = () => dialog().querySelector<HTMLInputElement>('input[type="file"][accept="image/*"]')!;
const show = (name: string) => g.root.querySelector(`button[aria-label="Show ${name} at the till"]`);
const edit = (name: string) => g.root.querySelector(`button[aria-label="Edit ${name}"]`);

describe("page Cards", () => {
  it("lists the cards and the sync warning", async () => {
    await mount(api());
    expect([...g.root.querySelectorAll(".rz-kk-name")].map((e) => e.textContent)).toEqual(["Shop", "Bad"]);
    expect(g.root.textContent).toContain("sync like every note");
  });

  it("shows a card full screen with barcode and number, the cross closes", async () => {
    await mount(api());
    await tap(show("Shop"));
    const full = g.root.querySelector(".rz-kk-voll")!;
    expect(full.querySelector("svg path")).not.toBeNull();
    expect(full.textContent).toContain("4006381333931");
    await tap(full.querySelector(".rz-kk-voll-zu"));
    expect(g.root.querySelector(".rz-kk-voll")).toBeNull();
  });

  it("shows a number that does not fit large at once, with the reason, no extra tap", async () => {
    await mount(api());
    await tap(show("Bad"));
    const full = g.root.querySelector(".rz-kk-voll")!;
    expect(full.querySelector(".rz-kk-voll-code")).toBeNull();
    expect(full.querySelector(".rz-kk-voll-nummer")!.textContent).toBe("4006381333932");
    expect(full.textContent).toContain("check digit");
  });

  it("keeps the focus in the full screen and gives it back to the tapped card", async () => {
    await mount(api());
    const trigger = show("Shop") as HTMLElement;
    trigger.focus();
    await tap(trigger);
    const full = g.root.querySelector<HTMLElement>(".rz-kk-voll")!;
    const close = full.querySelector<HTMLElement>(".rz-kk-voll-zu")!;
    expect(document.activeElement).toBe(close);
    // The close button is the only one: Tab and Shift+Tab stay on it.
    await act(() => {
      close.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    });
    expect(document.activeElement).toBe(close);
    await act(() => trigger.focus());
    expect(full.contains(document.activeElement)).toBe(true);
    await tap(close);
    expect(document.activeElement).toBe(trigger);
  });

  it("lets the focus go into an Obsidian dialog opened over the view", async () => {
    await mount(api());
    await tap(show("Shop"));
    const modal = document.body.appendChild(document.createElement("button"));
    await act(() => modal.focus());
    expect(document.activeElement).toBe(modal);
    modal.remove();
  });

  it("adds a card, and refuses a name that is taken", async () => {
    const a = api();
    await mount(a);
    await tap(g.button("Add card"));
    await type(field(0), "shop");
    expect(g.button("Save").hasAttribute("disabled")).toBe(true);
    await type(field(0), "Fresh");
    await tap(g.button("Save"));
    expect(a.onEdit).toHaveBeenCalledTimes(1);
    expect(a.text).toContain("## Fresh");
  });

  it("after a conflict keeps what was typed, takes the note's value for what was not touched, and saving works again", async () => {
    const a = api();
    await mount(a);
    await tap(edit("Bad"));
    a.text = a.text.replace("4006381333932", "4006381333948");
    await type(field(0), "Bad2");
    await tap(g.button("Save"));
    expect(a.text).toContain("## Bad\n");
    expect(dialog().textContent).toContain("changed in the note meanwhile");
    expect(field(0).value).toBe("Bad2");
    expect(field(1).value).toBe("4006381333948");
    await tap(g.button("Save"));
    expect(a.text).toContain("## Bad2\n- Number: 4006381333948");
    expect(g.root.querySelector('[role="dialog"]')).toBeNull();
  });

  it("keeps a number typed before a conflict", async () => {
    const a = api();
    await mount(a);
    await tap(edit("Bad"));
    a.text = a.text.replace("4006381333932", "4006381333948");
    await type(field(1), "73513537");
    await tap(g.button("Save"));
    expect(field(1).value).toBe("73513537");
    await tap(g.button("Save"));
    expect(a.text).toContain("- Number: 73513537");
  });

  it("names the lines of the user's own before a card is deleted, and deletes the section", async () => {
    const a = api();
    await mount(a);
    await tap(edit("Shop"));
    await tap(g.button("Delete card"));
    expect(dialog().textContent).toContain("1 other line of yours");
    await tap(g.button("Yes, delete"));
    expect(a.text).not.toContain("My own line.");
    expect(a.text).toContain("## Bad");
  });

  it("saves a picked photo once, and gives it back when the dialog is closed without saving", async () => {
    const a = api();
    await mount(a);
    await tap(edit("Bad"));
    const file = new File(["x"], "p.png", { type: "image/png" });
    const input = photoInput();
    await act(() => {
      Object.defineProperty(input, "files", { value: [file], configurable: true });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    // Saving fails once (the card changed meanwhile), then works: the photo is saved only once.
    a.text = a.text.replace("4006381333932", "4006381333948");
    await tap(g.button("Save"));
    await tap(g.button("Save"));
    expect(a.onPhoto).toHaveBeenCalledTimes(1);
    expect(a.onPhotoDrop).not.toHaveBeenCalled();
    expect(a.text).toContain("![[x.png]]");

    await tap(edit("Shop"));
    const other = photoInput();
    await act(() => {
      Object.defineProperty(other, "files", { value: [file], configurable: true });
      other.dispatchEvent(new Event("change", { bubbles: true }));
    });
    a.onPhoto.mockResolvedValueOnce("y.png");
    a.text = a.text.replace("4006381333931", "4006381333948");
    await tap(g.button("Save"));
    await tap(g.button("Cancel"));
    expect(a.onPhotoDrop).toHaveBeenCalledWith("y.png");
  });

  it("keeps the photo while a save runs, and removes it only if the save fails after the dialog was closed", async () => {
    const a = api();
    let finish: (r: "ok" | "conflict") => void = () => undefined;
    a.onEdit.mockImplementationOnce(() => new Promise((r) => (finish = r)));
    await mount(a);
    await tap(edit("Bad"));
    const input = photoInput();
    const file = new File(["x"], "p.png", { type: "image/png" });
    await act(() => {
      Object.defineProperty(input, "files", { value: [file], configurable: true });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await tap(g.button("Save")); // the save is running (not answered yet)
    await act(() => render(h("div", {}), g.root)); // the dialog goes away meanwhile
    expect(a.onPhotoDrop).not.toHaveBeenCalled();
    await act(async () => {
      finish("conflict");
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(a.onPhotoDrop).toHaveBeenCalledWith("x.png");
  });

  it("does not remove the photo when the save that was running goes through", async () => {
    const a = api();
    let finish: (r: "ok" | "conflict") => void = () => undefined;
    a.onEdit.mockImplementationOnce(() => new Promise((r) => (finish = r)));
    await mount(a);
    await tap(edit("Bad"));
    const input = photoInput();
    await act(() => {
      Object.defineProperty(input, "files", {
        value: [new File(["x"], "p.png", { type: "image/png" })],
        configurable: true,
      });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await tap(g.button("Save"));
    await act(() => render(h("div", {}), g.root));
    await act(async () => {
      finish("ok");
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(a.onPhotoDrop).not.toHaveBeenCalled();
  });
});

describe("reading a QR code from a picture (#413)", () => {
  const pick = (file: File) =>
    act(async () => {
      const input = qrInput();
      Object.defineProperty(input, "files", { value: [file], configurable: true });
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
    });
  const file = new File(["x"], "screenshot.png", { type: "image/png" });
  const withReader = (result: QrRead) => Object.assign(api(), { readQr: vi.fn((_f: Blob) => Promise.resolve(result)) });

  it("puts the text of the code into the number, sets the type QR code, and saves it with the card", async () => {
    const a = withReader({ ok: true, text: "LP-0000-1111-2222" });
    await mount(a);
    await tap(g.button("Add card"));
    await type(field(0), "Invented");
    await pick(file);
    expect(a.readQr).toHaveBeenCalledWith(file);
    expect(field(1).value).toBe("LP-0000-1111-2222");
    expect(dialog().querySelector("select")!.value).toBe("qr");
    expect(dialog().textContent).toContain("Check the text before you save");
    await tap(g.button("Save"));
    expect(a.text).toContain("- Number: LP-0000-1111-2222\n- Type: QR");
  });

  it("says so when the picture holds no code, and leaves the card as it is", async () => {
    const a = withReader({ ok: false, reason: "none" });
    await mount(a);
    await tap(g.button("Add card"));
    await type(field(1), "typed");
    await pick(file);
    expect(dialog().querySelector('[role="alert"]')!.textContent).toContain("No QR code was found");
    expect(field(1).value).toBe("typed");
    expect(g.button("Save").hasAttribute("disabled")).toBe(true); // no name yet, not blocked by the reading
  });

  it("says so when the picture cannot be read", async () => {
    await mount(withReader({ ok: false, reason: "failed" }));
    await tap(g.button("Add card"));
    await pick(file);
    expect(dialog().querySelector('[role="alert"]')!.textContent).toContain("could not be read");
  });

  it("says so when the code is not UTF-8 text, in its own words", async () => {
    await mount(withReader({ ok: false, reason: "encoding" }));
    await tap(g.button("Add card"));
    await pick(file);
    expect(dialog().querySelector('[role="alert"]')!.textContent).toContain("not stored as UTF-8");
  });

  it.each(["encoding", "unchecked"] as const)(
    "does not tell to type the content when the code is refused as %s (typed text is UTF-8 and would not give the same bytes)",
    async (reason) => {
      await mount(withReader({ ok: false, reason }));
      await tap(g.button("Add card"));
      await pick(file);
      const text = dialog().querySelector('[role="alert"]')!.textContent;
      expect(text).not.toMatch(/type the content|you can type/i);
      expect(text).toContain("photo");
    },
  );

  it("warns and blocks the save when a long QR content meets a type that keeps less, nothing is cut silently", async () => {
    const long = "L".repeat(100);
    const a = api("# Cards\n\n## Qr\n- Number: " + long + "\n- Type: QR\n");
    await mount(a);
    await tap(edit("Qr"));
    const select = dialog().querySelector("select")!;
    await act(() => {
      select.value = "code128";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(dialog().textContent).toContain("keeps at most 64 characters");
    expect(g.button("Save").hasAttribute("disabled")).toBe(true);
    await act(() => {
      select.value = "qr";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(dialog().textContent).not.toContain("keeps at most");
    expect(g.button("Save").hasAttribute("disabled")).toBe(false);
  });

  it("shows a QR card full screen as a code on white, and a text too long for a code with the reason", async () => {
    await mount(
      api(
        "# Cards\n\n## Qr\n- Number: LP-0000-1111-2222\n- Type: QR\n\n## Long\n- Number: " +
          "ä".repeat(2000) +
          "\n- Type: QR\n",
      ),
    );
    await tap(show("Qr"));
    const svg = g.root.querySelector(".rz-kk-voll-qr")!;
    expect(svg.querySelector("path")!.getAttribute("d")).toMatch(/^M/);
    expect(g.root.querySelector(".rz-kk-voll-nummer")).toBeNull();
    await tap(g.root.querySelector(".rz-kk-voll-zu"));
    await tap(show("Long"));
    expect(g.root.querySelector(".rz-kk-voll-qr")).toBeNull();
    expect(g.root.textContent).toContain("too long for a QR code");
  });
});

describe("mergeAfterConflict", () => {
  const was = { name: "A", number: "1", type: "ean13" as const, photo: "" };
  it("keeps typed fields and takes the note's value for the others", () => {
    const now = { name: "A", number: "2", type: "ean8" as const, photo: "p.png" };
    expect(mergeAfterConflict({ ...was, name: "B" }, was, now)).toEqual({
      name: "B",
      number: "2",
      type: "ean8",
      photo: "p.png",
    });
  });
});
