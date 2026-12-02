// The <script> blocks of an HTML page, found with one linear scan (issue #238). Pages are untrusted and up to megabytes: a regular
// expression such as `<script\b[^>]*attr` followed by a lazy body match backtracks quadratically on a page made of `<script ` repeats, so
// nothing here runs a pattern over more than one opening tag. Used by `jsonLdBlocks` (src/schemaorg.ts) and `scriptJson` (src/socialText.ts).
// Tests: tests/scriptBlocks.test.ts.

/** Attributes longer than this are not looked at (a real script tag has a few short ones). */
const MAX_ATTRS = 400;

export interface ScriptBlock {
  /** The text of the opening tag after `<script`, cut at `MAX_ATTRS`. */
  attrs: string;
  /** The text between the opening tag and `</script>`. */
  body: string;
}

/** Every closed script block in page order. Bodies of scripts are skipped over, so a `<script` inside one is not a block of its own. */
export function* scriptBlocks(html: string): Generator<ScriptBlock> {
  const open = /<script\b/gi;
  const close = /<\/script\s*>/gi;
  let gt = -1;
  for (let m = open.exec(html); m; m = open.exec(html)) {
    const from = m.index + m[0].length;
    if (gt < from) gt = html.indexOf(">", from);
    if (gt < 0) return;
    close.lastIndex = gt + 1;
    const end = close.exec(html);
    if (!end) return;
    yield { attrs: html.slice(from, Math.min(gt, from + MAX_ATTRS)), body: html.slice(gt + 1, end.index) };
    open.lastIndex = end.index + end[0].length;
  }
}
