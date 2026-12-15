// The notes' texts the view holds (chain id to text): a read that found the same texts gives back the object the view already has, so what the pages memoize on
// its identity (the shopping plan, the plan the shopping list keeps while rows are ticked off) is not worked out again after every write of the list. Pure.
// Tested in tests/reuseTexts.test.ts.
export function reuseTexts(prev: Record<string, string>, next: Record<string, string>): Record<string, string> {
  const a = Object.keys(prev);
  return a.length === Object.keys(next).length && a.every((k) => next[k] === prev[k]) ? prev : next;
}
