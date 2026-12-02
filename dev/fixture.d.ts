// Type of dev/fixture.json, which `node dev/fixture.mjs` generates and git ignores. The preview imports it under the
// module name "bc-fixture" (esbuild.config.mjs maps the name to the file), so the types exist without the generated file.
declare module "bc-fixture" {
  interface FixtureNote {
    path: string;
    text: string;
    mtime: number;
  }
  const fixture: {
    recipes: FixtureNote[];
    recipesEn: FixtureNote[];
    images: string[];
    svg: Record<string, string>;
    imagesUrl: string;
    shopping: string;
    shoppingEn: string;
    plan: string;
    planEn: string;
    stores: string;
    storesEn: string;
    /** A hand-written fetched-prices note of "Aldi" with {{mon}}, {{sun}}, {{fetched}}, {{today}} and {{-1}} for days (see dev/previewStores.ts). */
    pricesAldi: string;
    pricesAldiEn: string;
  };
  export default fixture;
}
