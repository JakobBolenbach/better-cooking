# 0013: Pictures for recipes saved from AI ideas

- Status: Accepted, amended by 0022
- Date: 2026-12-01
- Decided by: Jakob Bolenbach (owner decision 01.12.2026, issue #267); the choices of the Engineer and the Developer are listed in their own section and were confirmed by the owner on 06.12.2026 ("Ja passt" to the list of open decisions, i.e. as recommended)

## Context

A recipe saved from "What can I cook?" ("Save as recipe", #249) has no picture. Images from an AI answer are dropped on purpose (the prompt in `src/suggestAi.ts`, `recipeFromAnswer` in `src/ai.ts`, `images: []`), because an answer is untrusted data and a link in it must never be fetched. The recipe then shows the grey cutlery icon and feels lifeless next to imported recipes. The owner wants a matching picture to come automatically.

## Decision (owner, 01.12.2026)

When the user saves an idea as a recipe, the cover is made in this order, the first that works:

1. **A picture from the user's own AI**, if its provider has an images endpoint. The request goes to the **same base address with the same key** as the text requests (`{address}/images/generations`), **only on the click** on "Save as recipe", and is **started together with the recipe text request**, so it adds no waiting time. The picture is passed to `saveRecipe` as `coverFile`: the note and its picture are written once, there is no second write. Providers that can (a `image` entry of the preset in `src/aiPresets.ts`): OpenAI (`gpt-image-2`, 1536x1024, quality low, JPEG, answer as base64) and Google Gemini through its OpenAI-compatible layer (`gemini-2.5-flash-image`; Google makes pictures only with a paid key, the plugin says so when the request is refused). Anthropic, Groq, Cohere, Mistral, Ollama, LM Studio, OpenRouter and an address the plugin does not know cannot, and nothing is sent to them. The model is a preset value that the setting "Image model" overrides.
2. **A freely licensed photo from Openverse** (`api.openverse.org`, no key, no account), if the provider cannot make pictures, the user said no, or the picture failed. The text AI adds an English search term `imageQuery` to its answer (to the idea and to the recipe); only this term goes to Openverse. The request filters for photographs under licences that allow reuse (CC0, public domain mark, CC BY, CC BY-SA) and no mature content; the plugin checks the answer again (licence, size, landscape shape, real image type, that the title or tags contain at least half of the words of the term, and never Unsplash or Pexels) and takes the first result that passes. The photo's author, licence and links are written under the picture in the note.
3. **A built-in, self-drawn illustration** of the dish's kind (soup, pasta, salad, baking, bread, meat, fish, vegetables, dessert, breakfast, default), written as an SVG file like the example recipe's cover (#228), if nothing suitable was found. The kind comes from the title, then the recipe category, then the ingredients (`src/dishCategory.ts`).

Never a photo from a recipe website, never Unsplash or Pexels.

**Cost.** A picture from the own AI costs the user money (about 1 to 4 cents on OpenAI, about 4 on Gemini). The plugin asks **once**, before the first picture, in the "What can I cook?" page, names the price and remembers the answer in the setting "Pictures from your AI" (`aiPictures`: `ask`, `on`, `off`, default `ask`). The setting shows only when the provider can make pictures and can be changed at any time; `off` skips step 1 and goes on with step 2. A second setting "Look for a free photo" (`findPhotos`, default on) turns step 2 off; the recipe then gets the drawing.

**Marked as made by the AI.** The note says where its picture comes from in a quote line (`> …`) directly under the cover, in the note's language: "Picture made by your AI (model), not a photo of the real dish", the photo credit with title, author, licence (linked to its text on creativecommons.org) and the source page, or "Illustration by Better Cooking, not a photo". The recipe is still `import_weg: suggested` (ADR 0008).

## Choices by the Engineer and the Developer (confirmed by the owner 06.12.2026)

The owner's decision names the endpoint of the own AI and `api.openverse.org`. These details go beyond it; Jakob said yes to all of them on 06.12.2026:

1. **The photo download goes to another host.** Openverse names the host of the image file (Flickr, Wikimedia and others). The plugin downloads from it, if it is a public https address (`isPublicAddress`, never the local network), so that host sees the device's address. The original is loaded only if Openverse says (`filesize`) that it is at most 5 MB and at most 4000 px wide; with the size missing, or bigger, the smaller picture at `api.openverse.org` stands in, and a candidate without one is skipped. If the file cannot be loaded, the thumbnail at Openverse is tried.
2. **"Look for a free photo" (`findPhotos`) is on by default**, also for users with a local AI (Ollama, LM Studio) who may expect that nothing leaves the device (owner decision 06.12.2026: it stays on, also with a local AI). It only runs on the click on "Save as recipe" and sends one English search term. Alternative: off by default, asked once like the cost.
3. **Relevance rule:** the title or tags of a photo must contain at least half of the words of the search term (otherwise no photo, the drawing stands).
4. **The cost question** stands directly under the clicked idea, not in a dialog; its price comes from numbers in the preset and is worded in the interface language.
5. **Time limits:** the AI's picture may take 90 seconds (it runs together with the text request), the photo search with its download 20 seconds; after that the recipe is saved with the next step (photo or drawing) and the user is told. A hanging picture request never holds back the recipe.
6. **The credit line is also shown** on the recipe page, small over the lower edge of the cover (under it when the page is narrow, 600 px or less; read from the quote line under the embed, and only a line the plugin writes itself: it starts with "Photo:", "Picture made by your AI", "Illustration by Better Cooking" or the German forms; another quote or a callout under the cover is not shown), so that an AI picture does not pass as a photo and a photo's author is visible. Cards in lists show no mark. The note's line stays the single source: no new frontmatter field.
7. **Translations take the credit line along** with the reused cover.

## Consequences

- **Network.** Two new requests, both only after the click on "Save as recipe": the images endpoint of the provider the user already set up (the same origin as the key is bound to, `src/aiKeyBinding.ts`, so the key goes nowhere new) and Openverse, plus the download of the chosen photo from the host Openverse names (a public https address; see the choices above). The README lists them under "Network use, accounts and privacy". Openverse sees one English search term and the device's address, nothing else.
- **Untrusted answers.** The answer of an images endpoint is read only as a base64 field, and the bytes must be a real JPEG, PNG, WebP or GIF of at most 15 MB (`src/imageType.ts`); the Content-Type header and the file name an answer claims are never trusted, SVG is never accepted from outside. Openverse's fields are cut down to plain text and made harmless like any imported text (`defuseInline`: no `::`, `%%`, `obsidian:`, links), links are rebuilt or checked (https, public host); the licence link is built by the plugin from the licence id.
- **Written.** The cover file in `Bilder/` (as every cover), the frontmatter field `bild` / `image` with the embed, and the quote line with the credit. No new frontmatter field: the visible line is the mark (read back for the recipe page), so nothing changes in ADR 0008 or in the field list. A later reading that wants a machine-readable field can add one.
- **A failed picture never blocks the recipe.** If the own AI's picture request fails, the recipe is saved with a photo or the drawing and the user is told why (for Gemini: a paid key is needed).
- **Limits.** The photo quality depends on what Openverse has: dishes in German or unusual dishes often have none, and then the drawing stands. Pictures from the AI are not real dishes. No real key was available when this was built; the requests are tested against mocks, see the pull request.

## Alternatives

- **Photos from recipe websites, Unsplash or Pexels:** refused by the owner (licences, hotlinking, ADR 0005's position on third-party content).
- **A bundled photo library:** bloats the plugin, and a small set matches few dishes.
- **A frontmatter field for the picture's origin:** more plumbing (field names, parsing, own names) for little gain over a visible line; can be added later.
- **Asking the AI for a picture URL:** an untrusted link the plugin would have to fetch (SECURITY.md); the plugin only reads the picture bytes of a trusted endpoint.
