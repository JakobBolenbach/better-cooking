// The box of "Fetch prices" with a paused chain (#717), on the page "Stores & prices": the prices note of Aldi Nord gets an attempt of today that
// found a changed page, the box is shot, and the note is put back. Nothing is fetched: the page starts no fetch, and nothing is tapped.
/** The local day, as the plugin reads it. */
function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export async function shootPausedBox({ page, shot, view }) {
  const note = await page.evaluate(async () => {
    const f = app.vault.getMarkdownFiles().find((x) => /^(Prices|Preise)\/Aldi Nord\.md$/.test(x.path));
    return f ? { path: f.path, text: await app.vault.cachedRead(f) } : undefined;
  });
  if (!note) throw new Error("the prices note of Aldi Nord is missing in the vault");
  const write = (text) =>
    page.evaluate(
      async ([path, body]) => app.vault.process(app.vault.getAbstractFileByPath(path), () => body),
      [note.path, text],
    );
  await write(
    note.text.replace(/^attempt: .*$/m, `attempt: ${todayIso()}`).replace(/^result: .*$/m, "result: changed"),
  );
  try {
    const line = page.locator(`${view} .rz-holen`).getByText(/Aldi Nord: (the page looked|Die Seite sah)/);
    await line.waitFor({ timeout: 8000 });
    await line.evaluate((el) => el.closest(".rz-holen").scrollIntoView({ block: "center" }));
    await page.waitForTimeout(300);
    await shot("stores-box-paused");
  } finally {
    await write(note.text);
  }
}
