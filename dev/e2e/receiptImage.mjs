// The picture route of the receipts page in the real Obsidian (ADR 0014, route 2), without any AI and without a request: the strips are made by the real
// decoders (a tall PNG drawn in the page, and a PDF drawn by Obsidian's own pdf.js), and the page offers the AI route for a picture with the text before the
// click (in this vault no AI is set up, so it says so and has no button). Nothing is sent; the pictures and the PDF are invented here.
import { receiptPdf } from "./receiptPdf.mjs";

const VIEW = '.workspace-leaf-content[data-type="rezepte-view"]';

/** What the real decoders make of a 1000 x 7900 px PNG, a 1000 x 9000 px PNG, a JPEG and a text PDF. */
async function stripResults(page, pdf) {
  return page.evaluate(async (pdfText) => {
    const vision = app.plugins.plugins["better-cooking"].receipts.host.vision;
    const png = async (w, h) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const x = c.getContext("2d");
      x.fillStyle = "#fff";
      x.fillRect(0, 0, w, h);
      x.fillStyle = "#000";
      x.font = "28px monospace";
      for (let y = 40; y < h; y += 40) x.fillText(`INVENTED ITEM ${y}          ${(y / 100).toFixed(2)} B`, 20, y);
      const blob = await new Promise((r) => c.toBlob(r, "image/png"));
      return blob.arrayBuffer();
    };
    const sizes = (r) =>
      r.ok
        ? {
            ok: true,
            count: r.strips.length,
            jpeg: r.strips.every((s) => s.data[0] === 0xff && s.data[1] === 0xd8),
            bytes: r.strips.map((s) => s.data.length),
          }
        : r;
    const out = {};
    out.tall = sizes(await vision.strips({ kind: "image", data: await png(1000, 7900) }));
    out.tooTall = sizes(await vision.strips({ kind: "image", data: await png(1000, 9000) }));
    out.wide = sizes(await vision.strips({ kind: "image", data: await png(2000, 1500) }));
    out.notImage = sizes(await vision.strips({ kind: "image", data: new TextEncoder().encode("hello").buffer }));
    out.pdf = sizes(await vision.strips({ kind: "pdf", data: new TextEncoder().encode(pdfText).buffer }));
    return out;
  }, pdf);
}

export async function checkReceiptImage({ page, shot }) {
  const r = await stripResults(page, receiptPdf());
  console.log(`receipt picture strips: ${JSON.stringify(r)}`);
  if (!r.tall.ok || r.tall.count !== 8 || !r.tall.jpeg)
    throw new Error(`a 1000 x 7900 px picture must make 8 JPEG strips, got ${JSON.stringify(r.tall)}`);
  if (r.tooTall.ok || r.tooTall.reason !== "tooTall")
    throw new Error(`a 1000 x 9000 px picture must be refused as too tall, got ${JSON.stringify(r.tooTall)}`);
  if (!r.wide.ok || r.wide.count !== 1)
    throw new Error(
      `a 2000 x 1500 px picture is scaled to 1000 x 750 px and makes 1 strip, got ${JSON.stringify(r.wide)}`,
    );
  if (r.notImage.ok || r.notImage.reason !== "decode")
    throw new Error("bytes that are no picture must fail with decode");
  if (!r.pdf.ok || r.pdf.count !== 2 || !r.pdf.jpeg || r.pdf.bytes[0] < 3000)
    throw new Error(
      `the PDF page must be drawn as two JPEG strips (300 x 842 pt at twice its size) with content, got ${JSON.stringify(r.pdf)}`,
    );

  // The page: a picture from the device is offered to the AI and nothing is read or sent; no AI is set up here, so the page says so.
  await page.evaluate(async () => app.plugins.plugins["better-cooking"].open({ page: "receipts" }));
  await page.waitForSelector(`${VIEW} .rz-bon-wahl`, { state: "visible", timeout: 15000 });
  const png = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 400;
    c.height = 600;
    const x = c.getContext("2d");
    x.fillStyle = "#fff";
    x.fillRect(0, 0, 400, 600);
    const blob = await new Promise((res) => c.toBlob(res, "image/png"));
    return [...new Uint8Array(await blob.arrayBuffer())];
  });
  const chooser = page.waitForEvent("filechooser", { timeout: 10000 });
  await page.locator(`${VIEW} .rz-bon-wahl .rz-knopf`).nth(1).click();
  (await chooser).setFiles({ name: "invented.png", mimeType: "image/png", buffer: Buffer.from(png) });
  await page.waitForSelector(`${VIEW} [role="status"]`, { timeout: 10000 });
  const text = await page.locator(`${VIEW} .rz-bon-seite`).innerText();
  if (!/own AI|eigene KI/i.test(text)) throw new Error("the page must say that a picture needs the user's own AI");
  if (await page.locator(`${VIEW} .rz-bon-ki`).count())
    throw new Error("no AI is set up: there must be no button to read with the AI");
  await shot?.(page, "receipts-picture-no-ai");
  await page.evaluate(() => app.workspace.getLeavesOfType("rezepte-view").forEach((l) => l.detach()));
}
