// Fake "Suggest recipes" (ingredients and ideas) for the preview (?zuhause=1&ki=1, #249): the preview has no AI. Three ideas per click,
// "Save as recipe" adds a note marked `suggested` (no source address); ?ki=fehler fails like an HTTP error.
import { haveItems } from "../src/haveText";
import type { CookIdeasApi } from "../src/ui/cookIdeas";

const POOL = [
  [
    "Creamy tomato spaghetti",
    "Spaghetti in a quick tomato and cream sauce.",
    ["spaghetti", "tomatoes", "cream"],
    ["basil", "salt"],
  ],
  ["Tomato cream soup", "A smooth soup, ready in twenty minutes.", ["tomatoes", "cream"], ["onion", "vegetable stock"]],
  ["Baked spaghetti", "Spaghetti with a cheesy crust from the oven.", ["spaghetti", "cream"], ["cheese", "pepper"]],
  ["Pasta with garlic and oil", "The simplest pasta there is.", ["spaghetti"], ["garlic", "olive oil", "chili"]],
  ["Tomato salad", "Fresh, with a little cream dressing.", ["tomatoes", "cream"], ["onion", "vinegar"]],
  ["Spaghetti frittata", "Leftover spaghetti turned into a cake.", ["spaghetti"], ["eggs", "parmesan"]],
] as const;

const later = <T>(v: T) => new Promise<T>((r) => window.setTimeout(() => r(v), 700));

export function previewIdeas(fail: boolean, texts: () => Map<string, string>, rerender: () => void): CookIdeasApi {
  let next = 0;
  // The cost question of pictures from the own AI (ADR 0013): due until it is answered once.
  let due = true;
  return {
    suggest: (text, given, removed) =>
      later(
        fail
          ? { ok: false as const, message: "The AI answered with an error (HTTP 429). Try again later." }
          : {
              ok: true as const,
              items: [...haveItems(text), "egg"].filter((i) => !removed.includes(i)),
              ideas: POOL.filter(([t]) => !given.includes(t))
                .slice(0, 3)
                .map(([title, description, uses, missing]) => ({
                  title,
                  description,
                  uses: [...uses],
                  missing: [...missing],
                })),
            },
      ),
    picture: {
      question: () => (due ? { min: 1, max: 4 } : undefined),
      answer: async () => {
        due = false;
      },
    },
    save: (idea) => {
      let path = `Recipes/${idea.title}.md`;
      for (let n = 2; texts().has(path); n++) path = `Recipes/${idea.title} ${n}.md`;
      texts().set(
        path,
        `---\ntyp: rezept\nstatus: ausprobieren\nquelle:\nimport_weg: suggested\n---\n# ${idea.title}\n\n${idea.description}\n\n## Zutaten\n${[...idea.uses, ...idea.missing].map((i) => `- ${i}`).join("\n")}\n\n## Schritte\n1. Cook it (${++next}).\n`,
      );
      rerender();
      return later({ ok: true, path });
    },
  };
}
