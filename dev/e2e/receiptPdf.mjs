// The PDF route of the receipts page in the real Obsidian (its own pdf.js, not a fake): an invented REWE bon is built as a PDF with a text layer,
// read through the service, saved with the box "Keep the original" on, and the stored file must be the whole PDF (pdf.js transfers the buffer it is
// given, which once left the kept original empty). Nothing real: the text is made up here.
const LINES = [
  "REWE Markt GmbH",
  "Beispielweg 1",
  "EUR",
  "MILCH 1,5%                    1,19 B",
  "BROT HELL                     1,99 B",
  "SUMME            EUR          3,18",
  "Geg. BAR         EUR          3,18",
  "Datum:   05.12.2026",
  "Uhrzeit: 09:10:11 Uhr",
];

/** A one-page PDF 1.4 with every line as its own text object in Helvetica; the offsets of the cross reference table are exact. */
export function receiptPdf(lines = LINES) {
  const text = lines.map((l, i) => `BT /F1 10 Tf 40 ${800 - i * 14} Td (${l.replace(/[()\\]/g, "")}) Tj ET`).join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const at = objects.map((o, i) => {
    const offset = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return offset;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += at.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return out;
}

export async function readReceiptPdf({ page }) {
  const pdf = receiptPdf();
  const result = await page.evaluate(async (source) => {
    const service = app.plugins.plugins["better-cooking"].receipts;
    const bytes = new TextEncoder().encode(source);
    const data = bytes.buffer;
    const read = await service.readPdf("invented.pdf", bytes.byteLength, async () => data);
    if (!read.ok) return { error: read.message };
    const saved = await service.save(read.draft, read.draft.receipt, true);
    if (!saved.ok) return { error: saved.message };
    // The original this run kept: the file its own note links, never one an earlier run (another device size, theme) left in the shared vault.
    const note = app.vault.getFileByPath(saved.path);
    const link = /^original:\s*"?\[\[([^\]|]+)/m.exec(note ? await app.vault.read(note) : "")?.[1] ?? "";
    const file = link ? app.vault.getFileByPath(link) : null;
    const stored = file ? (await app.vault.readBinary(file)).byteLength : -1;
    // The bytes must be ours, not only the length: compare the head of the file.
    const head = file ? new TextDecoder().decode((await app.vault.readBinary(file)).slice(0, 8)) : "";
    // The test vault has no system trash (headless Linux): Obsidian would show "Failed to move 2 items to the system trash" over the page. The vault's own `.trash` takes them.
    app.vault.setConfig("trashOption", "local");
    if (file) await app.fileManager.trashFile(file);
    if (note) await app.fileManager.trashFile(note);
    return { stored, path: link, head };
  }, pdf);
  if (result.error) throw new Error(`receipt PDF route failed: ${result.error}`);
  if (result.head !== pdf.slice(0, 8))
    throw new Error(`kept original starts with "${result.head}", not with the invented PDF (${result.path})`);
  if (result.stored !== pdf.length)
    throw new Error(`kept original has ${result.stored} bytes, expected ${pdf.length} (${result.path})`);
  console.log(`receipt original kept: ${result.path} (${result.stored} bytes)`);
}
