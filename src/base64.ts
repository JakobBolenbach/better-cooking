// Base64 of bytes, in chunks so that a large picture does not overflow the argument limit of `fromCharCode`. Shared by the tile store (a `data:` address
// for Obsidian's startup snapshot) and the pictures of an AI request (src/aiVision.ts). Pure, tested in tests/aiVision.test.ts.

export function toBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}
