// The reader of the reference commit, written to dev/e2e/.run by lidlParse.mjs and bundled under this name.
declare module "pdfTextBase" {
  import type { PdfReader } from "../../src/chains/types";
  export const readPdfText: PdfReader;
}
