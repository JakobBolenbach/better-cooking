# 0017: A QR decoder under Apache-2.0

- Status: Accepted
- Date: 2026-12-06
- Decided by: Jakob Bolenbach (owner decision 06.12.2026, issue #417, refs #413); the choices of the Engineer are listed in their own section and stand only until the owner confirms or changes them

## Context

Loyalty cards (ADR 0012, issue #413) are to carry a QR code whose content comes from a picture the user picks: a photo or a screenshot. Showing a code from typed content is already decided (ADR 0012, `qrcode-generator`, MIT). Reading a code out of a picture needs a decoder.

Two ways exist:

- **`BarcodeDetector`**, the browser's own shape detection. Research of 05.12.2026 (issue #413): it exists in the Android WebView and on macOS; elsewhere it cannot be assumed, and nothing was tested on a phone or in Obsidian for this ADR. It cannot be the only way.
- **A small decoder in JavaScript**, such as **jsQR**. Its license is Apache-2.0, which ADR 0010 does not list: it names MIT and ISC (and the SIL OFL for fonts) as compatible third-party licenses, and the notice file lists only those. So the license needs an owner decision before the dependency is added (AGENTS.md: no new runtime dependency without a reason; the reason is here).

### What was checked on 06.12.2026

| Fact             | Value                                                                                                                                                                                                                                                               | Source                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Package, version | `jsqr` 1.4.0, the latest version (`dist-tags.latest`), published 24.04.2021; earlier 1.3.1 (30.04.2020), 1.3.0, 1.2.0, 1.1.1                                                                                                                                        | `registry.npmjs.org/jsqr`                 |
| License field    | `Apache-2.0` (package and GitHub repository `cozmo/jsQR`, detected as Apache License 2.0)                                                                                                                                                                           | npm metadata, GitHub API                  |
| License file     | `LICENSE` is the standard Apache-2.0 text with the appendix still holding the placeholder `Copyright {yyyy} {name of copyright owner}`; **no copyright holder is named** in the license file, the package metadata, the README or the built file                    | tarball `jsqr-1.4.0.tgz`, repository root |
| NOTICE file      | **None**, neither in the repository root (files: `LICENSE`, `README.md`, `package.json`, `dist`, `docs`, `src`, `tests` and build config) nor in the package; so Apache-2.0 section 4(d) adds nothing to pass on                                                    | GitHub API (contents), tarball            |
| Dependencies     | **None** at run time (the `dependencies` field is absent; the package has development dependencies only)                                                                                                                                                            | npm metadata                              |
| Activity         | Not archived. Last release 24.04.2021, last commit 24.08.2021 ("remove unused variable `size`"), no GitHub releases, about 4 000 stars. A stable, finished library rather than a moving one; nobody fixes issues quickly                                            | GitHub API                                |
| Size             | Unpacked package 279 741 bytes; `dist/jsQR.js` (the entry, an unminified webpack UMD file) 256 885 bytes. **Minified with the repository's esbuild: 130 469 bytes, 46 058 bytes gzip** (the "about 46 KB gzip" of the issue holds). `main.js` grows by about 130 KB | tarball, own run of esbuild (`--minify`)  |
| API              | `jsQR(data, width, height)` on RGBA pixels (an `ImageData` buffer), returns the content or `null`; ships its own type declarations (`index.d.ts`); no DOM, no network, no storage                                                                                   | tarball                                   |

The tarball and the minified file were examined in a scratch folder; nothing was added to the repository.

## Decision (owner, 06.12.2026)

**jsQR may be added as a runtime dependency** to decode a QR code from a picture the user picks (a photo or a screenshot) for loyalty cards (#413). The owner accepts Apache-2.0 for this dependency.

### ADR 0010 is amended: Apache-2.0 for this dependency

ADR 0010 says that third-party components keep their own licenses and that "MIT and ISC are compatible with the AGPL". This ADR adds **Apache-2.0, for jsQR**, to the licenses the project accepts in a bundled component. It is not a general permission: another Apache-2.0 component, or any other license, needs its own decision (an ADR, or a line in the pull request when the owner agrees there). ADR 0010 gets a mark in its own style. `LICENSE`, the license sections of README and CONTRIBUTING and the CLA stay as they are; nothing in this ADR touches them.

**Why the combination is allowed.**

- Apache-2.0 code may be combined into a work under the AGPL-3.0: the GNU project lists Apache License 2.0 as compatible with GPLv3 (and the AGPLv3 is built to combine with GPLv3 works under its section 13), **one way**: the combined work as a whole is under the AGPL, the jsQR part stays under Apache-2.0. It is not compatible with GPLv2-only, which does not matter here: ADR 0010 chose "AGPL-3.0 or later".
- Apache-2.0 is permissive: it allows use, change and redistribution, also in a larger work under other terms, if its conditions are met (section 4: a copy of the license for the recipients, retained notices, and a note on changed files). So the commercial license option of ADR 0010 is not touched: Jakob Bolenbach licenses his own code; jsQR remains under the terms its authors gave, for everyone, and the commercial licensee gets it under Apache-2.0 as well.
- The Apache-2.0 patent clause (section 3) grants the users a patent license for jsQR's contribution and ends it for whoever sues over a patent in jsQR. Nothing in the project's situation is hurt by that.
- jsQR is used unmodified (a dependency from npm, bundled by esbuild); section 4(b) (changed files carry notices) therefore does not apply. If it is ever patched or copied into `src/`, the file says so.

**What follows for the notices.** This ADR **authorizes the implementing pull request** to add jsQR's license text to `THIRD_PARTY_NOTICES.md` (a row for jsQR: use, license, notice) and to `licenses/`, and to carry it in the banner of `main.js` like the other components. A NOTICE text does not exist, so there is none to add; the entry says that the license names no copyright holder. **The pull request of this ADR changes none of these files.** The same pull request also bumps what `THIRD_PARTY_NOTICES.md` says about "the notices ... are also at the top of `main.js`" if the list changes.

## Choices by the Engineer (pending the owner's confirmation)

The owner's decision names jsQR and the use. These details go beyond it and need Jakob's yes (or a change):

1. **`BarcodeDetector` first, jsQR otherwise.** Where the browser has `BarcodeDetector` and it reports `qr_code` among its supported formats (`getSupportedFormats()`), it reads the picture. Otherwise, or when it finds nothing, jsQR does. Reason: no extra code is run where the browser can do it, and the browser's detector is better tuned (it tolerates blur and perspective more often). Both give the same kind of result (a text); the result is shown to the user to check before it is saved.
2. **jsQR is loaded only when the user picks a picture, if the build allows it.** Obsidian's pdf.js (`loadPdfJs`, `src/pdfText.ts`) is not a model for this: it is loaded by Obsidian, not part of our bundle. The build writes one `main.js` (`format: "cjs"`, no code splitting, `esbuild.config.mjs`); a dynamic `import("jsqr")` therefore **cannot** become a separate file that is fetched later. What it can do is keep the module's code **unevaluated** until the first use (checked on 06.12.2026 with the repository's esbuild on a test entry with `format: "cjs"`: the library's code sits inside a `__commonJS` wrapper and runs on the first call of the `import()`, not at load), so the start-up pays for the bytes in `main.js` (about 130 KB, parsed but not run) and not for running them. The implementing pull request checks this in the built file and says it; if the wrapper does not hold, it states the cost honestly. A second file next to `main.js` is not an option (the plugin is one file, plus `styles.css`).
3. **A live camera scan only later, after tests on real phones.** `getUserMedia` in Obsidian on an iPhone and on an Android phone has not been tried; the permission prompt, the fallback and the permission text are open. It is a separate addendum to this ADR and a separate pull request. This ADR allows the decoder; it does not allow the camera.
4. **Typing the content stays possible** and stays the way that always works (ADR 0012): a picture that holds no readable code, or a device where nothing decodes it, ends with "type the content", never with a dead end.
5. **The picture is read in memory and not stored by this feature.** The bytes of the picture the user picks are decoded on the device, never sent anywhere, and only the decoded text is kept in the cards note (ADR 0012: card numbers are never in `data.json`, logs, tests or commits of the repository). Whether the picture itself is also kept as the card's photo is the card's own choice (ADR 0012, "can carry a photo"), not made by the decoder.
6. **The decoded text is untrusted.** A QR code can hold anything (a link, a script, a very long text). It is cut to a length limit, cleaned like imported text and shown as text; it is never opened, fetched or followed as an address by the plugin.
7. **The license text goes into the banner of `main.js`** like the three existing notices: Apache-2.0 section 4(a) asks for a copy of the license to every recipient, and a release is `main.js`, `manifest.json` and `styles.css`. The text is about 11 KB. If the owner prefers a shorter banner, the license file in the repository and a link are the alternative; then the entry says so.

## Consequences

- **Dependency.** `jsqr` 1.4.0 joins `dependencies` in `package.json`, pinned exactly like `preact` and `minisearch`. No transitive dependency. `main.js` grows by about 130 KB minified (about 46 KB gzip); the bundle budget on mobile is the reason for choice 2.
- **Maintenance.** The library has not changed since 2021. If a defect or a security problem turns up, there is probably no upstream fix; the options are to patch it in the repository (then Apache-2.0 section 4(b) applies) or to replace the decoder. The output is data, never code (choice 6), which keeps the exposure small.
- **License landscape.** The project now bundles MIT, ISC, SIL OFL 1.1 and, for jsQR only, Apache-2.0 components.
- **Network.** None: decoding runs on the device. The README list "Network use, accounts and privacy" does not change for the decoder.
- **Documents.** The implementing pull request adds a row for the new module to the table in `docs/architecture.md`, the license row to `THIRD_PARTY_NOTICES.md` and `licenses/`, an entry to the CHANGELOG, and tests (a QR code generated in the test with `qrcode-generator`, self-written content, decoded by jsQR; the `BarcodeDetector` path with a stub).
- **Not decided here.** The camera scan (choice 3), the layout and finding of the cards (#413), whether the picture is kept.

## Alternatives

- **`BarcodeDetector` only:** missing on iOS and in several desktop builds; the feature would not work for many users.
- **Typing only (no decoder):** works everywhere but is what the owner wants to improve: a code is typed from a photo of the card, error-prone for long contents.
- **ZXing in JavaScript (`@zxing/library`, `@zxing/browser`) or a WebAssembly decoder (`zxing-wasm`):** larger (hundreds of KB, WebAssembly needs a second file or a base64 blob), and Apache-2.0 as well, so the license question would be the same with more weight. jsQR reads only QR codes, which is all that is needed.
- **Writing an own decoder:** a QR decoder (locator, perspective, Reed-Solomon) is a large piece of code to get right and to test; no reason when a library with no dependencies and 46 KB gzip exists.
- **A decoder under MIT:** none of comparable size and use was checked; the owner chose jsQR.
