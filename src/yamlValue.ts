// A quoted value for YAML frontmatter (a leaf module: the note builder and the import state edit both need it).

/** Quoted value for YAML (JSON strings are valid YAML). */
export const yaml = (s: string) => JSON.stringify(s.replace(/[\r\n]+/g, " "));
