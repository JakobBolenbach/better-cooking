// `pnpm e2e:lidl-read`: reads one local copy of the Lidl flyer PDF in the real Obsidian with the plugin's reader (and, to compare, with the reader of a
// reference commit, BASE_REF, default origin/main), prints the time per step and the peak memory of Obsidian's renderer, and diffs the offers found (they
// must be identical). The PDF is a file you downloaded yourself for the measurement (LIDL_PDF, never in the repository); nothing is requested here.
// Local dev tool, not part of CI. Env: LIDL_PDF (required), LIDL_URL (optional, the flyer's address: also times the download through requestUrl), BC_E2E_PORT (default 9305), BASE_REF, RUNS (default 3), SKIP_BASE=1.
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright-core";
import { ensureObsidian, setupVault, startObsidian } from "./obsidian.mjs";
import { ready, waitForPlugin } from "./shoot.mjs";

const repo = path.resolve(import.meta.dirname, "..", "..");
const runDir = path.join(import.meta.dirname, ".run");
const port = Number(process.env.BC_E2E_PORT ?? 9305);
const runs = Number(process.env.RUNS ?? 3);
const pdfPath = process.env.LIDL_PDF;
if (!pdfPath) {
  console.error("Set LIDL_PDF to a local copy of the flyer PDF.");
  process.exit(2);
}
const ref = process.env.BASE_REF ?? "origin/main";
const appDir = await ensureObsidian();
const { userdata } = setupVault(repo, runDir, "en");
const base = spawnSync("git", ["show", `${ref}:src/pdfText.ts`], { cwd: repo, encoding: "utf8" });
if (base.status !== 0) throw new Error(`no src/pdfText.ts at ${ref}`);
fs.writeFileSync(
  path.join(runDir, "pdfTextBase.ts"),
  base.stdout.replace('"./chains/types"', '"../../../src/chains/types"'),
);
const shim = path.join(runDir, "obsidianShim.js");
// Obsidian does not hand its API to a page script; its pdf.js is the one the receipts reader loads once (window.pdfjsLib).
fs.writeFileSync(shim, `export const loadPdfJs = async () => window.pdfjsLib;\n`);
const bundle = path.join(runDir, "lidlParse.bundle.js");
await build({
  entryPoints: [path.join(import.meta.dirname, "lidlParse.entry.ts")],
  bundle: true,
  format: "iife",
  target: "es2020",
  alias: { obsidian: shim, pdfTextBase: path.join(runDir, "pdfTextBase.ts") },
  outfile: bundle,
  logLevel: "error",
});
// The file goes to the page over a local server (127.0.0.1 only), so that the bytes do not pass through the debugging channel.
const server = http.createServer((_req, res) => {
  res.writeHead(200, { "content-type": "application/pdf", "access-control-allow-origin": "*" });
  fs.createReadStream(pdfPath).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/f.pdf`;

const obsidian = await startObsidian({
  appDir,
  userdata,
  port,
  logFile: path.join(runDir, "obsidian-lidl-read.log"),
  headless: true,
});
process.on("SIGINT", () => (obsidian.stop(), server.close(), process.exit(130)));
const rss = () => {
  let sum = 0;
  for (const line of spawnSync("ps", ["-eo", "rss=,args="], { encoding: "utf8" }).stdout.split("\n"))
    if (line.includes(userdata) && /--type=renderer/.test(line)) sum += Number(line.trim().split(/\s+/)[0]) / 1024;
  return sum;
};
let failed = 0;
try {
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const page = browser
    .contexts()
    .flatMap((c) => c.pages())
    .find((p) => p.url().startsWith("app://obsidian.md"));
  if (!page) throw new Error("no Obsidian window");
  await ready(page, "en");
  await waitForPlugin(page, "start");
  await page.evaluate(async () => {
    // load Obsidian's own pdf.js: reading one invented one-page PDF through the plugin's receipts reader
    const pdf =
      "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n";
    const data = new TextEncoder().encode(pdf).buffer;
    await app.plugins.plugins["better-cooking"].receipts
      .readPdf("x.pdf", data.byteLength, async () => data)
      .catch(() => undefined);
    if (!window.pdfjsLib) throw new Error("window.pdfjsLib is not set");
  });
  await page.addScriptTag({ path: bundle });
  if (process.env.CONC) await page.evaluate((c) => (window.__BC_CONC = c), Number(process.env.CONC));
  // Research only (LIDL_URL set): the download through Obsidian's own requestUrl, timed apart from the reading.
  if (process.env.LIDL_URL) {
    for (let i = 0; i < runs; i++) {
      const d = await page.evaluate(async (u) => {
        const t0 = performance.now();
        const r = await requestUrl({ url: u, method: "GET", throw: false });
        const ms = performance.now() - t0;
        return { ms, bytes: r.arrayBuffer.byteLength, status: r.status };
      }, process.env.LIDL_URL);
      console.log(`requestUrl download ${i + 1}: ${Math.round(d.ms)} ms, ${d.bytes} bytes, HTTP ${d.status}`);
    }
  }
  if (process.env.STEPS) {
    const r = await page.evaluate(
      async ({ url, extra }) => window.bcLidlSteps(await (await fetch(url)).arrayBuffer(), extra),
      { url, extra: JSON.parse(process.env.EXTRA ?? "{}") },
    );
    console.log(
      `steps: open ${r.openMs} ms, getPage ${r.getPageMs} ms, getTextContent ${r.textMs} ms; per page ms: ${r.per.join(" ")}`,
    );
  }
  const result = {};
  for (const which of process.env.SKIP_BASE === "1" ? ["next"] : ["base", "next"]) {
    const times = [];
    let peak = 0;
    let last;
    const timer = setInterval(() => (peak = Math.max(peak, rss())), 100);
    for (let i = 0; i < runs; i++) {
      // a fresh copy of the bytes per run, as a download gives them
      last = await page.evaluate(
        async ({ url, which }) => {
          const data = await (await fetch(url)).arrayBuffer();
          const r = await window.bcLidl[which](data);
          return { ...r, rows: r.rows.products, dropped: r.rows.dropped };
        },
        { url, which },
      );
      times.push(Math.round(last.readMs));
      console.log(
        `${which} run ${i + 1}: read ${Math.round(last.readMs)} ms, pair ${Math.round(last.pairMs)} ms, ${last.pages} pages, ${last.items} items, ${last.rows.length} offers`,
      );
    }
    clearInterval(timer);
    result[which] = last;
    console.log(`${which}: read ms ${times.join(" / ")}, renderer peak ${Math.round(peak)} MB`);
  }
  if (result.base) {
    const same =
      JSON.stringify(result.base.rows) === JSON.stringify(result.next.rows) &&
      JSON.stringify(result.base.dropped) === JSON.stringify(result.next.dropped);
    console.log(
      same
        ? `EQUAL: ${result.next.rows.length} offers identical (items, prices, dates, dropped counts)`
        : "DIFFERENT offers",
    );
    if (!same) failed = 1;
  }
  await browser.close();
} finally {
  obsidian.stop();
  server.close();
}
process.exit(failed);
