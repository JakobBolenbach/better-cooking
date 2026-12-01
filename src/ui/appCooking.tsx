// Cooking mode as the App mounts it: the recipe and step, the timers and what the host offers (keep awake, tap hint).
// Used by src/ui/App.tsx; the mode itself is src/ui/cookingMode.tsx.
import type { RecipeView } from "../types";
import type { AppProps } from "./appProps";
import { CookingMode } from "./cookingMode";
import type { CookingState } from "./useCookingResume";

export function AppCooking(o: {
  p: AppProps;
  recipe: RecipeView;
  cooking: CookingState;
  factor: number;
  stepTo: (step: number) => void;
  /** Leaves cooking mode. */
  close: () => void;
  /** Leaves cooking mode and opens the attempt dialog of the recipe. */
  onAttempt: () => void;
}) {
  const { p, recipe: r, cooking } = o;
  return (
    <CookingMode
      r={r}
      step={cooking.step}
      faktor={o.factor}
      onStep={o.stepTo}
      resumed={cooking.resumed}
      onCloseView={o.close}
      onTimer={(t, s) => p.timers.start(t, r.path, s, r.title)}
      onAttempt={o.onAttempt}
      onKeepAwake={p.onKeepAwake}
      tapHintSeen={p.tapHintSeen}
      touch={p.touch}
      onTapHintSeen={p.onTapHintSeen}
    />
  );
}
