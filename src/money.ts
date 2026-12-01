// Money of the shopping plan (EUR): one rounding to cents and one tolerance for comparing amounts. Pure, no imports.

/** EUR rounded to cents. */
export const cents = (x: number): number => Math.round(x * 100) / 100;

/** Tolerance for comparing money; one value for every comparison of the plan. */
export const EPS = 1e-9;
