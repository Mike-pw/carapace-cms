export function distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

/**
 * The candidate nearest to a name that isn't one of them, for a "did you mean"
 * line. Whole words count first (`rocket-ship` is nearer `rocket` than
 * `hockey-stick`), then the fewest letters changed (`chek` is nearer `check`).
 */
export function closest(name: string, candidates: readonly string[]): string {
  const words = new Set(name.split('-'));
  let best = candidates[0] ?? '';
  let bestScore = [-Infinity, Infinity];
  for (const candidate of candidates) {
    const shared = candidate.split('-').filter((word) => words.has(word)).length;
    const d = distance(name, candidate);
    const [bestShared = 0, bestDistance = 0] = bestScore;
    if (shared > bestShared || (shared === bestShared && d < bestDistance)) {
      best = candidate;
      bestScore = [shared, d];
    }
  }
  return best;
}

/** How many letters differ, as a share of the longer name. Under a third reads as a typo. */
export const isNear = (a: string, b: string): boolean =>
  distance(a, b) / Math.max(a.length, b.length, 1) <= 1 / 3;
