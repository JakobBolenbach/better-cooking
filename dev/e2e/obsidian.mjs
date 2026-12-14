// Helpers for `pnpm e2e`: the pinned official Obsidian build (downloaded once into a cache outside the repo),
// the throwaway vault and user-data dir, and starting/stopping Obsidian. Dev tool only, never part of the plugin.
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

export const OBSIDIAN_VERSION = "1.15.1";
// Official release assets of github.com/obsidianmd/obsidian-releases (tag v1.15.1), by CPU architecture.
export const OBSIDIAN_ASSETS = {
  x64: {
    name: `obsidian-${OBSIDIAN_VERSION}.tar.gz`,
    sha256: "09074f0635ecf366307d808d0fec06c01a87a0bcc66da6d34126ceece0eb8519",
  },
  arm64: {
    name: `obsidian-${OBSIDIAN_VERSION}-arm64.tar.gz`,
    sha256: "acc219e57e2630c4936e7655126572b62167ea02c2e66f8c25c948ad072b4e70",
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The folder with the `obsidian` binary. BC_E2E_OBSIDIAN_DIR uses an existing one; otherwise the pinned build is downloaded once. */
export async function ensureObsidian(log = console.log) {
  if (process.env.BC_E2E_OBSIDIAN_DIR) return path.resolve(process.env.BC_E2E_OBSIDIAN_DIR);
  if (process.platform !== "linux")
    throw new Error("pnpm e2e downloads the Linux build; on other systems set BC_E2E_OBSIDIAN_DIR");
  const asset = OBSIDIAN_ASSETS[process.arch];
  if (!asset) throw new Error(`no pinned Obsidian build for ${process.arch}`);
  const cache = path.resolve(process.env.BC_E2E_CACHE ?? path.join(os.homedir(), ".cache", "better-cooking-e2e"));
  const dir = path.join(cache, `obsidian-${OBSIDIAN_VERSION}`);
  if (fs.existsSync(path.join(dir, "obsidian"))) return dir;

  fs.mkdirSync(cache, { recursive: true });
  const url = `https://github.com/obsidianmd/obsidian-releases/releases/download/v${OBSIDIAN_VERSION}/${asset.name}`;
  const tarball = path.join(cache, `${asset.name}.part`);
  log(`downloading ${url} (once, into ${cache})`);
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`download failed: HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tarball));
  const sum = crypto.createHash("sha256").update(fs.readFileSync(tarball)).digest("hex");
  if (sum !== asset.sha256) {
    fs.rmSync(tarball);
    throw new Error(`checksum mismatch for ${asset.name}: expected ${asset.sha256}, got ${sum}`);
  }
  const tmp = path.join(cache, `.extract-${process.pid}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp);
  const tar = spawnSync("tar", ["-xzf", tarball, "-C", tmp, "--strip-components=1"], { stdio: "inherit" });
  if (tar.status !== 0) throw new Error("tar failed");
  fs.renameSync(tmp, dir);
  fs.rmSync(tarball);
  return dir;
}

/**
 * Refuses everything but <repo>/dev/e2e/.run: that folder is deleted and recreated. Also refuses when a parent
 * folder of it holds `.obsidian` (a real vault indicator), so a checkout inside a vault is never wiped or used.
 */
export function assertThrowaway(runDir, repo) {
  const p = path.resolve(runDir);
  const expected = path.join(path.resolve(repo), "dev", "e2e", ".run");
  if (p !== expected) throw new Error(`refusing: ${p} is not ${expected}`);
  for (let dir = path.dirname(p); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, ".obsidian")))
      throw new Error(`refusing: ${p} lies inside ${dir}, which looks like an Obsidian vault`);
    if (dir === path.dirname(dir)) break;
  }
}

/** The fixture notes name days as "## +N" (days from today); the plugin reads "## 2026-12-01 · Tuesday", so a plan always lies in the current week. */
export function datedPlan(text, lang, today = new Date()) {
  return text.replace(/^## \+(\d+)\s*$/gm, (_, n) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + Number(n));
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return `## ${iso} · ${d.toLocaleDateString(lang === "de" ? "de-DE" : "en-US", { weekday: "long" })}`;
  });
}

/**
 * The example prices note has day placeholders: {{mon}} and {{sun}} (this week), {{today}}, {{fetched}} and {{-1}} (days from today), so its
 * offers always lie in the current week. The same rule as `datedNote` in dev/previewStores.ts (the preview is TypeScript, this is not).
 */
export function datedNote(text, today = new Date()) {
  const iso = (n) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const dow = (today.getDay() + 6) % 7;
  return text
    .replace(/\{\{mon\}\}/g, iso(-dow))
    .replace(/\{\{sun\}\}/g, iso(6 - dow))
    .replace(/\{\{today\}\}/g, iso(0))
    .replace(/\{\{fetched\}\}/g, `${iso(0)}T08:00`)
    .replace(/\{\{(-?\d+)\}\}/g, (_, n) => iso(Number(n)));
}

/**
 * Spoons, a cup, herbs and 750 g of powdered sugar (two pack sizes cover it cheaper together) for the shopping plan of the e2e run:
 * the same lines and rows as `?einheiten=1` of the preview (dev/previewUnits.ts, which is TypeScript).
 */
const UNITS_LIST = {
  de: "\n## Einheiten\n\n- [ ] 750 g Puderzucker\n- [ ] 2 EL Butter\n- [ ] 1 Tasse Milch\n- [ ] 2 Zweige Thymian\n- [ ] 1 Prise Salz\n- [ ] 150 g Limetten\n",
  en: "\n## Units\n\n- [ ] 750 g powdered sugar\n- [ ] 2 tbsp butter\n- [ ] 1 cup milk\n- [ ] 2 sprigs thyme\n- [ ] 1 pinch salt\n- [ ] 150 g limes\n",
};
const UNITS_ROWS = [
  ["Powdered sugar", "Puderzucker", "0.99", "250 g", "r-sugar-s", "/p/sugar-s"],
  ["Powdered sugar", "Puderzucker", "1.49", "500 g", "r-sugar-l", "/p/sugar-l"],
  ["Fresh thyme", "Frischer Thymian", "1.29", "1 pot", "r-thyme", "/p/thyme"],
  ["Sea salt", "Meersalz", "0.69", "500 g", "r-salt", "/p/salt"],
  ["Limes", "Limetten", "1.29", "5 Stück", "r-limes", "/p/limes"],
];

/** The prices note with the rows of UNITS_ROWS after its last regular row. */
function withUnitsRows(note, de) {
  const rows = UNITS_ROWS.map(
    ([en, d, price, amount, id, page]) =>
      `| ${de ? d : en} | | ${price} | ${amount} | | | {{-1}} | regular | ${id} | ${page} |`,
  );
  const lines = note.split("\n");
  const last = lines.map((l) => /\| (regular|earlier) \|/.test(l)).lastIndexOf(true);
  lines.splice(last + 1, 0, ...rows);
  return lines.join("\n").replace(/^regular: (\d+)$/m, (_m, n) => `regular: ${Number(n) + rows.length}`);
}

/** Builds <runDir>/vault and <runDir>/userdata from the self-written fixtures and the build in `repo`. `priceComparison: false` leaves the experimental price comparison off, as in a new install (ADR 0020); the runs of the plan, the stores and the fetch need it on, the default. */
export function setupVault(repo, runDir, lang = "en", { priceComparison = true } = {}) {
  assertThrowaway(runDir, repo);
  const vault = path.join(runDir, "vault");
  const ud = path.join(runDir, "userdata");
  fs.rmSync(vault, { recursive: true, force: true });
  fs.rmSync(ud, { recursive: true, force: true });
  const plugin = path.join(vault, ".obsidian", "plugins", "better-cooking");
  fs.mkdirSync(path.join(vault, "Recipes"), { recursive: true });
  fs.mkdirSync(plugin, { recursive: true });
  fs.mkdirSync(path.join(ud, "obsidian"), { recursive: true });

  // English: the English recipes and notes; German: the German ones (the plugin finds the notes by the UI language).
  const fx = path.join(repo, "tests", "fixtures");
  const de = lang === "de";
  const recipes = de ? fx : path.join(fx, "en");
  for (const f of fs.readdirSync(recipes).filter((n) => n.endsWith(".md")))
    fs.copyFileSync(path.join(recipes, f), path.join(vault, "Recipes", f));
  if (fs.existsSync(path.join(fx, "Bilder")))
    fs.cpSync(path.join(fx, "Bilder"), path.join(vault, "Recipes", "Bilder"), { recursive: true });
  const lists = de ? ["Einkaufsliste.md", "Wochenplan.md"] : ["Shopping list.md", "Meal plan.md"];
  // dev/e2e/fixtures/lists/<name> replaces the shared note of the preview when the e2e run needs other contents
  // (the German plan there names recipes that exist only as inline examples in the preview).
  const own = path.join(repo, "dev", "e2e", "fixtures", "lists");
  for (const f of lists) {
    const src = fs.existsSync(path.join(own, f)) ? path.join(own, f) : path.join(fx, "lists", f);
    const text = datedPlan(fs.readFileSync(src, "utf8"), lang);
    fs.writeFileSync(
      path.join(vault, f),
      f.startsWith("Einkauf") || f.startsWith("Shopping") ? text + UNITS_LIST[lang] : text,
    );
  }
  // The Stores note is the same file the preview shows (tests/fixtures/lists); its items match the shopping list.
  const stores = de ? "Läden.md" : "Stores.md";
  fs.copyFileSync(path.join(fx, "lists", stores), path.join(vault, stores));
  // A hand-written fetched-prices note of the chain Aldi Nord in the folder next to the Stores note: the plan reads it (ADR 0012).
  const folder = de ? "Preise" : "Prices";
  fs.mkdirSync(path.join(vault, folder), { recursive: true });
  const prices = fs.readFileSync(path.join(fx, "lists", `${folder}-Aldi.md`), "utf8");
  fs.writeFileSync(path.join(vault, folder, "Aldi Nord.md"), datedNote(withUnitsRows(prices, de)));
  // Recipes only the e2e run needs (a recipe with titled ingredient groups in German).
  const extra = path.join(repo, "dev", "e2e", "fixtures", `recipes-${lang}`);
  if (fs.existsSync(extra))
    for (const f of fs.readdirSync(extra)) fs.copyFileSync(path.join(extra, f), path.join(vault, "Recipes", f));

  for (const f of ["main.js", "styles.css"]) fs.copyFileSync(path.join(repo, f), path.join(plugin, f));
  const beta = path.join(repo, "manifest-beta.json"); // BRAT users get the beta manifest
  fs.copyFileSync(fs.existsSync(beta) ? beta : path.join(repo, "manifest.json"), path.join(plugin, "manifest.json"));
  fs.writeFileSync(path.join(vault, ".obsidian", "community-plugins.json"), '["better-cooking"]');
  // Skip the first-start guide and the "what's new" sheet; everything else stays default.
  // Two open imports (one failed) so the start page shows its "Imports" section; processor "claude" means the plugin only
  // waits for a note, it starts no request.
  const job = (id, input, extra = {}) => ({
    id,
    input,
    kind: "webseite",
    since: Date.now() - 20_000,
    processor: "claude",
    ...extra,
  });
  const jobs = [
    job("e2ejob0001", "https://example.org/rezepte/gemuese-eintopf.html"),
    job("e2ejob0002", "https://example.org/rezepte/kuerbissuppe.html", {
      since: Date.now() - 3_600_000,
      errorKey: "noRecipeArrived",
    }),
  ];
  fs.writeFileSync(
    path.join(plugin, "data.json"),
    // The cost per km of 0 (marker set, so the migration keeps it): the example list's stores have no distance worth weighing, and the shots of the
    // variants and the pack mix (ADR 0016) need the plan chosen by price, as before the default of 0.30 EUR (#626).
    JSON.stringify({
      setupSeen: 1,
      showWhatsNew: false,
      shopExperimental: priceComparison,
      shopKmCost: 0,
      shopKmCostBack: true,
      jobs,
    }),
  );
  fs.writeFileSync(path.join(vault, ".obsidian", "app.json"), "{}");
  // Register the vault as the open one, so Obsidian starts without the vault picker.
  const reg = { vaults: { e2etestvault0001: { path: vault, ts: Date.now(), open: true } }, updateDisabled: true };
  fs.writeFileSync(path.join(ud, "obsidian", "obsidian.json"), JSON.stringify(reg));
  return { vault, userdata: ud };
}

async function cdpUp(port) {
  try {
    return (await fetch(`http://127.0.0.1:${port}/json/version`)).ok;
  } catch {
    return false;
  }
}

/** Starts Obsidian with its own user-data dir and a CDP port. Returns { pid, stop }. Stops only this PID. */
export async function startObsidian({ appDir, userdata, port, logFile, headless = true, keep = false }) {
  if (await cdpUp(port)) throw new Error(`port ${port} is already in use (another Obsidian?); set BC_E2E_PORT`);
  const args = [
    "--no-sandbox",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${path.join(userdata, "obsidian")}`,
    "--disable-gpu",
  ];
  if (headless) args.push("--ozone-platform=headless");
  const log = fs.openSync(logFile, "w");
  // XDG_CONFIG_HOME keeps Obsidian's user data in the run folder even if --user-data-dir were ignored;
  // it never touches ~/.config/obsidian or a Windows installation.
  const child = spawn(path.join(appDir, "obsidian"), args, {
    stdio: ["ignore", log, log],
    env: { ...process.env, XDG_CONFIG_HOME: userdata },
    // keep: own process group and not tied to this process, so it survives our exit and a Ctrl+C in the terminal.
    detached: keep,
  });
  if (keep) child.unref();
  let exited = false;
  child.on("exit", () => (exited = true));
  const stop = () => {
    if (!exited) child.kill("SIGTERM");
  };
  for (let i = 0; i < 120; i++) {
    if (await cdpUp(port)) return { pid: child.pid, stop };
    if (exited) throw new Error(`Obsidian exited at start, see ${logFile}`);
    await sleep(500);
  }
  stop();
  throw new Error(`Obsidian did not open the debugging port ${port}, see ${logFile}`);
}
